from django.contrib import admin

from .models import AcceleratorApplication, Post, WorkbookGift, Question, Reaction, Report, Resource


@admin.register(Post)
class PostAdmin(admin.ModelAdmin):
    list_display = ("title", "author", "domain", "created_at")
    list_filter = ("domain",)
    search_fields = ("title", "author__username")
    raw_id_fields = ("author",)


@admin.register(Report)
class ReportAdmin(admin.ModelAdmin):
    list_display = ("post", "reporter", "reason", "resolved", "created_at")
    list_filter = ("resolved",)
    list_editable = ("resolved",)
    raw_id_fields = ("post", "reporter")


@admin.register(Resource)
class ResourceAdmin(admin.ModelAdmin):
    """Growth accelerator resources. Only staff can add them; users only see active ones."""

    list_display = ("title", "domain", "kind", "provider", "city", "is_free", "is_active", "order")
    list_filter = ("domain", "kind", "is_active", "is_free", "city")
    list_editable = ("is_active", "order")
    search_fields = ("title", "provider", "description", "city")
    fieldsets = (
        (None, {"fields": ("domain", "kind", "title", "provider", "description", "url", "is_free")}),
        ("Place (leave empty for online resources)", {"fields": ("city", "address", ("latitude", "longitude"))}),
        ("Display", {"fields": ("is_active", "order")}),
    )


def _answer_text(q, v):
    if v is None or v == "" or v == []:
        return "—"
    if q["type"] == "sport":
        return f"Yes: {v['which']}" if v.get("plays") else "No"
    if q["type"] in ("multi", "goals"):
        return "; ".join(v)
    if q["type"] == "scale":
        return f"{v} / {q['max']}"
    return str(v)


@admin.action(description="Export selected to CSV")
def export_csv(modeladmin, request, queryset):
    import csv
    from django.http import HttpResponse

    from .program import QUESTIONS
    resp = HttpResponse(content_type="text/csv; charset=utf-8")
    resp["Content-Disposition"] = 'attachment; filename="accelerator-applications.csv"'
    resp.write("﻿")  # so Excel reads the Indian characters correctly
    w = csv.writer(resp)
    w.writerow(["username", "joined", "payment", "payment_reference", "payment_confirmed", "workbook_sent", "guardian_ok",
                "workbook_copy", "delivery_address", "delivery_pincode", "coupon", "amount_due"]
               + [q["label"] for q in QUESTIONS.values()])
    for app in queryset.select_related("user"):
        w.writerow([app.user.username, app.created_at.strftime("%Y-%m-%d"), app.payment_status, app.payment_reference,
                    app.payment_confirmed_at.strftime("%Y-%m-%d") if app.payment_confirmed_at else "",
                    app.workbook_sent_at.strftime("%Y-%m-%d") if app.workbook_sent_at else "", app.guardian_ok,
                    app.get_workbook_format_display(), app.delivery_address, app.delivery_pincode,
                    app.coupon_code, app.amount_due]
                   + [_answer_text(q, app.answers.get(k)) for k, q in QUESTIONS.items()])
    return resp


class WorkbookSentFilter(admin.SimpleListFilter):
    title = "workbook"
    parameter_name = "workbook"

    def lookups(self, request, model_admin):
        return [("pending", "Not sent yet"), ("sent", "Sent")]

    def queryset(self, request, queryset):
        if self.value() == "pending":
            return queryset.filter(workbook_sent_at__isnull=True)
        if self.value() == "sent":
            return queryset.filter(workbook_sent_at__isnull=False)
        return queryset


class PaymentFilter(admin.SimpleListFilter):
    title = "payment"
    parameter_name = "payment"

    def lookups(self, request, model_admin):
        return [("pending", "Waiting for payment"), ("submitted", "Paid, needs checking"), ("confirmed", "Confirmed")]

    def queryset(self, request, queryset):
        if self.value() == "pending":
            return queryset.filter(payment_confirmed_at__isnull=True, payment_reference="")
        if self.value() == "submitted":
            return queryset.filter(payment_confirmed_at__isnull=True).exclude(payment_reference="")
        if self.value() == "confirmed":
            return queryset.filter(payment_confirmed_at__isnull=False)
        return queryset


@admin.action(description="Mark payment confirmed (checked in bank app)")
def mark_payment_confirmed(modeladmin, request, queryset):
    from django.utils import timezone
    n = queryset.filter(payment_confirmed_at__isnull=True).update(payment_confirmed_at=timezone.now())
    modeladmin.message_user(request, f"Confirmed {n} payment(s).")


@admin.action(description="Undo payment confirmation")
def unmark_payment_confirmed(modeladmin, request, queryset):
    n = queryset.update(payment_confirmed_at=None)
    modeladmin.message_user(request, f"Removed confirmation from {n} payment(s).")


@admin.action(description="Mark workbook as sent (today)")
def mark_workbook_sent(modeladmin, request, queryset):
    from django.contrib import messages
    from django.utils import timezone
    unpaid = queryset.filter(payment_confirmed_at__isnull=True).count()
    n = queryset.filter(workbook_sent_at__isnull=True, payment_confirmed_at__isnull=False).update(workbook_sent_at=timezone.now())
    modeladmin.message_user(request, f"Marked {n} workbook(s) as sent.")
    if unpaid:
        modeladmin.message_user(request, f"Skipped {unpaid}: payment not confirmed yet.", level=messages.WARNING)


@admin.action(description="Mark workbook as not sent")
def mark_workbook_not_sent(modeladmin, request, queryset):
    n = queryset.update(workbook_sent_at=None)
    modeladmin.message_user(request, f"Marked {n} workbook(s) as not sent.")


