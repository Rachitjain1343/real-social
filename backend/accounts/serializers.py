import re

from django.contrib.auth import password_validation
from rest_framework import serializers

from .models import DOMAIN_CHOICES, USERNAME_RULE, User

DOMAIN_KEYS = [k for k, _ in DOMAIN_CHOICES]


class PublicUserSerializer(serializers.ModelSerializer):
    """What anyone logged in may see about a person."""

    initials = serializers.ReadOnlyField()
    color = serializers.ReadOnlyField()

    class Meta:
        model = User
        fields = ["username", "full_name", "bio", "avatar_url", "initials", "color"]


class MeSerializer(serializers.ModelSerializer):
    initials = serializers.ReadOnlyField()
    color = serializers.ReadOnlyField()
    following_count = serializers.SerializerMethodField()
    follower_count = serializers.SerializerMethodField()
    post_count = serializers.SerializerMethodField()
    unseen_activity = serializers.SerializerMethodField()
    # False for accounts made with Google that never set a password
    has_password = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id", "username", "email", "full_name", "bio", "avatar_url", "domains", "initials", "color",
            "following_count", "follower_count", "post_count", "unseen_activity", "date_joined", "has_password",
        ]
        read_only_fields = ["id", "username", "email", "avatar_url", "date_joined"]

    def get_has_password(self, u):
        return u.has_usable_password()

    def get_following_count(self, u):
        return u.following_set.count()

    def get_follower_count(self, u):
        return u.follower_set.count()

    def get_post_count(self, u):
        return u.posts.count()

    def get_unseen_activity(self, u):
        from social.activity import unseen_count
        return unseen_count(u)

    def validate_domains(self, value):
        if not isinstance(value, list) or any(v not in DOMAIN_KEYS for v in value):
            raise serializers.ValidationError("Domains must be a list of physical, academic or social.")
        return sorted(set(value), key=DOMAIN_KEYS.index)

    def validate_full_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Add your full name.")
        return value


class RegisterSerializer(serializers.Serializer):
    full_name = serializers.CharField(max_length=80)
    username = serializers.CharField(max_length=20)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, min_length=8, max_length=128)
    domains = serializers.ListField(child=serializers.ChoiceField(choices=DOMAIN_KEYS), allow_empty=False)

    def validate_full_name(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Add your full name.")
        return value

    def validate_username(self, value):
        value = value.strip().lower().lstrip("@")
        USERNAME_RULE(value)
        if User.objects.filter(username=value).exists():
            raise serializers.ValidationError(f"@{value} is taken. Try another username.")
        return value

    def validate_email(self, value):
        value = value.strip().lower()
        if User.objects.filter(email=value).exists():
            raise serializers.ValidationError("An account with this email already exists. Try logging in.")
        return value

    def validate(self, data):
        user = User(username=data["username"], email=data["email"], full_name=data["full_name"])
        password_validation.validate_password(data["password"], user)
        return data

    def create(self, data):
        return User.objects.create_user(
            username=data["username"],
            email=data["email"],
            password=data["password"],
            full_name=data["full_name"],
            domains=sorted(set(data["domains"]), key=DOMAIN_KEYS.index),
        )


class LoginSerializer(serializers.Serializer):
    login = serializers.CharField(help_text="Email or username")
    password = serializers.CharField(write_only=True)


class PasswordChangeSerializer(serializers.Serializer):
    current_password = serializers.CharField()
    new_password = serializers.CharField(min_length=8, max_length=128)


class PasswordResetConfirmSerializer(serializers.Serializer):
    uid = serializers.CharField()
    token = serializers.CharField()
    new_password = serializers.CharField(min_length=8, max_length=128)
