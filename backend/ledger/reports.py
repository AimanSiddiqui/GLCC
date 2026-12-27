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


def balances(lines):
    """Debit minus credit per account id."""
    rows = lines.order_by().values("account").annotate(debit=Sum("debit"), credit=Sum("credit"))
    return {row["account"]: row["debit"] - row["credit"] for row in rows}


def trial_balance(org, as_of):
    sums = balances(posted_lines(org).filter(voucher__date__lte=as_of))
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


def section(children, type_, sums):
    """The accounts of one type in their groups, each group with its total.

    Income, liabilities and equity normally hold credits, so there a credit counts up.
    """
    sign = 1 if type_ in (Account.Type.ASSET, Account.Type.EXPENSE) else -1

    def walk(accounts, depth):
        rows, total = [], ZERO
        for a in accounts:
            if a.is_postable:
                inner, amount = [], sign * sums.get(a.pk, ZERO)
                if not amount:
                    continue
            else:
                inner, amount = walk(children.get(a.pk, []), depth + 1)
                if not inner:
                    continue
            rows.append({"id": a.pk, "code": a.code, "name": a.name, "depth": depth,
                         "is_group": not a.is_postable, "amount": amount})
            rows += inner
            total += amount
        return rows, total

    roots = [a for a in children.get(None, []) if a.type == type_]
    # A single top group, such as "Assets", would only repeat the title of the section.
    if len(roots) == 1 and not roots[0].is_postable:
        roots = children.get(roots[0].pk, [])
    rows, total = walk(roots, 1)
    return {"type": type_, "rows": rows, "total": total}


def income_statement(org, start, end):
    """Without year-end closings, which would empty the very accounts this is about."""
    sums = balances(posted_lines(org).filter(
        voucher__date__range=(start, end), voucher__is_closing=False,
        account__type__in=(Account.Type.INCOME, Account.Type.EXPENSE),
    ))
    children = children_by_parent(org)
    income, expense = (
        section(children, t, sums) for t in (Account.Type.INCOME, Account.Type.EXPENSE)
    )
    return {"start": start, "end": end, "sections": [income, expense],
            "profit": income["total"] - expense["total"]}


def balance_sheet(org, as_of):
    sums = balances(posted_lines(org).filter(voucher__date__lte=as_of))
    children = children_by_parent(org)
    T = Account.Type
    assets, liabilities, equity, income, expense = (
        section(children, t, sums) for t in (T.ASSET, T.LIABILITY, T.EQUITY, T.INCOME, T.EXPENSE)
    )
    # Profit belongs to the owners from the day it is made, not only once the year is closed.
    if unclosed := income["total"] - expense["total"]:
        equity["rows"].append({"id": None, "code": "", "name": "Profit not closed yet",
                               "depth": 1, "is_group": False, "amount": unclosed})
        equity["total"] += unclosed
    return {"as_of": as_of, "sections": [assets, liabilities, equity],
            "assets": assets["total"], "funding": liabilities["total"] + equity["total"]}


def children_by_parent(org):
    children = {}
    for account in Account.objects.filter(organization=org).order_by("code"):
        children.setdefault(account.parent_id, []).append(account)
    return children


def chart_of_accounts(org):
    """Every account after its group, with its depth. Siblings sort by code."""
    children = children_by_parent(org)

    def walk(parent, depth):
        for account in children.get(parent, []):
            yield account, depth
            yield from walk(account.pk, depth + 1)

    return list(walk(None, 0))
