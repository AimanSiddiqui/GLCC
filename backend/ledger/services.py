"""The rules of posting. Callers hold the organization lock, so numbers never repeat."""

from django.utils import timezone
from rest_framework.exceptions import ValidationError

from .models import FiscalPeriod, Voucher, VoucherLine, VoucherType


def refuse(message):
    raise ValidationError({"detail": message})


def long_date(value):
    return f"{value.day} {value:%b %Y}"


def last_closing(org):
    """The latest year-end closing still in force. Nothing may change up to its date."""
    return Voucher.objects.filter(
        organization=org, is_closing=True, reverses=None, reversed_by=None
    ).order_by("-date").first()


def check_period(org, date):
    last = last_closing(org)
    if last and date <= last.date:
        refuse(f"The books are closed up to {long_date(last.date)}.")
    period = FiscalPeriod.objects.filter(
        organization=org, start__lte=date, end__gte=date
    ).first()
    if period is None:
        refuse(f"No fiscal period covers {date}. Add one first.")
    if period.is_closed:
        refuse(f"{period.name} is closed.")


def check_lines(lines):
    if len(lines) < 2:
        refuse("A voucher needs at least two lines.")
    for n, line in enumerate(lines, 1):
        account = line.account
        if account is None:
            refuse(f"Line {n} has no account.")
        if not (line.debit or line.credit):
            refuse(f"Line {n} has no amount.")
        if not account.is_postable:
            refuse(f"{account} is a group and can't take entries.")
        if not account.is_active:
            refuse(f"{account} is switched off.")
    debit, credit = sum(x.debit for x in lines), sum(x.credit for x in lines)
    if debit != credit:
        refuse(f"Debits and credits differ by {abs(debit - credit):,.2f}.")


def give_number(voucher, user):
    kind = VoucherType.objects.get(pk=voucher.type_id)
    voucher.number = f"{kind.code}-{kind.next_number:04d}"
    kind.next_number += 1
    kind.save(update_fields=["next_number"])
    voucher.status = Voucher.Status.POSTED
    voucher.posted_by, voucher.posted_at = user, timezone.now()


def post_voucher(voucher, user):
    if voucher.status != Voucher.Status.DRAFT:
        refuse("This voucher is already posted.")
    check_period(voucher.organization, voucher.date)
    check_lines(list(voucher.lines.select_related("account")))
    give_number(voucher, user)
    voucher.version += 1
    voucher.save()


def reverse_voucher(original, date, user):
    if original.status != Voucher.Status.POSTED:
        refuse("Only posted vouchers can be reversed.")
    if hasattr(original, "reversed_by"):
        refuse(f"Already reversed by {original.reversed_by.number}.")
    if original.is_closing:
        refuse("This is a year-end closing. Undo it under Fiscal periods.")
    if original.reverses_id:
        refuse("This is a reversal itself. Enter a new voucher instead.")
    if date < original.date:
        refuse("A reversal can't be dated before the voucher it reverses.")
    check_period(original.organization, date)
    return write_reversal(original, date, user)


def write_reversal(original, date, user):
    voucher = Voucher(
        organization=original.organization, type=original.type, date=date,
        reference=original.reference, note=f"Reversal of {original.number}",
        reverses=original, created_by=user, is_closing=original.is_closing,
    )
    give_number(voucher, user)
    voucher.save()
    # The accounts are not checked again: one switched off since must stay correctable.
    VoucherLine.objects.bulk_create(
        VoucherLine(
            voucher=voucher, position=x.position, account=x.account,
            description=x.description, debit=x.credit, credit=x.debit,
        )
        for x in original.lines.all()
    )
    return voucher
