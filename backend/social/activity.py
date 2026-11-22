"""The Activity page: reactions, new followers and questions, newest first."""
from datetime import timedelta

from django.db.models import Count, Max
from django.utils import timezone

from accounts.models import Follow
from accounts.serializers import PublicUserSerializer

from .models import Post, Question, Reaction

WINDOW_DAYS = 30


def unseen_count(user):
    since = user.activity_seen_at or (timezone.now() - timedelta(days=WINDOW_DAYS))
    return (
        Reaction.objects.filter(post__author=user, created_at__gt=since).exclude(user=user).count()
        + Follow.objects.filter(following=user, created_at__gt=since).count()
        + Question.objects.filter(post__author=user, created_at__gt=since).exclude(asker=user).count()
    )


def activity_for(user):
    since = timezone.now() - timedelta(days=WINDOW_DAYS)
    seen = user.activity_seen_at
    items = []

    # Reactions, grouped per post and kind: "Priya and 12 others were inspired by ..."
    groups = (
        Reaction.objects.filter(post__author=user, created_at__gte=since).exclude(user=user)
        .values("post", "kind").annotate(n=Count("id"), last=Max("created_at"))
    )
    for g in groups:
        latest = (Reaction.objects.filter(post_id=g["post"], kind=g["kind"]).exclude(user=user)
                  .select_related("user").order_by("-created_at").first())
        post = Post.objects.only("id", "title").get(pk=g["post"])
        items.append({
            "type": g["kind"], "at": g["last"], "actor": PublicUserSerializer(latest.user).data,
            "others": g["n"] - 1, "post": {"id": post.id, "title": post.title},
        })

    for f in Follow.objects.filter(following=user, created_at__gte=since).select_related("follower"):
        items.append({
            "type": "follow", "at": f.created_at, "actor": PublicUserSerializer(f.follower).data,
            "is_following_back": Follow.objects.filter(follower=user, following=f.follower).exists(),
        })

    for q in (Question.objects.filter(post__author=user, created_at__gte=since).exclude(asker=user)
              .select_related("asker", "post")):
        items.append({
            "type": "ask", "at": q.created_at, "actor": PublicUserSerializer(q.asker).data,
            "question": {"id": q.id, "body": q.body, "answer": q.answer},
            "post": {"id": q.post.id, "title": q.post.title},
        })

    items.sort(key=lambda x: x["at"], reverse=True)
    for it in items:
        it["fresh"] = seen is None or it["at"] > seen
    return items[:100]
