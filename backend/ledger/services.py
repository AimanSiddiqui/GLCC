"""The rules of vouchers. Callers hold the organization lock, so numbers never repeat.

The database guards the outcome too: see migration 0004. That is why every voucher is written
as a draft with its lines first, and only then marked as posted.
"""

from django.utils import timezone

from common.errors import Conflict, RuleError
from common.rules import store

from .models import FiscalPeriod, Voucher, VoucherLine, VoucherType


def refuse(message):
    raise RuleError(message)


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


def check_draft(voucher):
    if voucher.status != Voucher.Status.DRAFT:
        refuse("Posted vouchers can only be reversed.")


def check_version(voucher, version):
    if version != voucher.version:
        raise Conflict("Someone else changed this voucher. Reopen it to see the latest version.")


def write_lines(voucher, lines):
    """`lines` are dicts of the fields of a line, in order."""
    voucher.lines.all().delete()
    VoucherLine.objects.bulk_create(
        VoucherLine(voucher=voucher, position=i, **line) for i, line in enumerate(lines, 1)
    )
    voucher._prefetched_objects_cache = {}


def create_draft(org, user, lines, **details):
    voucher = Voucher.objects.create(organization=org, created_by=user, **details)
    write_lines(voucher, lines)
    return voucher


def change_draft(voucher, version, lines=None, **details):
    """`version` is the one the user saw."""
    check_draft(voucher)
    check_version(voucher, version)
    store(voucher, {**details, "version": voucher.version + 1})
    if lines is not None:
        write_lines(voucher, lines)
    return voucher


def delete_draft(voucher):
    check_draft(voucher)
    voucher.delete()


def mark_posted(voucher, user):
    kind = VoucherType.objects.get(pk=voucher.type_id)
    voucher.number = f"{kind.code}-{kind.next_number:04d}"
    kind.next_number += 1
    kind.save(update_fields=["next_number"])
    voucher.status = Voucher.Status.POSTED
    voucher.posted_by, voucher.posted_at = user, timezone.now()
    voucher.save()


def post_voucher(voucher, user):
    if voucher.status != Voucher.Status.DRAFT:
        refuse("This voucher is already posted.")
    check_period(voucher.organization, voucher.date)
    check_lines(list(voucher.lines.select_related("account")))
    voucher.version += 1
    mark_posted(voucher, user)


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
    # The accounts are not checked again: one switched off since must stay correctable.
    voucher = create_draft(
        original.organization, user,
        [{"account": x.account, "description": x.description,
          "debit": x.credit, "credit": x.debit} for x in original.lines.all()],
        type=original.type, date=date, reference=original.reference,
        note=f"Reversal of {original.number}", reverses=original, is_closing=original.is_closing,
    )
    mark_posted(voucher, user)
    return voucher
