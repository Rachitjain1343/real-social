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


class Resource(models.Model):
    """A "Growth accelerator" resource: something that helps people grow in a domain.

    Only staff add these, in the admin panel. Online resources (courses, lectures,
    videos) leave the location fields empty; places (turfs, gyms, cafes) fill in a
    city and, for "near you" sorting, map coordinates.
    """

    KIND_CHOICES = [
        ("Learn online", [("course", "Course"), ("lecture", "Lecture"), ("video", "Video / playlist"),
                          ("article", "Article / guide"), ("book", "Book")]),
        ("Places & people", [("turf", "Turf / ground"), ("gym", "Gym"), ("trainer", "Trainer / coach"),
                             ("class", "Class / studio"), ("cafe", "Cafe"), ("club", "Club / community"),
                             ("event", "Event / meetup")]),
        ("Other", [("other", "Other")]),
    ]

    domain = models.CharField(max_length=10, choices=DOMAIN_CHOICES, db_index=True)
    kind = models.CharField(max_length=10, choices=KIND_CHOICES)
    title = models.CharField(max_length=120)
    provider = models.CharField(max_length=80, blank=True, help_text='e.g. "Harvard (CS50)", "Stanford Online", the venue name')
    description = models.CharField(max_length=300, blank=True)
    url = models.URLField(max_length=500, help_text="Where the Open button goes: the course page, video, or the place on Google Maps")
    is_free = models.BooleanField(default=True)
    city = models.CharField(max_length=60, blank=True, help_text="Leave empty for online resources")
    address = models.CharField(max_length=200, blank=True)
    latitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True,
                                   help_text="For 'near you'. In Google Maps, right-click the place and click the numbers to copy them.")
    longitude = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    is_active = models.BooleanField(default=True, help_text="Untick to hide it without deleting it")
    order = models.PositiveIntegerField(default=0, help_text="Lower numbers show first")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["order", "title"]

    def __str__(self):
        return f"{self.get_domain_display()} · {self.title}"

    @property
    def is_place(self):
        return bool(self.city or self.latitude is not None)

    def clean(self):
        from django.core.exceptions import ValidationError
        if (self.latitude is None) != (self.longitude is None):
            raise ValidationError("Fill in both latitude and longitude, or neither.")
        if self.latitude is not None and not (-90 <= self.latitude <= 90 and -180 <= self.longitude <= 180):
            raise ValidationError("Those coordinates are out of range.")


class AcceleratorApplication(models.Model):
    """A person's application to the Accelerator personal program.

    All answers live in `answers` (validated against social/program.py). A few
    are copied into their own columns so the admin list can filter and sort.
    Private: only the person and staff can see it. Deleted with the account.
    """

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="accelerator")
    answers = models.JSONField()
    full_name = models.CharField(max_length=80)
    whatsapp = models.CharField(max_length=20)
    email = models.EmailField()
    age = models.PositiveSmallIntegerField()
    city = models.CharField(max_length=60)
    college = models.CharField(max_length=120)
    year = models.CharField(max_length=10)
    field = models.CharField(max_length=80)
    focus_area = models.CharField(max_length=10)
    commitment = models.PositiveSmallIntegerField()
    guardian_ok = models.BooleanField(default=False, help_text="Under 18: confirmed a parent or guardian knows")
    # Payment (UPI QR, checked by hand): the member enters their UPI transaction ID,
    # staff check it in the bank app and confirm it in the admin panel.
    payment_reference = models.CharField(max_length=30, blank=True, help_text="UPI transaction ID (UTR) the member entered")
    payment_submitted_at = models.DateTimeField(null=True, blank=True)
    payment_confirmed_at = models.DateTimeField(null=True, blank=True, help_text="When you confirmed the payment arrived")
    workbook_sent_at = models.DateTimeField(null=True, blank=True, help_text="When you sent this person their workbook")
    # Workbook copy the member chose when paying: digital (Rs 99) or printed (Rs 159,
    # Indore only, Porter delivery fee paid on arrival).
    FORMAT_CHOICES = [("digital", "Digital copy (₹99)"), ("print", "Printed copy (₹159 + delivery)")]
    workbook_format = models.CharField(max_length=10, choices=FORMAT_CHOICES, default="digital", db_default="digital")
    delivery_address = models.TextField(blank=True, default="", db_default="", help_text="Printed copy only: delivery address in Indore")
    delivery_pincode = models.CharField(max_length=6, blank=True, default="", db_default="")
    # What the member was asked to pay (see social/pricing.py), so staff know the amount to look for.
    coupon_code = models.CharField(max_length=20, blank=True, default="", db_default="")
    amount_paise = models.PositiveIntegerField(null=True, blank=True, help_text="Amount due, in paise (9900 = Rs 99)")

    @property
    def amount_due(self):
        from .pricing import rupees
        return rupees(self.amount_paise) if self.amount_paise else ""

    @property
    def payment_status(self):
        if self.payment_confirmed_at:
            return "confirmed"
        return "submitted" if self.payment_reference else "pending"
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "Accelerator application"

    def __str__(self):
        return f"{self.full_name} ({self.college}, {self.year})"

    COPIED = ["full_name", "whatsapp", "email", "age", "city", "college", "year", "field", "focus_area", "commitment"]

    def set_answers(self, answers: dict):
        self.answers = answers
        for f in self.COPIED:
            setattr(self, f, answers[f])


