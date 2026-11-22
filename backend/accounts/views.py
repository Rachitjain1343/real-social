import logging

from django.conf import settings
from django.contrib.auth import authenticate, password_validation
from django.contrib.auth.tokens import default_token_generator
from django.core.mail import send_mail
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from rest_framework import generics, permissions, status
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from social.storage import delete_image, upload_image

from .models import Follow, User
from .serializers import (
    LoginSerializer, MeSerializer, PasswordChangeSerializer, PasswordResetConfirmSerializer,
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
