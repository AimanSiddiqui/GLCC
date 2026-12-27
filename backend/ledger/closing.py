"""Closing a year: one voucher empties the income and expense accounts into equity.

Everything up to the date of the latest closing is locked. Undoing it posts a reversal, so
the closing itself stays visible. Callers hold the organization lock.
"""

from .models import Account, FiscalPeriod, Voucher, VoucherLine, VoucherType
from .reports import ZERO, balances, posted_lines
from .services import give_number, last_closing, long_date, refuse, write_reversal

RESULT = (Account.Type.INCOME, Account.Type.EXPENSE)


def result_balances(org, end):
    """What the income and expense accounts still hold, as (account, debit minus credit)."""
    sums = balances(
        posted_lines(org).filter(voucher__date__lte=end, account__type__in=RESULT)
    )
    accounts = Account.objects.filter(organization=org, pk__in=sums).order_by("code")
    return [(a, sums[a.pk]) for a in accounts if sums[a.pk]]


def drafts_until(org, end):
    return Voucher.objects.filter(
        organization=org, date__lte=end, status=Voucher.Status.DRAFT
    ).count()


def equity_accounts(org):
    return Account.objects.filter(
        organization=org, type=Account.Type.EQUITY, is_postable=True, is_active=True
    ).order_by("code")


def suggested_end(ends, last):
    """A year after the last closing if a period ends there, or else the last date there is."""
    if last:
        for end in ends:
            if (end.year, end.month) == (last.date.year + 1, last.date.month):
                return end
    return ends[0] if ends else None


def overview(org, end=None):
    """What the closing screen offers, and what closing at `end` would do."""
    last = last_closing(org)
    periods = FiscalPeriod.objects.filter(organization=org)
    ends = list(
        (periods.filter(end__gt=last.date) if last else periods)
        .order_by("-end").values_list("end", flat=True)
    )
    if end not in ends:
        end = suggested_end(ends, last)
    accounts = list(equity_accounts(org))
    types = list(VoucherType.objects.filter(organization=org).order_by("code"))
    account = next((a for a in accounts if "retained" in a.name.lower()), None)
    kind = last.type if last else next((t for t in types if t.code.upper() == "JV"), None)
    held = result_balances(org, end) if end else []
    income = -sum((v for a, v in held if a.type == Account.Type.INCOME), ZERO)
    expense = sum((v for a, v in held if a.type == Account.Type.EXPENSE), ZERO)
    return {
        "last": last and {"date": last.date, "voucher": last.pk, "number": last.number},
        "ends": ends, "end": end,
        "accounts": [{"id": a.pk, "label": str(a)} for a in accounts],
        "types": [{"id": t.pk, "label": t.name} for t in types],
        "account": account and account.pk, "type": kind and kind.pk,
        "income": income, "expense": expense, "profit": income - expense,
        "drafts": drafts_until(org, end) if end else 0,
        "open_periods": periods.filter(end__lte=end, is_closed=False).count() if end else 0,
    }


def close_year(org, end, account, kind, profit, user):
    """Returns the closing voucher and the periods that were still open.

    `profit` is what the user saw. Someone may have posted more since.
    """
    last = last_closing(org)
    if last and end <= last.date:
        refuse(f"The books are already closed up to {long_date(last.date)}.")
    periods = FiscalPeriod.objects.filter(organization=org)
    if not periods.filter(end=end).exists():
        refuse("Choose the last day of a fiscal period.")
    if account.type != Account.Type.EQUITY or not account.is_postable or not account.is_active:
        refuse("The profit has to go to an active equity account that takes entries.")
    if drafts := drafts_until(org, end):
        refuse(f"Post or delete the drafts dated up to {long_date(end)} first ({drafts}).")
    held = result_balances(org, end)
    if not held:
        refuse("There is no income or expense to close up to this date.")
    total = sum((value for _, value in held), ZERO)
    if -total != profit:
        refuse("The figures changed in the meantime. Reopen this window to see them.")
    voucher = Voucher(
        organization=org, type=kind, date=end, created_by=user, is_closing=True,
        note=f"Year-end closing {long_date(end)}",
    )
    give_number(voucher, user)
    voucher.save()
    entries = [(a, -value) for a, value in held]
    if total:
        entries.append((account, total))
    VoucherLine.objects.bulk_create(
        VoucherLine(voucher=voucher, position=i, account=a,
                    debit=max(value, ZERO), credit=max(-value, ZERO))
        for i, (a, value) in enumerate(entries, 1)
    )
    closed = list(periods.filter(end__lte=end, is_closed=False).order_by("start"))
    for period in closed:
        period.is_closed = True
        period.save(update_fields=["is_closed"])
    return voucher, closed


def undo_closing(org, wanted, user):
    """`wanted` is the closing the user saw, so nobody undoes a different one by accident."""
    last = last_closing(org)
    if last is None or last.pk != wanted:
        refuse("This closing is no longer the latest one. Reopen this window.")
    # Dated the same day, so no report ever sees the closing without its reversal.
    return last, write_reversal(last, last.date, user)