class WorkbookGift(models.Model):
    """A digital Accelerator workbook that one member pays for and gives to someone else.

    Flow: the giver fills in the gift form and pays by UPI -> staff check the payment
    and confirm it in the admin panel, which emails the person a gift code -> they
    sign up, fill in the form, and use the code instead of paying (see gifts.py).
    The code is never shown to the giver, so it only works once the payment is confirmed.
    """

    giver = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="gifts_given")
    giver_name = models.CharField(max_length=80, help_text="Name shown in the gift email")
    recipient_name = models.CharField(max_length=80)
    recipient_email = models.EmailField()
    note = models.CharField(max_length=300, blank=True, default="", help_text="Optional message from the giver")
    code = models.CharField(max_length=12, unique=True)
    coupon_code = models.CharField(max_length=20, blank=True, default="")
    amount_paise = models.PositiveIntegerField(help_text="Amount due, in paise (9900 = Rs 99)")
    payment_reference = models.CharField(max_length=30, help_text="UPI transaction ID (UTR) the giver entered")
    payment_submitted_at = models.DateTimeField()
    payment_confirmed_at = models.DateTimeField(null=True, blank=True)
    email_sent_at = models.DateTimeField(null=True, blank=True, help_text="When the gift email reached our email service")
    redeemed_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
                                    related_name="gifts_received")
    redeemed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "Workbook gift"

    def __str__(self):
        return f"{self.giver_name} -> {self.recipient_name}"

    @property
    def amount_due(self):
        from .pricing import rupees
        return rupees(self.amount_paise)

    @property
    def status(self):
        if self.redeemed_at:
            return "redeemed"
        if self.email_sent_at:
            return "sent"
        if self.payment_confirmed_at:
            return "confirmed"   # paid, but the email failed: resend from the admin panel
        return "submitted"


class DatePlan(models.Model):
    host = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="date_plans")
    guest = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
                              related_name="accepted_dates")
    category = models.CharField(max_length=10, choices=DOMAIN_CHOICES)
    agreed_at = models.DateTimeField(null=True, blank=True)
    activity = models.CharField(max_length=120)
    place = models.CharField(max_length=160)
    photo_url = models.URLField(max_length=500, blank=True)
    photo_id = models.CharField(max_length=255, blank=True)
    starts_at = models.DateTimeField(db_index=True)

    class Meta:
        ordering = ["starts_at", "id"]


class DateInterest(models.Model):
    plan = models.ForeignKey(DatePlan, on_delete=models.CASCADE, related_name="interests")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["plan", "user"], name="one_interest_per_date")]


class DateMessage(models.Model):
    plan = models.ForeignKey(DatePlan, on_delete=models.CASCADE, related_name="messages")
    sender = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    body = models.CharField(max_length=1000)
    sent_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["id"]