@admin.register(AcceleratorApplication)
class AcceleratorApplicationAdmin(admin.ModelAdmin):
    """Applications to the Accelerator program. Private data: staff only."""

    list_display = ("full_name", "college", "year", "city", "focus_area", "whatsapp", "payment", "workbook_format", "amount", "payment_reference", "workbook_sent", "created_at")
    list_filter = (PaymentFilter, "workbook_format", "coupon_code", WorkbookSentFilter, "focus_area", "year", "city", "created_at")
    search_fields = ("full_name", "college", "field", "city", "email", "whatsapp", "payment_reference", "user__username")
    ordering = ("-created_at",)
    date_hierarchy = "created_at"
    actions = [mark_payment_confirmed, unmark_payment_confirmed, mark_workbook_sent, mark_workbook_not_sent, export_csv]
    readonly_fields = ("user", "created_at", "updated_at", "guardian_ok", "workbook_format", "delivery_address",
                       "delivery_pincode", "amount", "coupon_code", "payment_reference", "payment_submitted_at",
                       "payment_confirmed_at", "workbook_sent_at", "all_answers")
    fields = readonly_fields

    @admin.display(description="Payment", ordering="payment_confirmed_at")
    def payment(self, obj):
        return {"confirmed": "\u2705 Confirmed", "submitted": "\U0001F553 Check UTR", "pending": "\u2014 Not paid"}[obj.payment_status]

    @admin.display(description="Amount to check", ordering="amount_paise")
    def amount(self, obj):
        if obj.payment_reference.startswith("GIFT"):
            return "\U0001F381 Gift"
        return obj.amount_due or "\u2014"

    @admin.display(description="Workbook", boolean=True, ordering="workbook_sent_at")
    def workbook_sent(self, obj):
        return obj.workbook_sent_at is not None

    def has_add_permission(self, request):
        return False  # people apply in the app

    def has_change_permission(self, request, obj=None):
        return False  # answers belong to the applicant; staff can view, export or delete

    @admin.display(description="Answers")
    def all_answers(self, obj):
        from django.utils.html import format_html, format_html_join

        from .program import SECTIONS
        parts = []
        for s in SECTIONS:
            rows = format_html_join("", '<tr><th style="text-align:left;padding:4px 12px 4px 0;font-weight:500">{}</th><td style="padding:4px 0">{}</td></tr>',
                                    ((q["label"], _answer_text(q, obj.answers.get(q["key"]))) for q in s["questions"]))
            parts.append(format_html('<h3 style="margin:14px 0 4px">{}</h3><table>{}</table>', s["title"], rows))
        return format_html_join("", "{}", ((p,) for p in parts))


@admin.action(description="Confirm payment and email the gift")
def confirm_and_send_gift(modeladmin, request, queryset):
    from django.contrib import messages
    from django.utils import timezone

    from .gifts import send_gift_email
    sent, failed = 0, []
    for gift in queryset.filter(redeemed_at__isnull=True, email_sent_at__isnull=True):
        if not gift.payment_confirmed_at:
            gift.payment_confirmed_at = timezone.now()
            gift.save(update_fields=["payment_confirmed_at"])
        if send_gift_email(gift):
            sent += 1
        else:
            failed.append(gift.recipient_name)
    modeladmin.message_user(request, f"Confirmed and emailed {sent} gift(s).")
    if failed:
        modeladmin.message_user(request, "Payment confirmed, but the email could not be sent to: " + ", ".join(failed)
                                + ". Try this action again later.", level=messages.ERROR)


@admin.action(description="Resend the gift email")
def resend_gift(modeladmin, request, queryset):
    from django.contrib import messages

    from .gifts import send_gift_email
    gifts = queryset.filter(payment_confirmed_at__isnull=False, redeemed_at__isnull=True)
    sent = sum(send_gift_email(g) for g in gifts)
    modeladmin.message_user(request, f"Resent {sent} gift email(s).")
    if skipped := queryset.count() - gifts.count():
        modeladmin.message_user(request, f"Skipped {skipped}: payment not confirmed, or already used.", level=messages.WARNING)


@admin.register(WorkbookGift)
class WorkbookGiftAdmin(admin.ModelAdmin):
    """Digital workbooks bought as gifts. Check the UTR in the bank app, then confirm: that emails the gift."""

    list_display = ("recipient_name", "recipient_email", "giver_name", "amount", "payment_reference", "state", "created_at")
    list_filter = ("payment_confirmed_at", "email_sent_at", "redeemed_at", "coupon_code")
    search_fields = ("recipient_name", "recipient_email", "giver_name", "payment_reference", "code", "giver__username")
    actions = [confirm_and_send_gift, resend_gift]
    readonly_fields = ("giver", "giver_name", "recipient_name", "recipient_email", "note", "amount", "coupon_code",
                       "payment_reference", "payment_submitted_at", "payment_confirmed_at", "email_sent_at", "code",
                       "redeemed_by", "redeemed_at", "created_at")
    fields = readonly_fields

    @admin.display(description="Amount to check", ordering="amount_paise")
    def amount(self, obj):
        return obj.amount_due

    @admin.display(description="Status")
    def state(self, obj):
        return {"submitted": "\U0001F553 Check UTR", "confirmed": "\u26A0\uFE0F Paid, email not sent",
                "sent": "\u2709\uFE0F Emailed", "redeemed": "\u2705 Used"}[obj.status]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False


admin.site.register(Reaction)
admin.site.register(Question)
admin.site.site_header = "Real Social admin"
