"""Levels, streaks and balance, all worked out from a person's posts."""
from datetime import timedelta

from django.db.models import Count
from django.utils import timezone

from .models import Post

DOMAINS = ["physical", "academic", "social"]
POINTS_PER_POST = 40
POINTS_PER_LEVEL = 100


def week_start(dt):
    d = timezone.localtime(dt).date()
    return d - timedelta(days=d.weekday())


def week_streak(dates):
    """Consecutive weeks with at least one post, counting back from this week
    (or last week, so the streak doesn't drop on Monday morning)."""
    weeks = {week_start(d) for d in dates}
    if not weeks:
        return 0
    cur = week_start(timezone.now())
    if cur not in weeks:
        cur -= timedelta(days=7)
    n = 0
    while cur in weeks:
        n += 1
        cur -= timedelta(days=7)
    return n


def user_stats(user):
    posts = list(Post.objects.filter(author=user).values("domain", "created_at"))
    now = timezone.now()
    out = {"domains": {}, "balance_30d": {}, "weeks": {}}
    this_week = week_start(now)
    for d in DOMAINS:
        mine = [p["created_at"] for p in posts if p["domain"] == d]
        pts = POINTS_PER_POST * len(mine)
        level = 1 + pts // POINTS_PER_LEVEL
        out["domains"][d] = {
            "entries": len(mine),
            "points": pts,
            "level": level,
            "progress_pct": round((pts % POINTS_PER_LEVEL) / POINTS_PER_LEVEL * 100),
            "streak_weeks": week_streak(mine),
        }
        out["balance_30d"][d] = sum(1 for c in mine if c >= now - timedelta(days=30))
        # posts per week for the last 12 weeks, oldest first
        counts = [0] * 12
        for c in mine:
            idx = (this_week - week_start(c)).days // 7
            if 0 <= idx < 12:
                counts[11 - idx] += 1
        out["weeks"][d] = counts
    out["overall_level"] = sum(v["level"] for v in out["domains"].values())
    out["total_entries"] = len(posts)
    bal = out["balance_30d"]
    if sum(bal.values()) == 0:
        out["balance_note"] = "No entries in the last 30 days yet. Your first post starts the triangle."
    else:
        quiet = min(DOMAINS, key=lambda k: bal[k])
        n = bal[quiet]
        out["balance_note"] = (
            f"{quiet.title()} is your quiet side this month, with "
            f"{'no entries' if n == 0 else ('one entry' if n == 1 else f'{n} entries')}."
        )
    return out


def pulse():
    """Platform-wide counts for the last 24 hours, shown in the feed's hero."""
    since = timezone.now() - timedelta(hours=24)
    recent = Post.objects.filter(created_at__gte=since)
    by_domain = dict(recent.values_list("domain").annotate(n=Count("id")))
    return {
        "people_today": recent.values("author").distinct().count(),
        "by_domain": {d: by_domain.get(d, 0) for d in DOMAINS},
    }


def circle(user, limit=10):
    """Streaks of the people you follow, with the mix of domains they post in."""
    from accounts.models import User

    people = User.objects.filter(follower_set__follower=user).distinct()
    out = []
    for u in people:
        rows = list(Post.objects.filter(author=u).values("domain", "created_at"))
        if not rows:
            continue
        total = len(rows)
        mix = [round(sum(1 for r in rows if r["domain"] == d) / total * 100) for d in DOMAINS]
        out.append({
            "username": u.username, "full_name": u.full_name, "initials": u.initials, "color": u.color,
            "avatar_url": u.avatar_url, "streak_weeks": week_streak([r["created_at"] for r in rows]), "mix": mix,
        })
    out.sort(key=lambda x: -x["streak_weeks"])
    return out[:limit]
