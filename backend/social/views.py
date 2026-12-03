import math
import re

from django.core.validators import validate_email
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Count, Exists, OuterRef, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, mixins, permissions, status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import DOMAIN_CHOICES, Follow, User

from . import stats
from .activity import activity_for
from . import gifts, pricing, program
from .models import AcceleratorApplication, Post, WorkbookGift, Question, Reaction, Report, Resource
from .serializers import PostSerializer, QuestionSerializer
from .storage import delete_image, upload_image

DOMAINS = ["physical", "academic", "social"]


def annotated_posts(user):
    """Posts with reaction counts and the viewer's own reactions, in a single query."""
    mine = Reaction.objects.filter(post=OuterRef("pk"), user=user)
    return (
        Post.objects.select_related("author")
        .annotate(
            n_inspired=Count("reactions", filter=Q(reactions__kind="inspired"), distinct=True),
            n_tries=Count("reactions", filter=Q(reactions__kind="tries"), distinct=True),
            n_asks=Count("questions", distinct=True),
            my_inspired=Exists(mine.filter(kind="inspired")),
            my_tries=Exists(mine.filter(kind="tries")),
        )
        .filter(author__is_active=True)
        .order_by("-created_at")
    )


def by_domain(qs, request):
    d = request.query_params.get("domain")
    return qs.filter(domain=d) if d in DOMAINS else qs


def domain_counts(qs):
    rows = dict(qs.order_by().values_list("domain").annotate(n=Count("id", distinct=True)))
    return {"all": sum(rows.values()), **{d: rows.get(d, 0) for d in DOMAINS}}


@api_view(["GET"])
@permission_classes([permissions.AllowAny])
def health(request):
    return Response({"ok": True, "time": timezone.now()})


class FeedView(generics.ListAPIView):
    """GET /api/feed/?scope=following|everyone&domain=physical"""

    serializer_class = PostSerializer

    def base(self):
        user = self.request.user
        qs = annotated_posts(user)
        if self.request.query_params.get("scope") == "everyone":
            return qs
        following = Follow.objects.filter(follower=user).values("following")
        return qs.filter(Q(author__in=following) | Q(author=user))

    def get_queryset(self):
        return by_domain(self.base(), self.request)

    def list(self, request, *args, **kwargs):
        resp = super().list(request, *args, **kwargs)
        resp.data["domain_counts"] = domain_counts(self.base())
        return resp


