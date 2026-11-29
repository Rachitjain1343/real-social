from django.db.models import Count, Exists, OuterRef, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, mixins, permissions, status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Follow, User

from . import stats
from .activity import activity_for
from .models import Post, Question, Reaction, Report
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
