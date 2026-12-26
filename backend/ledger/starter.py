"""A common starting point. Every organization can change or delete any of it."""

from calendar import month_name, monthrange
from datetime import date

from django.utils import timezone

from .models import Account, FiscalPeriod, VoucherType

T = Account.Type

# code, name, type, parent code, takes entries
CHART = [
    ("1000", "Assets", T.ASSET, None, False),
    ("1100", "Current assets", T.ASSET, "1000", False),
    ("1110", "Cash in hand", T.ASSET, "1100", True),
    ("1120", "Bank account", T.ASSET, "1100", True),
    ("1130", "Accounts receivable", T.ASSET, "1100", True),
    ("1140", "Inventory", T.ASSET, "1100", True),
    ("1200", "Fixed assets", T.ASSET, "1000", False),
    ("1210", "Office equipment", T.ASSET, "1200", True),
    ("1220", "Accumulated depreciation", T.ASSET, "1200", True),
    ("2000", "Liabilities", T.LIABILITY, None, False),
    ("2110", "Accounts payable", T.LIABILITY, "2000", True),
    ("2120", "Tax payable", T.LIABILITY, "2000", True),
    ("2210", "Loans", T.LIABILITY, "2000", True),
    ("3000", "Equity", T.EQUITY, None, False),
    ("3110", "Owner capital", T.EQUITY, "3000", True),
    ("3120", "Retained earnings", T.EQUITY, "3000", True),
    ("4000", "Income", T.INCOME, None, False),
    ("4110", "Sales", T.INCOME, "4000", True),
    ("4120", "Other income", T.INCOME, "4000", True),
    ("5000", "Expenses", T.EXPENSE, None, False),
    ("5110", "Cost of goods sold", T.EXPENSE, "5000", True),
    ("5120", "Rent", T.EXPENSE, "5000", True),
    ("5130", "Salaries", T.EXPENSE, "5000", True),
    ("5140", "Electricity", T.EXPENSE, "5000", True),
    ("5150", "Office supplies", T.EXPENSE, "5000", True),
    ("5160", "Depreciation", T.EXPENSE, "5000", True),
]
VOUCHER_TYPES = [("JV", "Journal"), ("OV", "Opening"), ("PV", "Payment"), ("RV", "Receipt")]


def add_chart(org):
    made = {}
    for code, name, type_, parent, postable in CHART:
        made[code] = Account.objects.create(
            organization=org, code=code, name=name, type=type_,
            parent=made.get(parent), is_postable=postable,
        )
    return list(made.values())


def add_voucher_types(org):
    return [
        VoucherType.objects.create(organization=org, code=code, name=name)
        for code, name in VOUCHER_TYPES
    ]


def add_periods(org, year=None):
    year = year or timezone.localdate().year
    return [
        FiscalPeriod.objects.create(
            organization=org, name=f"{month_name[m]} {year}",
            start=date(year, m, 1), end=date(year, m, monthrange(year, m)[1]),
        )
        for m in range(1, 13)
    ]
