from datetime import date

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from access.models import Department, Membership, User
from access.services import create_organization
from ledger.models import Voucher, VoucherLine
from ledger.services import post_voucher
from ledger.starter import add_chart, add_periods, add_voucher_types

PASSWORD = "ledger-demo-2026"

# type, day of January, note, lines of account, debit and credit
VOUCHERS = [
    ("OV", 1, "Opening balances", [("1110", 50000, 0), ("1120", 500000, 0), ("3110", 0, 550000)]),
    ("PV", 3, "Office rent", [("5120", 45000, 0), ("1120", 0, 45000)]),
    ("RV", 7, "Cash sales banked", [("1120", 120000, 0), ("4110", 0, 120000)]),
    ("PV", 10, "Office printer", [("1210", 38000, 0), ("1120", 0, 38000)]),
    ("PV", 15, "Electricity bill", [("5140", 8500, 0), ("1110", 0, 8500)]),
    ("JV", 20, "Credit sale to customer", [("1130", 64000, 0), ("4110", 0, 64000)]),
    ("RV", 22, "Customer part payment", [("1120", 40000, 0), ("1130", 0, 40000)]),
    ("PV", 26, "Salaries and stationery",
     [("5130", 90000, 0), ("5150", 2400, 0), ("1120", 0, 90000)]),
]


class Command(BaseCommand):
    help = "Create a demo organization with one user per role. Development only."

    @transaction.atomic
    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("Demo users have a public password, so this needs debug mode.")
        if User.objects.filter(email="admin@example.com").exists():
            raise CommandError("The demo data is already there.")
        org = create_organization(
            "Demo Trading Co", "USD", "admin@example.com", "Demo Admin", PASSWORD
        )
        finance = Department.objects.create(organization=org, code="FIN", name="Finance")
        Department.objects.create(organization=org, code="OPS", name="Operations")
        for email, name, role in (
            ("accountant@example.com", "Demo Accountant", "Accountant"),
            ("entry@example.com", "Demo Data Entry", "Data Entry"),
            ("viewer@example.com", "Demo Viewer", "Viewer"),
        ):
            Membership.objects.create(
                user=User.objects.create_user(email, name, PASSWORD),
                organization=org, role=org.roles.get(name=role), department=finance,
            )
        accounts = {a.code: a for a in add_chart(org)}
        kinds = {t.code: t for t in add_voucher_types(org)}
        add_periods(org)
        admin = User.objects.get(email="admin@example.com")
        for kind, day, note, lines in VOUCHERS:
            voucher = Voucher.objects.create(
                organization=org, type=kinds[kind], note=note, created_by=admin,
                date=date(date.today().year, 1, day),
            )
            VoucherLine.objects.bulk_create(
                VoucherLine(voucher=voucher, position=i, account=accounts[code], debit=d, credit=c)
                for i, (code, d, c) in enumerate(lines, 1)
            )
            # The last one stays an unfinished draft, to try the entry screen with.
            if day != 26:
                post_voucher(voucher, admin)
        self.stdout.write(self.style.SUCCESS(f"Sign in as admin@example.com / {PASSWORD}"))
