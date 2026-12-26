"""The figures behind every report. The screens and the PDFs both come from here.

Only posted vouchers count. A reversed voucher and its reversal both stay in the books,
so they show up as two entries that cancel out. Balances are debit minus credit.
"""

from decimal import Decimal

from django.db.models import Sum

from .models import Account, Voucher, VoucherLine

ZERO = Decimal("0.00")


def posted_lines(org):
    return VoucherLine.objects.filter(
        voucher__organization=org, voucher__status=Voucher.Status.POSTED
    )


def totals(lines):
    found = lines.aggregate(debit=Sum("debit"), credit=Sum("credit"))
    return found["debit"] or ZERO, found["credit"] or ZERO


def trial_balance(org, as_of):
    sums = {
        row["account"]: row["debit"] - row["credit"]
        for row in posted_lines(org).filter(voucher__date__lte=as_of)
        .order_by().values("account").annotate(debit=Sum("debit"), credit=Sum("credit"))
    }
    rows = []
    for account in Account.objects.filter(organization=org, pk__in=sums).order_by("code"):
        balance = sums[account.pk]
        if balance:
            rows.append({
                "account": account.pk, "code": account.code, "name": account.name,
                "type": account.type, "debit": max(balance, ZERO), "credit": max(-balance, ZERO),
            })
    return {
        "as_of": as_of, "rows": rows,
        "debit": sum((r["debit"] for r in rows), ZERO),
        "credit": sum((r["credit"] for r in rows), ZERO),
    }


def general_ledger(account, start, end, offset=0, limit=None):
    """One account's entries with a running balance. `offset` and `limit` pick a page."""
    lines = posted_lines(account.organization).filter(account=account)
    before = totals(lines.filter(voucher__date__lt=start))
    entries = lines.filter(voucher__date__range=(start, end)).order_by(
        "voucher__date", "voucher_id", "position"
    )
    debit, credit = totals(entries)
    opening = before[0] - before[1]
    balance = opening
    if offset:
        skipped = totals(entries[:offset])
        balance += skipped[0] - skipped[1]
    rows = []
    shown = entries.select_related("voucher")[offset:limit and offset + limit]
    for line in shown:
        balance += line.debit - line.credit
        rows.append({
            "id": line.pk, "voucher": line.voucher_id, "date": line.voucher.date,
            "number": line.voucher.number,
            "description": line.description or line.voucher.note,
            "debit": line.debit, "credit": line.credit, "balance": balance,
        })
    return {
        "account": account.pk, "code": account.code, "name": account.name,
        "start": start, "end": end, "opening": opening, "count": entries.count(),
        "rows": rows, "debit": debit, "credit": credit, "closing": opening + debit - credit,
    }


def chart_of_accounts(org):
    """Every account after its group, with its depth. Siblings sort by code."""
    children = {}
    for account in Account.objects.filter(organization=org).order_by("code"):
        children.setdefault(account.parent_id, []).append(account)

    def walk(parent, depth):
        for account in children.get(parent, []):
            yield account, depth
            yield from walk(account.pk, depth + 1)

    return list(walk(None, 0))
