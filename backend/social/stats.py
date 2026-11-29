"""Levels, streaks and balance, all worked out from a person's posts."""
from datetime import datetime, time, timedelta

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


GROWTH_PERIODS = {"day": 14, "week": 12, "month": 12}  # how many bars each view shows


def _month_start(d):
    return d.replace(day=1)


def _add_months(d, n):
    m = d.month - 1 + n
    return d.replace(year=d.year + m // 12, month=m % 12 + 1, day=1)


def growth_series(user, period):
    """Points per day / week / month for each domain, oldest first, for the profile chart."""
    today = timezone.localtime().date()
    n = GROWTH_PERIODS[period]
    if period == "day":
        starts = [today - timedelta(days=i) for i in range(n - 1, -1, -1)]
        key = lambda d: d
    elif period == "week":
        this_week = today - timedelta(days=today.weekday())
        starts = [this_week - timedelta(weeks=i) for i in range(n - 1, -1, -1)]
        key = lambda d: d - timedelta(days=d.weekday())
    else:
        this_month = _month_start(today)
        starts = [_add_months(this_month, -i) for i in range(n - 1, -1, -1)]
        key = _month_start

    buckets = {s: {d: 0 for d in DOMAINS} for s in starts}
    since = timezone.make_aware(datetime.combine(starts[0], time.min))
    for domain, created in Post.objects.filter(author=user, created_at__gte=since).values_list("domain", "created_at"):
        k = key(timezone.localtime(created).date())
        if k in buckets:
            buckets[k][domain] += 1

    out = []
    for s in starts:
        entries = buckets[s]
        out.append({
            "start": s.isoformat(),
            **{d: entries[d] * POINTS_PER_POST for d in DOMAINS},
            "entries": sum(entries.values()),
        })
    return {"period": period, "points_per_entry": POINTS_PER_POST, "buckets": out}


def pulse():
    """Platform-wide counts for the last 24 hours, shown in the feed's hero."""
    since = timezone.now() - timedelta(hours=24)
    recent = Post.objects.filter(created_at__gte=since)
    by_domain = dict(recent.values_list("domain").annotate(n=Count("id")))
    return {
        "people_today": recent.values("author").distinct().count(),
        "by_domain": {d: by_domain.get(d, 0) for d in DOMAINS},
    }


def leaderboard_today(viewer, limit=3):
    """Who grew the most today (calendar day in TIME_ZONE, i.e. India).

    Score = points earned today (POINTS_PER_POST per entry). Ties go to whoever
    grew in more areas today, then to whoever reached that score first.
    """
    from accounts.models import User

    now = timezone.localtime()
    start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    rows = Post.objects.filter(created_at__gte=start, author__is_active=True).values_list(
        "author_id", "domain", "created_at")

    agg = {}
    for author_id, domain, created in rows:
        a = agg.setdefault(author_id, {"entries": 0, "domains": set(), "reached_at": created})
        a["entries"] += 1
        a["domains"].add(domain)
        a["reached_at"] = max(a["reached_at"], created)
    ranked = sorted(agg.items(), key=lambda kv: (-kv[1]["entries"], -len(kv[1]["domains"]), kv[1]["reached_at"]))

    top_ids = [uid for uid, _ in ranked[:limit]]
    users = User.objects.in_bulk(top_ids)
    top = []
    for rank, (uid, a) in enumerate(ranked[:limit], start=1):
        u = users[uid]
        top.append({
            "rank": rank, "username": u.username, "full_name": u.full_name, "initials": u.initials,
            "color": u.color, "avatar_url": u.avatar_url,
            "points": a["entries"] * POINTS_PER_POST, "entries": a["entries"],
            "domains": [d for d in DOMAINS if d in a["domains"]],
        })

    me = None
    for rank, (uid, a) in enumerate(ranked, start=1):
        if uid == viewer.pk:
            me = {"rank": rank, "points": a["entries"] * POINTS_PER_POST, "entries": a["entries"]}
            break
    return {"date": start.date().isoformat(), "participants": len(ranked), "top": top, "me": me}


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