class PostViewSet(mixins.CreateModelMixin, mixins.RetrieveModelMixin, mixins.UpdateModelMixin,
                  mixins.DestroyModelMixin, viewsets.GenericViewSet):
    serializer_class = PostSerializer
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_queryset(self):
        return annotated_posts(self.request.user)

    def get_throttles(self):
        self.throttle_scope = "posts" if self.action == "create" else None
        return super().get_throttles()

    def perform_create(self, serializer):
        user, extra = self.request.user, {}
        uploaded = []
        try:
            for field in ("photo_before", "photo_after"):
                f = serializer.validated_data.pop(field, None)
                if f:
                    url, pid = upload_image(f, user=user, kind="post", request=self.request)
                    uploaded.append(pid)
                    extra[f"{field}_url"], extra[f"{field}_id"] = url, pid
            serializer.save(author=user, **extra)
        except Exception:
            for pid in uploaded:  # don't leave orphan photos behind
                delete_image(pid)
            raise

    def perform_update(self, serializer):
        if serializer.instance.author_id != self.request.user.pk:
            raise PermissionDenied("You can only edit your own posts.")
        serializer.validated_data.pop("photo_before", None)
        serializer.validated_data.pop("photo_after", None)
        serializer.save()

    def perform_destroy(self, instance):
        if instance.author_id != self.request.user.pk and not self.request.user.is_staff:
            raise PermissionDenied("You can only delete your own posts.")
        ids = [instance.photo_before_id, instance.photo_after_id]
        instance.delete()
        for pid in ids:
            delete_image(pid)

    @action(detail=True, methods=["post", "delete"])
    def react(self, request, pk=None):
        post = get_object_or_404(Post, pk=pk)
        kind = request.data.get("kind") or request.query_params.get("kind")
        if kind not in ("inspired", "tries"):
            raise ValidationError({"kind": "Use inspired or tries."})
        if request.method == "POST":
            Reaction.objects.get_or_create(post=post, user=request.user, kind=kind)
        else:
            Reaction.objects.filter(post=post, user=request.user, kind=kind).delete()
        return Response({
            "kind": kind, "on": request.method == "POST",
            "count": Reaction.objects.filter(post=post, kind=kind).count(),
        })

    @action(detail=True, methods=["get", "post"])
    def questions(self, request, pk=None):
        post = get_object_or_404(Post, pk=pk)
        if request.method == "GET":
            qs = post.questions.select_related("asker")
            return Response(QuestionSerializer(qs, many=True).data)
        if post.author_id == request.user.pk:
            raise ValidationError({"detail": "You can't ask a question on your own post."})
        s = QuestionSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        s.save(post=post, asker=request.user)
        return Response(s.data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def report(self, request, pk=None):
        post = get_object_or_404(Post, pk=pk)
        Report.objects.get_or_create(post=post, reporter=request.user,
                                     defaults={"reason": str(request.data.get("reason", ""))[:300]})
        return Response({"detail": "Thanks. We'll review this post."}, status=status.HTTP_201_CREATED)


class AnswerQuestionView(APIView):
    def post(self, request, pk):
        q = get_object_or_404(Question.objects.select_related("post"), pk=pk)
        if q.post.author_id != request.user.pk:
            raise PermissionDenied("Only the author of the post can answer.")
        answer = str(request.data.get("answer", "")).strip()
        if len(answer) < 2:
            raise ValidationError({"answer": "Write an answer first."})
        q.answer, q.answered_at = answer[:500], timezone.now()
        q.save(update_fields=["answer", "answered_at"])
        return Response(QuestionSerializer(q).data)


class UserPostsView(generics.ListAPIView):
    serializer_class = PostSerializer

    def base(self):
        user = get_object_or_404(User, username=self.kwargs["username"].lower())
        return annotated_posts(self.request.user).filter(author=user)

    def get_queryset(self):
        return by_domain(self.base(), self.request)

    def list(self, request, *args, **kwargs):
        resp = super().list(request, *args, **kwargs)
        resp.data["domain_counts"] = domain_counts(self.base())
        return resp


class MyStatsView(APIView):
    def get(self, request):
        return Response(stats.user_stats(request.user))


class UserStatsView(APIView):
    def get(self, request, username):
        return Response(stats.user_stats(get_object_or_404(User, username=username.lower())))


class UserGrowthView(APIView):
    """GET /api/users/<username>/growth/?period=day|week|month → points per period and domain."""

    def get(self, request, username):
        period = request.query_params.get("period", "week")
        if period not in stats.GROWTH_PERIODS:
            raise ValidationError({"period": "Use day, week or month."})
        user = get_object_or_404(User, username=username.lower(), is_active=True)
        return Response(stats.growth_series(user, period))


class HomeView(APIView):
    """Everything the feed's header needs: platform pulse and your circle's streaks."""

    def get(self, request):
        return Response({"pulse": stats.pulse(), "circle": stats.circle(request.user)})


def _distance_km(lat1, lng1, lat2, lng2):
    """Great-circle distance (haversine), in km."""
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = math.radians(lat2 - lat1), math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


class ResourcesView(APIView):
    """GET /api/resources/?domain=physical[&city=Indore][&lat=..&lng=..]

    Growth accelerator resources (added by staff in the admin panel). With lat/lng,
    places are sorted nearest first with their distance; the location is only used
    for this response and never stored.
    """

    def get(self, request):
        domain = request.query_params.get("domain", "")
        if domain not in dict(DOMAIN_CHOICES):
            raise ValidationError({"domain": "Use physical, academic or social."})
        qs = Resource.objects.filter(is_active=True, domain=domain)
        cities = sorted({c for c in qs.exclude(city="").values_list("city", flat=True)})
        city = request.query_params.get("city", "").strip()
        if city:
            qs = qs.filter(Q(city__iexact=city) | Q(city=""))

        here = None
        try:
            lat, lng = float(request.query_params["lat"]), float(request.query_params["lng"])
            if -90 <= lat <= 90 and -180 <= lng <= 180:
                here = (lat, lng)
        except (KeyError, ValueError):
            pass

        items = []
        for r in qs:
            dist = None
            if here and r.latitude is not None:
                dist = round(_distance_km(here[0], here[1], float(r.latitude), float(r.longitude)), 1)
            items.append({
                "id": r.id, "kind": r.kind, "kind_label": r.get_kind_display(), "title": r.title,
                "provider": r.provider, "description": r.description, "url": r.url, "is_free": r.is_free,
                "city": r.city, "address": r.address, "is_place": r.is_place, "distance_km": dist,
            })
        if here:  # nearest places first, then places without coordinates, then online resources
            items.sort(key=lambda i: (not i["is_place"], i["distance_km"] is None, i["distance_km"] or 0))
        return Response({"domain": domain, "cities": cities, "results": items})


class AcceleratorView(APIView):
    """The Accelerator personal program, for the logged-in user only.

    GET     questions + your application (or null)
    PUT     join, or update your answers   {"answers": {...}, "consent": true, "guardian_ok": bool}
    DELETE  withdraw (deletes your answers)
    """

    def get(self, request):
        app = AcceleratorApplication.objects.filter(user=request.user).first()
        return Response({
            "sections": program.SECTIONS,
            "application": None if app is None else {
                "answers": app.answers, "guardian_ok": app.guardian_ok,
                "joined_at": app.created_at, "updated_at": app.updated_at, "workbook_sent_at": app.workbook_sent_at,
                "payment_status": app.payment_status, "payment_reference": app.payment_reference,
                "payment_submitted_at": app.payment_submitted_at, "payment_confirmed_at": app.payment_confirmed_at,
                "workbook_format": app.workbook_format, "delivery_address": app.delivery_address,
                "delivery_pincode": app.delivery_pincode,
                "coupon_code": app.coupon_code, "amount_due": app.amount_due,
            },
            "prefill": {"full_name": request.user.full_name, "email": request.user.email},
        })

    def put(self, request):
        data = request.data if isinstance(request.data, dict) else {}
        answers, errors = program.clean_answers(data.get("answers") if isinstance(data.get("answers"), dict) else {})
        if data.get("consent") is not True:
            errors["consent"] = "Please agree so we can run your program."
        guardian_ok = data.get("guardian_ok") is True
        if "age" in answers and answers["age"] < 18 and not guardian_ok:
            errors["guardian_ok"] = "If you are under 18, please confirm a parent or guardian knows you are joining."
        if errors:
            return Response({"detail": "Some answers need a look.", "errors": errors}, status=status.HTTP_400_BAD_REQUEST)
        app = AcceleratorApplication.objects.filter(user=request.user).first() or AcceleratorApplication(user=request.user)
        created = app.pk is None
        app.set_answers(answers)
        app.guardian_ok = guardian_ok
        app.save()
        return Response({"joined_at": app.created_at, "updated_at": app.updated_at, "created": created},
                        status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)

    def delete(self, request):
        AcceleratorApplication.objects.filter(user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class AcceleratorPaymentView(APIView):
    """POST /api/accelerator/payment/
    {"reference": "<UPI transaction ID>", "format": "digital" | "print", "address": "...", "pincode": "452001",
     "coupon": "RSNY50"}

    The member tells us they paid and which workbook copy they want. Printed copies
    are delivered only in Indore (pincodes 452xxx / 453xxx). Staff then check the
    bank app (Rs 99 digital, Rs 159 printed) and confirm it in the admin panel.
    Once confirmed, nothing can be changed here.
    """

    throttle_scope = "auth"

    def post(self, request):
        app = AcceleratorApplication.objects.filter(user=request.user).first()
        if app is None:
            return Response({"detail": "Fill in the form first."}, status=status.HTTP_400_BAD_REQUEST)
        if app.payment_confirmed_at:
            return Response({"detail": "Your payment is already confirmed."}, status=status.HTTP_400_BAD_REQUEST)
        if request.data.get("gift"):
            return self.redeem(request, app)
        ref = re.sub(r"[\s\-]", "", str(request.data.get("reference", ""))).upper()
        if not re.fullmatch(r"[A-Z0-9]{8,30}", ref) or ref.startswith(gifts.PREFIX):
            return Response({"errors": {"reference": "Enter the UPI transaction ID (UTR) from your payment app, usually 12 digits."}},
                            status=status.HTTP_400_BAD_REQUEST)
        if (AcceleratorApplication.objects.filter(payment_reference=ref).exclude(pk=app.pk).exists()
                or WorkbookGift.objects.filter(payment_reference=ref).exists()):
            return Response({"errors": {"reference": "This transaction ID was already used. Check the number, or contact us."}},
                            status=status.HTTP_400_BAD_REQUEST)
        fmt = str(request.data.get("format") or "digital")
        if fmt not in ("digital", "print"):
            return Response({"errors": {"format": "Choose a digital or a printed copy."}}, status=status.HTTP_400_BAD_REQUEST)
        address = pincode = ""
        if fmt == "print":
            address = " ".join(str(request.data.get("address", "")).split())
            pincode = re.sub(r"\s", "", str(request.data.get("pincode", "")))
            errors = {}
            if not 10 <= len(address) <= 300:
                errors["address"] = "Enter your full delivery address: house, street and area."
            if not re.fullmatch(r"45[23][0-9]{3}", pincode):
                errors["pincode"] = "Printed copies are delivered only in Indore. Enter an Indore pincode (452xxx or 453xxx)."
            if errors:
                return Response({"errors": errors}, status=status.HTTP_400_BAD_REQUEST)
        amount, coupon, coupon_error = pricing.quote(fmt, request.data.get("coupon"))
        if coupon_error:
            return Response({"errors": {"coupon": coupon_error}}, status=status.HTTP_400_BAD_REQUEST)
        app.payment_reference = ref
        app.payment_submitted_at = timezone.now()
        app.workbook_format, app.delivery_address, app.delivery_pincode = fmt, address, pincode
        app.coupon_code, app.amount_paise = (coupon.code if coupon else ""), amount
        app.save(update_fields=["payment_reference", "payment_submitted_at", "workbook_format", "delivery_address",
                                "delivery_pincode", "coupon_code", "amount_paise", "updated_at"])
        return Response({"payment_status": app.payment_status, "payment_reference": ref, "workbook_format": fmt,
                         "amount_due": app.amount_due, "coupon_code": app.coupon_code})

    def redeem(self, request, app):
        """Pay with a gift code instead of UPI: a digital copy, already paid by the giver."""
        code = gifts.normalize(request.data.get("gift"))
        with transaction.atomic():
            gift = WorkbookGift.objects.select_for_update().filter(code=code, payment_confirmed_at__isnull=False).first()
            if gift is None:
                return Response({"errors": {"gift": "This gift code doesn't work. Check it against your gift email."}},
                                status=status.HTTP_400_BAD_REQUEST)
            if gift.redeemed_at:
                return Response({"errors": {"gift": "This gift has already been used."}}, status=status.HTTP_400_BAD_REQUEST)
            if gift.giver_id == request.user.pk:
                return Response({"errors": {"gift": "This is a gift you gave, so it's for someone else to use."}},
                                status=status.HTTP_400_BAD_REQUEST)
            now = timezone.now()
            gift.redeemed_by, gift.redeemed_at = request.user, now
            gift.save(update_fields=["redeemed_by", "redeemed_at"])
            app.payment_reference, app.payment_submitted_at, app.payment_confirmed_at = gift.code, now, now
            app.workbook_format, app.delivery_address, app.delivery_pincode = "digital", "", ""
            app.coupon_code, app.amount_paise = "", None
            app.save(update_fields=["payment_reference", "payment_submitted_at", "payment_confirmed_at", "workbook_format",
                                    "delivery_address", "delivery_pincode", "coupon_code", "amount_paise", "updated_at"])
        return Response({"payment_status": app.payment_status, "gift_from": gift.giver_name})


def _gift_row(g):
    """What the giver sees about their gift (never the code)."""
    return {"id": g.pk, "recipient_name": g.recipient_name, "recipient_email": g.recipient_email, "note": g.note,
            "amount_due": g.amount_due, "coupon_code": g.coupon_code, "payment_reference": g.payment_reference,
            "status": g.status, "created_at": g.created_at, "email_sent_at": g.email_sent_at, "redeemed_at": g.redeemed_at}


class AcceleratorGiftView(APIView):
    """Gift a digital workbook to someone.

    GET   the gifts you have given, with their status
    POST  {"giver_name", "recipient_name", "recipient_email", "note", "reference", "coupon"}
          after paying by UPI. Staff confirm the payment in the admin panel, which emails the gift.
    """

    throttle_scope = "auth"
    MAX_WAITING = 5   # unconfirmed gifts per person, so the form can't be used to spam

    def get_throttles(self):
        return [] if self.request.method == "GET" else super().get_throttles()

    def get(self, request):
        return Response({"gifts": [_gift_row(g) for g in WorkbookGift.objects.filter(giver=request.user)],
                         "price": pricing.rupees(pricing.PRICES["digital"])})

    def post(self, request):
        d = request.data if isinstance(request.data, dict) else {}
        clean = lambda k, n: " ".join(str(d.get(k) or "").split())[:n]
        giver_name, recipient_name, note = clean("giver_name", 80), clean("recipient_name", 80), clean("note", 300)
        email = str(d.get("recipient_email") or "").strip().lower()
        ref = re.sub(r"[\s\-]", "", str(d.get("reference", ""))).upper()
        errors = {}
        if len(giver_name) < 2:
            errors["giver_name"] = "Enter your name, as it should appear in the email."
        if len(recipient_name) < 2:
            errors["recipient_name"] = "Enter their name."
        try:
            validate_email(email)
        except DjangoValidationError:
            errors["recipient_email"] = "Enter a valid email address."
        else:
            if email == (request.user.email or "").lower():
                errors["recipient_email"] = "That's your own email. Enter the email of the person you're gifting it to."
        if not re.fullmatch(r"[A-Z0-9]{8,30}", ref) or ref.startswith(gifts.PREFIX):
            errors["reference"] = "Enter the UPI transaction ID (UTR) from your payment app, usually 12 digits."
        elif (AcceleratorApplication.objects.filter(payment_reference=ref).exists()
              or WorkbookGift.objects.filter(payment_reference=ref).exists()):
            errors["reference"] = "This transaction ID was already used. Check the number, or contact us."
        amount, coupon, coupon_error = pricing.quote("digital", d.get("coupon"))
        if coupon_error:
            errors["coupon"] = coupon_error
        if errors:
            return Response({"detail": "Some details need a look.", "errors": errors}, status=status.HTTP_400_BAD_REQUEST)
        if WorkbookGift.objects.filter(giver=request.user, payment_confirmed_at__isnull=True).count() >= self.MAX_WAITING:
            return Response({"detail": "You have several gifts waiting for us to check the payment. Please wait until we confirm them."},
                            status=status.HTTP_400_BAD_REQUEST)
        gift = WorkbookGift.objects.create(
            giver=request.user, giver_name=giver_name, recipient_name=recipient_name, recipient_email=email, note=note,
            code=gifts.new_code(), coupon_code=coupon.code if coupon else "", amount_paise=amount,
            payment_reference=ref, payment_submitted_at=timezone.now())
        return Response(_gift_row(gift), status=status.HTTP_201_CREATED)


class AcceleratorGiftCheckView(APIView):
    """POST /api/accelerator/gift/check/  {"code": "GIFT..."}: who a gift is from, before using it."""

    throttle_scope = "auth"

    def post(self, request):
        gift = WorkbookGift.objects.filter(code=gifts.normalize(request.data.get("code")),
                                           payment_confirmed_at__isnull=False).first()
        if gift is None:
            return Response({"detail": "This gift code doesn't work. Check it against your gift email."},
                            status=status.HTTP_404_NOT_FOUND)
        mine = gift.redeemed_by_id == request.user.pk
        if gift.redeemed_at and not mine:
            return Response({"detail": "This gift has already been used."}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"code": gift.code, "giver_name": gift.giver_name, "recipient_name": gift.recipient_name,
                         "note": gift.note, "used_by_you": mine, "own_gift": gift.giver_id == request.user.pk})


class AcceleratorCouponView(APIView):
    """POST /api/accelerator/coupon/  {"code": "RSNY50", "format": "digital"}

    Checks a coupon before paying, so the member scans the QR for the right amount.
    """

    throttle_scope = "auth"

    def post(self, request):
        fmt = str(request.data.get("format") or "digital")
        if fmt not in pricing.PRICES:
            return Response({"errors": {"format": "Choose a digital or a printed copy."}}, status=status.HTTP_400_BAD_REQUEST)
        if not pricing.normalize(request.data.get("code")):
            return Response({"errors": {"coupon": "Enter a coupon code."}}, status=status.HTTP_400_BAD_REQUEST)
        amount, coupon, error = pricing.quote(fmt, request.data.get("code"))
        if error:
            return Response({"errors": {"coupon": error}}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"code": coupon.code, "label": coupon.label, "amount": pricing.rupees(amount),
                         "full_amount": pricing.rupees(pricing.PRICES[fmt])})


class LeaderboardTodayView(APIView):
    """GET /api/leaderboard/today/ → today's top 3 growers and your own rank."""

    def get(self, request):
        return Response(stats.leaderboard_today(request.user))


class ActivityView(APIView):
    def get(self, request):
        return Response(activity_for(request.user))


class ActivitySeenView(APIView):
    def post(self, request):
        request.user.activity_seen_at = timezone.now()
        request.user.save(update_fields=["activity_seen_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)
