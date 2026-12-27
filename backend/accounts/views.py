import logging
import re

from django.conf import settings
from django.contrib.auth import authenticate, password_validation
from django.contrib.auth.tokens import default_token_generator
from django.core.mail import send_mail
from django.db import IntegrityError, transaction
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token as google_id_token
from rest_framework import generics, permissions, status
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from social.storage import delete_image, delete_images, upload_image

from .models import Follow, User
from .serializers import (
    DOMAIN_KEYS, LoginSerializer, MeSerializer, PasswordChangeSerializer, PasswordResetConfirmSerializer,
    PublicUserSerializer, RegisterSerializer,
)

log = logging.getLogger(__name__)


def tokens_for(user):
    refresh = RefreshToken.for_user(user)
    return {"access": str(refresh.access_token), "refresh": str(refresh)}


class RegisterView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_scope = "auth"

    def post(self, request):
        s = RegisterSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        user = s.save()
        return Response({"user": MeSerializer(user).data, **tokens_for(user)}, status=status.HTTP_201_CREATED)


class LoginView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_scope = "auth"

    def post(self, request):
        s = LoginSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        login = s.validated_data["login"].strip().lower().lstrip("@")
        found = User.objects.filter(Q(username=login) | Q(email=login)).first()
        user = authenticate(request, username=found.username, password=s.validated_data["password"]) if found else None
        if not user:
            return Response({"detail": "That username or password is not right. Check both and try again."},
                            status=status.HTTP_400_BAD_REQUEST)
        return Response({"user": MeSerializer(user).data, **tokens_for(user)})


def username_from_email(email):
    """ananya.rao+x@gmail.com -> "ananya.rao", made valid and unique ("ananya.rao1", ...)."""
    base = re.sub(r"[^a-z0-9._]", "", email.split("@")[0].split("+")[0].lower())[:16]
    if len(base) < 3:
        base = (base + "user")[:16]
    name, n = base, 0
    while User.objects.filter(username=name).exists():
        n += 1
        name = f"{base[:20 - len(str(n))]}{n}"
    return name


class GoogleLoginView(APIView):
    """POST {"credential": "<Google ID token>"}: log in, or sign up on first use.

    The browser gets the ID token from Google's "Sign in with Google" button.
    We check Google's signature and that it was issued for our Client ID, then
    match the account by its (Google-verified) email.
    """

    permission_classes = [permissions.AllowAny]
    throttle_scope = "auth"

    def post(self, request):
        if not settings.GOOGLE_CLIENT_ID:
            return Response({"detail": "Google sign-in is not set up on this server."},
                            status=status.HTTP_503_SERVICE_UNAVAILABLE)
        credential = str(request.data.get("credential", ""))
        try:
            info = google_id_token.verify_oauth2_token(
                credential, google_requests.Request(), settings.GOOGLE_CLIENT_ID, clock_skew_in_seconds=10,
            )
        except Exception:  # bad signature, expired, wrong audience, Google unreachable...
            log.warning("Google sign-in token rejected", exc_info=True)
            return Response({"detail": "Google sign-in failed. Try again."}, status=status.HTTP_400_BAD_REQUEST)

        email = (info.get("email") or "").strip().lower()
        if not email or not info.get("email_verified"):
            return Response({"detail": "Your Google account has no verified email."},
                            status=status.HTTP_400_BAD_REQUEST)

        created = False
        user = User.objects.filter(email=email).first()
        if user is None:
            try:
                with transaction.atomic():
                    user = User(
                        username=username_from_email(email),
                        email=email,
                        full_name=(info.get("name") or email.split("@")[0])[:80],
                        avatar_url=(info.get("picture") or "")[:500],
                        domains=list(DOMAIN_KEYS),
                    )
                    user.set_unusable_password()  # can add one later with "Forgot password?"
                    user.save()
                    created = True
            except IntegrityError:  # signed up twice at the same moment
                user = User.objects.filter(email=email).first()
                if user is None:
                    raise

        if not user.is_active:
            return Response({"detail": "This account has been deactivated."}, status=status.HTTP_403_FORBIDDEN)
        user.last_login = timezone.now()
        user.save(update_fields=["last_login"])
        return Response({"user": MeSerializer(user).data, "created": created, **tokens_for(user)},
                        status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)


class LogoutView(APIView):
    """Blacklists the refresh token so it cannot be used again."""

    def post(self, request):
        try:
            RefreshToken(request.data.get("refresh", "")).blacklist()
        except TokenError:
            pass
        return Response(status=status.HTTP_204_NO_CONTENT)


class PasswordResetRequestView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_scope = "auth"

    def post(self, request):
        email = str(request.data.get("email", "")).strip().lower()
        user = User.objects.filter(email=email, is_active=True).first()
        if user:
            uid = urlsafe_base64_encode(force_bytes(user.pk))
            token = default_token_generator.make_token(user)
            link = f"{settings.FRONTEND_URL}/reset-password?uid={uid}&token={token}"
            try:
                send_mail(
                    "Reset your Real Social password",
                    f"Hi {user.full_name},\n\nOpen this link to choose a new password:\n{link}\n\n"
                    "If you did not ask for this, you can ignore this email.",
                    settings.DEFAULT_FROM_EMAIL,
                    [user.email],
                )
                log.info("Password reset email sent to user %s", user.pk)
            except Exception:
                # Still give the same answer to the browser, but leave a trace for us.
                log.exception("Password reset email to user %s could not be sent", user.pk)
        # Same answer either way, so nobody can test which emails have accounts.
        return Response({"detail": "If that email has an account, a reset link is on its way."})


