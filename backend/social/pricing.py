"""Accelerator program prices and coupon codes.

Amounts are in paise (₹1 = 100 paise) so discounts stay exact. To add a coupon,
add an entry to COUPONS; dates are inclusive and checked in India time.
"""
from dataclasses import dataclass
from datetime import date

from django.utils import timezone

PRICES = {"digital": 9900, "print": 15900}  # per month; printed copy + Porter delivery fee paid on arrival


@dataclass(frozen=True)
class Coupon:
    code: str
    percent_off: int
    formats: tuple   # which workbook copies it works on
    starts: date
    ends: date       # last valid day, inclusive
    label: str       # shown to members, e.g. "50% off the digital copy in December"


COUPONS = {
    c.code: c for c in [
        Coupon("RSNY50", 50, ("digital",), date(2026, 12, 1), date(2026, 12, 31), "50% off the digital copy in December"),
    ]
}


def rupees(paise: int) -> str:
    """9900 -> '₹99', 4950 -> '₹49.50'."""
    r, p = divmod(paise, 100)
    return f"₹{r:,}" + (f".{p:02d}" if p else "")


def normalize(code) -> str:
    return "".join(str(code or "").split()).upper()


def quote(fmt: str, code=""):
    """Price for a workbook copy with an optional coupon.

    Returns (amount_paise, coupon_or_None, error_message_or_""). An invalid code
    gives an error and the full price, so it is never applied silently.
    """
    base = PRICES[fmt]
    code = normalize(code)
    if not code:
        return base, None, ""
    c = COUPONS.get(code)
    if c is None:
        return base, None, "This coupon code doesn't exist. Check the spelling."
    today = timezone.localdate()
    if today < c.starts:
        return base, None, f"{c.code} starts on {c.starts.day} {c.starts:%B}."
    if today > c.ends:
        return base, None, f"{c.code} has expired."
    if fmt not in c.formats:
        names = " or ".join({"digital": "digital", "print": "printed"}[f] for f in c.formats)
        return base, None, f"{c.code} works only on the {names} copy."
    return base - base * c.percent_off // 100, c, ""
