from django.conf import settings
from django.db import models

from accounts.models import DOMAIN_CHOICES


class Post(models.Model):
    """One growth entry: a before, a now, what it took and what was learned."""

    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="posts")
    domain = models.CharField(max_length=10, choices=DOMAIN_CHOICES)
    title = models.CharField(max_length=90)
    before_value = models.CharField(max_length=32)
    after_value = models.CharField(max_length=32)
    time_taken = models.CharField(max_length=24, blank=True)
    proof = models.CharField(max_length=40, blank=True, help_text='e.g. "19 runs logged"')
    what_i_did = models.TextField(max_length=400)
    what_i_learned = models.CharField(max_length=140)
    photo_before_url = models.URLField(max_length=500, blank=True)
    photo_before_id = models.CharField(max_length=255, blank=True)
    photo_after_url = models.URLField(max_length=500, blank=True)
    photo_after_id = models.CharField(max_length=255, blank=True)
    # Optional chart data, e.g. {"kind": "line", "s": [1.2, 2, 5], "unit": "km", "x": ["Wk 1", "Wk 8"]}
    progress = models.JSONField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["author", "-created_at"]), models.Index(fields=["domain", "-created_at"])]

    def __str__(self):
        return self.title


class Reaction(models.Model):
    INSPIRED, TRIES = "inspired", "tries"
    KINDS = [(INSPIRED, "Inspired"), (TRIES, "I'll try this")]

    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name="reactions")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="reactions")
    kind = models.CharField(max_length=10, choices=KINDS)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["post", "user", "kind"], name="one_reaction_per_kind")]


class Question(models.Model):
    """An "Ask how" message on a post."""

    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name="questions")
    asker = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="questions")
    body = models.CharField(max_length=300)
    answer = models.CharField(max_length=500, blank=True)
    answered_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]


class Report(models.Model):
    post = models.ForeignKey(Post, on_delete=models.CASCADE, related_name="reports")
    reporter = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="reports")
    reason = models.CharField(max_length=300, blank=True)
    resolved = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["post", "reporter"], name="one_report_per_person")]
