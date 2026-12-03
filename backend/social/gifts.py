"""Gifting a digital Accelerator workbook to someone else.

Codes look like GIFT7K3M9Q2P: "GIFT" + 8 characters without look-alikes (no 0/O, 1/I/L),
so they are easy to type from an email. A redeemed gift code becomes the
application's payment_reference, so staff can see in the admin list that it was a gift.
"""
import logging
import secrets

from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.utils import timezone
from django.utils.html import escape

log = logging.getLogger(__name__)

ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
PREFIX = "GIFT"


def new_code() -> str:
    from .models import WorkbookGift
    while True:
        code = PREFIX + "".join(secrets.choice(ALPHABET) for _ in range(8))
        if not WorkbookGift.objects.filter(code=code).exists():
            return code


def normalize(code) -> str:
    return "".join(str(code or "").split()).replace("-", "").upper()


def gift_link(gift) -> str:
    return f"{settings.FRONTEND_URL}/program?gift={gift.code}"


def email_parts(gift):
    """(subject, text, html) of the email the person receiving the gift gets."""
    giver, name, link = gift.giver_name, gift.recipient_name, gift_link(gift)
    subject = f"{giver} gifted you a Real Social Accelerator workbook"
    wish = f"{giver} wishes you amazing growth in the year ahead!"
    steps = [
        "Open your gift link and log in or sign up (it's free).",
        "Fill in the short form about your goals (about 5 minutes).",
        "Tap \"Use my gift\". No payment needed: it's already paid for.",
    ]
    text = "\n".join([
        f"Hi {name},",
        "",
        f"{giver} has gifted you a personal Accelerator workbook from Real Social: a plan made just for you, "
        "for your studies, your friendships and your health.",
        "",
        wish,
        *(["", f"A note from {giver}:", f"\"{gift.note}\""] if gift.note else []),
        "",
        "To get your workbook:",
        *[f"{i}. {s}" for i, s in enumerate(steps, 1)],
        "",
        f"Your gift link: {link}",
        f"Your gift code: {gift.code}",
        "",
        "We then build your workbook around your answers and send it to you on WhatsApp or by email.",
        "",
        "Real Social",
    ])
    e = escape
    note = (f'<p style="margin:0 0 18px;padding:12px 14px;border-left:3px solid #D9482B;background:#F6F1E7">'
            f'<span style="font-size:13px;color:#5E5A52">A note from {e(giver)}</span><br>'
            f'&ldquo;{e(gift.note)}&rdquo;</p>') if gift.note else ""
    html = f"""<div style="background:#F6F1E7;padding:24px 12px;font-family:Inter,Arial,sans-serif;color:#16181D">
<div style="max-width:520px;margin:0 auto;background:#FFFDF8;border:1.5px solid #16181D;border-radius:8px;padding:28px 24px">
<p style="margin:0 0 6px;font-size:13px;font-weight:600;color:#B23A1E;letter-spacing:.04em;text-transform:uppercase">A gift for you</p>
<h1 style="margin:0 0 16px;font-size:24px;line-height:1.25">{e(giver)} gifted you a Real Social Accelerator workbook</h1>
<p style="margin:0 0 14px;font-size:16px;line-height:1.55">Hi {e(name)},<br>{e(giver)} has gifted you a personal Accelerator workbook:
a plan made just for you, for your studies, your friendships and your health.</p>
<p style="margin:0 0 18px;font-size:18px;font-weight:700;line-height:1.4">{e(wish)}</p>
{note}
<p style="margin:0 0 6px;font-weight:600">To get your workbook:</p>
<ol style="margin:0 0 20px;padding-left:20px;line-height:1.6">{"".join(f"<li>{e(s)}</li>" for s in steps)}</ol>
<p style="margin:0 0 20px"><a href="{e(link)}" style="display:inline-block;background:#16181D;color:#FFFDF8;text-decoration:none;font-weight:600;padding:12px 18px;border-radius:6px">Open my gift</a></p>
<p style="margin:0 0 18px;font-size:14px;color:#5E5A52">Your gift code: <b style="color:#16181D;letter-spacing:.06em">{e(gift.code)}</b></p>
<p style="margin:0;font-size:14px;color:#5E5A52;line-height:1.5">We then build your workbook around your answers and send it to you on WhatsApp or by email.<br>Real Social</p>
</div></div>"""
    return subject, text, html


def send_gift_email(gift) -> bool:
    """Email the gift. Returns True if our email service accepted it; logs and returns False otherwise."""
    subject, text, html = email_parts(gift)
    msg = EmailMultiAlternatives(subject, text, settings.DEFAULT_FROM_EMAIL, [gift.recipient_email])
    msg.attach_alternative(html, "text/html")
    try:
        msg.send()
    except Exception:
        log.exception("Gift email for gift %s could not be sent", gift.pk)
        return False
    gift.email_sent_at = timezone.now()
    gift.save(update_fields=["email_sent_at"])
    log.info("Gift email sent for gift %s", gift.pk)
    return True