class PasswordResetConfirmView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_scope = "auth"

    def post(self, request):
        s = PasswordResetConfirmSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        try:
            user = User.objects.get(pk=force_str(urlsafe_base64_decode(s.validated_data["uid"])))
        except (User.DoesNotExist, ValueError, TypeError, OverflowError):
            user = None
        if not user or not default_token_generator.check_token(user, s.validated_data["token"]):
            raise ValidationError({"detail": "This reset link has expired. Ask for a new one."})
        password_validation.validate_password(s.validated_data["new_password"], user)
        user.set_password(s.validated_data["new_password"])
        user.save()
        return Response({"detail": "Password updated. You can log in now."})


class MeView(generics.RetrieveUpdateAPIView):
    serializer_class = MeSerializer

    def get_object(self):
        return self.request.user


class DeleteAccountView(APIView):
    """POST /api/me/delete/  {"password": "..."}  or, for Google-only accounts, {"confirm": "<username>"}

    Permanently deletes the account and everything that belongs to it: posts,
    reactions, questions, reports and follows (database CASCADE), plus the
    profile photo and post photos in storage.
    """

    throttle_scope = "auth"  # slows down password guessing

    def post(self, request):
        user = request.user
        if user.has_usable_password():
            if not user.check_password(str(request.data.get("password", ""))):
                raise ValidationError({"password": ["Your password is not right."]})
        else:
            typed = str(request.data.get("confirm", "")).strip().lower().lstrip("@")
            if typed != user.username:
                raise ValidationError({"confirm": [f"Type your username, {user.username}, to confirm."]})

        photo_ids = [user.avatar_public_id]
        for before_id, after_id in user.posts.values_list("photo_before_id", "photo_after_id"):
            photo_ids += [before_id, after_id]
        photo_ids.extend(user.date_plans.values_list("photo_id", flat=True))

        user_id = user.pk
        with transaction.atomic():
            user.delete()
        delete_images(photo_ids)  # only after the database delete has succeeded
        log.info("Account %s deleted by its owner", user_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


class PasswordChangeView(APIView):
    def post(self, request):
        s = PasswordChangeSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        if not request.user.check_password(s.validated_data["current_password"]):
            raise ValidationError({"current_password": ["Your current password is not right."]})
        password_validation.validate_password(s.validated_data["new_password"], request.user)
        request.user.set_password(s.validated_data["new_password"])
        request.user.save()
        return Response({"detail": "Password changed."})


class AvatarView(APIView):
    parser_classes = [MultiPartParser, FormParser]
    throttle_scope = "uploads"

    def post(self, request):
        file = request.FILES.get("avatar")
        if not file:
            raise ValidationError({"avatar": ["Choose a photo to upload."]})
        url, public_id = upload_image(file, user=request.user, kind="avatar", request=request)
        old = request.user.avatar_public_id
        request.user.avatar_url, request.user.avatar_public_id = url, public_id
        request.user.save(update_fields=["avatar_url", "avatar_public_id"])
        delete_image(old)
        return Response(MeSerializer(request.user).data)

    def delete(self, request):
        delete_image(request.user.avatar_public_id)
        request.user.avatar_url = request.user.avatar_public_id = ""
        request.user.save(update_fields=["avatar_url", "avatar_public_id"])
        return Response(MeSerializer(request.user).data)


def people_queryset(viewer):
    return User.objects.filter(is_active=True).annotate(
        n_followers=Count("follower_set", distinct=True),
        n_following=Count("following_set", distinct=True),
        n_posts=Count("posts", distinct=True),
    )


def person_payload(u, viewer):
    data = PublicUserSerializer(u).data
    data.update(
        followers=u.n_followers,
        following=u.n_following,
        posts=u.n_posts,
        is_me=u.pk == viewer.pk,
        is_following=Follow.objects.filter(follower=viewer, following=u).exists(),
        domains_posted=sorted(set(u.posts.values_list("domain", flat=True)),
                              key=["physical", "academic", "social"].index),
    )
    return data


class UserSearchView(APIView):
    """GET /api/users/?q=pri  → matches username or full name. Without q, suggests people."""

    def get(self, request):
        q = request.query_params.get("q", "").strip().lower().lstrip("@")
        qs = people_queryset(request.user).exclude(pk=request.user.pk)
        if q:
            qs = qs.filter(Q(username__icontains=q) | Q(full_name__icontains=q)).order_by("-n_followers")[:30]
        else:
            following = Follow.objects.filter(follower=request.user).values("following")
            qs = qs.exclude(pk__in=following).order_by("-n_followers", "-n_posts")[:20]
        return Response([person_payload(u, request.user) for u in qs])


class UserDetailView(APIView):
    def get(self, request, username):
        u = get_object_or_404(people_queryset(request.user), username=username.lower())
        return Response(person_payload(u, request.user))


class FollowView(APIView):
    def post(self, request, username):
        target = get_object_or_404(User, username=username.lower(), is_active=True)
        if target == request.user:
            raise ValidationError({"detail": "You cannot follow yourself."})
        Follow.objects.get_or_create(follower=request.user, following=target)
        return Response({"following": True, "followers": target.follower_set.count()})

    def delete(self, request, username):
        target = get_object_or_404(User, username=username.lower())
        Follow.objects.filter(follower=request.user, following=target).delete()
        return Response({"following": False, "followers": target.follower_set.count()})
