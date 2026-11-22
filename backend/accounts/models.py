from django.contrib.auth.models import AbstractUser
from django.core.validators import RegexValidator
from django.db import models

USERNAME_RULE = RegexValidator(
    r"^[a-z0-9._]{3,20}$",
    "Usernames are 3 to 20 lowercase letters, numbers, dots or underscores.",
)

DOMAIN_CHOICES = [("physical", "Physical"), ("academic", "Academic"), ("social", "Social")]

AVATAR_COLORS = ["#3553D1", "#D9482B", "#B57A00", "#1F8A55", "#7A4BC9", "#0E7C86", "#B23A6B"]


class User(AbstractUser):
    """A Real Social account. Uses Django's built-in password hashing and login."""

    username = models.CharField(max_length=20, unique=True, validators=[USERNAME_RULE])
    email = models.EmailField(unique=True)
    full_name = models.CharField(max_length=80)
    bio = models.CharField(max_length=200, blank=True)
    avatar_url = models.URLField(max_length=500, blank=True)
    avatar_public_id = models.CharField(max_length=255, blank=True)
    # Which domains the person wants to grow in, e.g. ["physical", "social"]
    domains = models.JSONField(default=list, blank=True)
    # When the person last opened the Activity page (drives the badge count)
    activity_seen_at = models.DateTimeField(null=True, blank=True)

    REQUIRED_FIELDS = ["email", "full_name"]

    def save(self, *args, **kwargs):
        self.username = (self.username or "").lower()
        self.email = (self.email or "").lower()
        super().save(*args, **kwargs)

    @property
    def initials(self):
        parts = (self.full_name or self.username).split()
        return "".join(p[0] for p in parts[:2]).upper() or "?"

    @property
    def color(self):
        return AVATAR_COLORS[sum(map(ord, self.username)) % len(AVATAR_COLORS)]

    def __str__(self):
        return f"@{self.username}"


class Follow(models.Model):
    follower = models.ForeignKey(User, on_delete=models.CASCADE, related_name="following_set")
    following = models.ForeignKey(User, on_delete=models.CASCADE, related_name="follower_set")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["follower", "following"], name="unique_follow"),
            models.CheckConstraint(condition=~models.Q(follower=models.F("following")), name="no_self_follow"),
        ]
        indexes = [models.Index(fields=["following", "-created_at"])]

    def __str__(self):
        return f"{self.follower} → {self.following}"
