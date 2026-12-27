"""Demo books: a small trading company, from last January until today.

The amounts come from a fixed seed, so the same day always gives the same books.
"""

from calendar import monthrange
from datetime import date, timedelta
from decimal import Decimal
from random import Random

from .closing import close_year
from .models import FiscalPeriod, Voucher, VoucherLine, VoucherType
from .reports import ZERO, balances, posted_lines
from .services import post_voucher, reverse_voucher
from .starter import add_chart, add_periods, add_voucher_types

# Share of an average month. Business picks up before the summer and the year's end.
SEASON = (0.82, 0.86, 0.97, 1.02, 1.10, 1.08, 0.93, 0.88, 1.01, 1.06, 1.21, 1.32)
CUSTOMERS = ("Harbour Cafe", "Northside School", "Mason & Co", "City Clinic", "Bright Studio")
SUPPLIERS = ("Orion Wholesale", "Delta Paper", "Summit Imports")


def month_entries(rnd, year, month, step, last):
    """One month as (day, type, note, lines). `last` holds what the month before left unpaid."""
    end = monthrange(year, month)[1]

    def about(amount):
        return Decimal(round(amount * rnd.uniform(0.93, 1.07) * 100)) / 100

    level = 42000 * (1 + 0.012 * step) * SEASON[month - 1]
    cash, credit = [about(level * 0.21) for _ in range(2)], [about(level * 0.29) for _ in range(2)]
    stock = about(level * 0.47)
    rows = [
        (1, "PV", "Office rent", [("5120", 4500, 0), ("1120", 0, 4500)]),
        (4, "JV", f"Stock from {rnd.choice(SUPPLIERS)}", [("1140", stock, 0), ("2110", 0, stock)]),
        (7, "RV", "Shop sales, first half", [("1120", cash[0], 0), ("4110", 0, cash[0])]),
        (9, "JV", f"Invoice to {rnd.choice(CUSTOMERS)}", [("1130", credit[0], 0), ("4110", 0, credit[0])]),
        (19, "JV", f"Invoice to {rnd.choice(CUSTOMERS)}", [("1130", credit[1], 0), ("4110", 0, credit[1])]),
        (21, "RV", "Shop sales, second half", [("1110", 900, 0), ("1120", cash[1] - 900, 0), ("4110", 0, cash[1])]),
    ]
    if last:
        rows += [
            (12, "RV", "Customer payments", [("1120", last["owed"], 0), ("1130", 0, last["owed"])]),
            (15, "PV", "Supplier payments", [("2110", last["owing"], 0), ("1120", 0, last["owing"])]),
        ]
    power, paper = about(640 if month in (1, 2, 6, 7, 8, 12) else 430), about(260)
    wages = 9200 + 400 * (step // 6)
    # Booked twice a month, so the month that is under way shows its costs too.
    sold = [about(float(cash[i] + credit[i]) * 0.45) for i in range(2)]
    rows += [
        (16, "PV", "Electricity bill", [("5140", power, 0), ("1120", 0, power)]),
        (18, "PV", "Office supplies", [("5150", paper, 0), ("1110", 0, paper)]),
        (25, "PV", "Salaries", [("5130", wages, 0), ("1120", 0, wages)]),
        (10, "JV", "Cost of goods sold", [("5110", sold[0], 0), ("1140", 0, sold[0])]),
        (22, "JV", "Cost of goods sold", [("5110", sold[1], 0), ("1140", 0, sold[1])]),
    ]
    if month % 3 == 0:
        interest = about(180)
        rows += [
            (end, "JV", "Depreciation for the quarter", [("5160", 1050, 0), ("1220", 0, 1050)]),
            (28, "RV", "Interest received", [("1120", interest, 0), ("4120", 0, interest)]),
        ]
    return sorted(rows, key=lambda r: r[0]), {"owed": sum(credit), "owing": stock}


def fill_books(org, user, today):
    """Needs an organization without vouchers. Keeps the accounts and periods it already has."""
    if not org.accounts.exists():
        add_chart(org)
    if not org.voucher_types.exists():
        add_voucher_types(org)
    for year in (today.year - 1, today.year):
        if not FiscalPeriod.objects.filter(
            organization=org, start__lte=date(year, 12, 31), end__gte=date(year, 1, 1)
        ).exists():
            add_periods(org, year)
    accounts = {a.code: a for a in org.accounts.all()}

    def draft(day, kind, note, lines):
        voucher = Voucher.objects.create(
            organization=org, type=VoucherType.objects.get(organization=org, code=kind),
            date=day, note=note, created_by=user,
        )
        VoucherLine.objects.bulk_create(
            VoucherLine(voucher=voucher, position=i, account=accounts[code], debit=d, credit=c)
            for i, (code, d, c) in enumerate(lines, 1)
        )
        return voucher

    def post(*entry):
        voucher = draft(*entry)
        post_voucher(voucher, user)
        return voucher

    rnd = Random(2020)
    post(date(today.year - 1, 1, 1), "OV", "Opening balances", [
        ("1110", 3000, 0), ("1120", 48000, 0), ("1140", 22000, 0), ("1210", 21000, 0),
        ("2210", 0, 20000), ("3110", 0, 74000),
    ])
    last = None
    for step in range(12 + today.month):
        year, month = today.year - 1 + step // 12, step % 12 + 1
        if step == 12:
            end = date(year - 1, 12, 31)
            held = balances(posted_lines(org).filter(account__type__in=("income", "expense")))
            close_year(
                org, end, accounts["3120"], VoucherType.objects.get(organization=org, code="JV"),
                -sum(held.values(), ZERO), user,
            )
        rows, last = month_entries(rnd, year, month, step, last)
        for day, *entry in rows:
            if date(year, month, day) <= today:
                post(date(year, month, day), *entry)
    # A mistake that was put right, and two vouchers that wait for someone.
    recent = max(today - timedelta(days=3), date(today.year, 1, 1))
    wrong = post(recent, "PV", "Office supplies, entered twice", [("5150", 185, 0), ("1110", 0, 185)])
    reverse_voucher(wrong, today, user)
    draft(today, "PV", "New desk, invoice to be checked", [("1210", 640, 0), ("1120", 0, 640)])
    draft(today, "JV", "Year-end stock count", [("5110", 310, 0)])
