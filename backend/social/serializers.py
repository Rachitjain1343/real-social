import json
import re

from rest_framework import serializers

from accounts.serializers import PublicUserSerializer

from .models import Post, Question

# Same rule as the composer in the app: posts are growth, not highlights.
HIGHLIGHT_WORDS = re.compile(
    r"\b(vacation|holiday trip|bought|new phone|outfit|ootd|selfie|party|shopping|haul|got gifted)\b", re.I
)


class PostSerializer(serializers.ModelSerializer):
    author = PublicUserSerializer(read_only=True)
    counts = serializers.SerializerMethodField()
    my_reactions = serializers.SerializerMethodField()
    is_mine = serializers.SerializerMethodField()
    # Files are write-only; the stored photo URLs come back in photo_*_url.
    photo_before = serializers.ImageField(write_only=True, required=False)
    photo_after = serializers.ImageField(write_only=True, required=False)

    class Meta:
        model = Post
        fields = [
            "id", "author", "domain", "title", "before_value", "after_value", "time_taken", "proof",
            "what_i_did", "what_i_learned", "photo_before_url", "photo_after_url", "progress",
            "created_at", "counts", "my_reactions", "is_mine", "photo_before", "photo_after",
        ]
        read_only_fields = ["photo_before_url", "photo_after_url", "created_at"]

    def get_counts(self, p):
        if hasattr(p, "n_inspired"):  # filled in by annotated_posts() in views.py
            return {"inspired": p.n_inspired, "tries": p.n_tries, "asks": p.n_asks}
        return {
            "inspired": p.reactions.filter(kind="inspired").count(),
            "tries": p.reactions.filter(kind="tries").count(),
            "asks": p.questions.count(),
        }

    def get_my_reactions(self, p):
        if hasattr(p, "my_inspired"):
            return [k for k, on in (("inspired", p.my_inspired), ("tries", p.my_tries)) if on]
        user = self.context["request"].user
        return list(p.reactions.filter(user=user).values_list("kind", flat=True))

    def get_is_mine(self, p):
        return p.author_id == self.context["request"].user.pk

    # ---------- the growth check, enforced on the server too
    def _clean(self, attrs, key):
        return (attrs.get(key) or "").strip()

    def validate_progress(self, value):
        if value in (None, "", {}):
            return None
        if isinstance(value, str):
            try:
                value = json.loads(value)
            except ValueError:
                raise serializers.ValidationError("Progress must be valid JSON.")
        if not isinstance(value, dict) or value.get("kind") not in ("line", "steps", "dots"):
            raise serializers.ValidationError("Progress kind must be line, steps or dots.")
        if value["kind"] == "line":
            s = value.get("s")
            if not isinstance(s, list) or not 2 <= len(s) <= 30 or not all(isinstance(n, (int, float)) for n in s):
                raise serializers.ValidationError("A trend needs 2 to 30 numbers.")
            return {"kind": "line", "s": s, "unit": str(value.get("unit", ""))[:16],
                    "x": [str(x)[:12] for x in (value.get("x") or ["Start", "Now"])][:2]}
        if value["kind"] == "steps":
            steps = value.get("steps")
            if not isinstance(steps, list) or not 2 <= len(steps) <= 8:
                raise serializers.ValidationError("Milestones need 2 to 8 steps.")
            return {"kind": "steps", "steps": [str(x)[:40] for x in steps]}
        done, total = int(value.get("done", 0)), int(value.get("total", 0))
        if not 1 <= total <= 31 or not 0 <= done <= total:
            raise serializers.ValidationError("A streak needs a total between 1 and 31.")
        return {"kind": "dots", "done": done, "total": total, "label": str(value.get("label", ""))[:40]}

    def validate(self, attrs):
        if self.instance is None or "domain" in attrs:
            if not attrs.get("domain") and not (self.instance and self.instance.domain):
                raise serializers.ValidationError({"domain": "Pick a domain: physical, academic or social."})
        merged = {k: self._clean(attrs, k) if k in attrs else getattr(self.instance, k, "")
                  for k in ("title", "before_value", "after_value", "what_i_did", "what_i_learned", "time_taken", "proof")}
        errors = {}
        if len(merged["title"]) < 8:
            errors["title"] = "Say what grew in at least 8 characters."
        if not merged["before_value"]:
            errors["before_value"] = "Fill in where you started."
        if not merged["after_value"]:
            errors["after_value"] = "Fill in where you are now."
        if len(merged["what_i_did"]) < 40:
            errors["what_i_did"] = "Describe what you did in at least 40 characters."
        if len(merged["what_i_learned"]) < 10:
            errors["what_i_learned"] = "Add one thing you learned (10+ characters)."
        if HIGHLIGHT_WORDS.search(" ".join([merged["title"], merged["what_i_did"], merged["what_i_learned"]])):
            errors["non_field_errors"] = [
                "This sounds more like a highlight than growth. Real Social only shows what changed in you."
            ]
        if errors:
            raise serializers.ValidationError(errors)
        for k, v in merged.items():
            if k in attrs:
                attrs[k] = v
        return attrs


class QuestionSerializer(serializers.ModelSerializer):
    asker = PublicUserSerializer(read_only=True)

    class Meta:
        model = Question
        fields = ["id", "post", "asker", "body", "answer", "answered_at", "created_at"]
        read_only_fields = ["post", "answer", "answered_at", "created_at"]

    def validate_body(self, v):
        v = v.strip()
        if len(v) < 5:
            raise serializers.ValidationError("Write a question of at least 5 characters.")
        return v
