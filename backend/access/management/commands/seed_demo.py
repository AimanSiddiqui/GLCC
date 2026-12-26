from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from access.models import Department, Membership, User
from access.services import create_organization
from ledger.starter import add_chart, add_voucher_types

PASSWORD = "ledger-demo-2026"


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
        add_chart(org)
        add_voucher_types(org)
        self.stdout.write(self.style.SUCCESS(f"Sign in as admin@example.com / {PASSWORD}"))
