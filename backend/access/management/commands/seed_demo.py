from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from access.models import Department, Membership, User
from access.services import create_organization
from ledger.demo import fill_books

EMAIL, PASSWORD = "admin@example.com", "ledger-demo-2026"


class Command(BaseCommand):
    help = "Create a demo organization with one user per role and two years of vouchers."

    def add_arguments(self, parser):
        parser.add_argument("--password", help="For all demo users. Required on a real server.")

    @transaction.atomic
    def handle(self, *args, **options):
        password = options["password"] or (PASSWORD if settings.DEBUG else None)
        if not password:
            raise CommandError("Choose a --password: the usual one is public.")
        admin = User.objects.filter(email=EMAIL).first()
        if admin:
            org = admin.memberships.get().organization
            if org.vouchers.exists():
                raise CommandError("The demo data is already there.")
            told = "Your demo organization had no vouchers, so it got them now. Passwords are unchanged."
        else:
            org = self.create(password)
            admin = User.objects.get(email=EMAIL)
            told = f"Sign in as {EMAIL} / {password}"
        try:
            fill_books(org, admin, timezone.localdate())
        except (KeyError, ValidationError) as e:
            raise CommandError(f"The accounts or periods were changed too much for demo data: {e}")
        self.stdout.write(self.style.SUCCESS(told))

    def create(self, password):
        org = create_organization("Demo Trading Co", "USD", EMAIL, "Demo Admin", password)
        finance = Department.objects.create(organization=org, code="FIN", name="Finance")
        Department.objects.create(organization=org, code="OPS", name="Operations")
        for email, name, role in (
            ("accountant@example.com", "Demo Accountant", "Accountant"),
            ("entry@example.com", "Demo Data Entry", "Data Entry"),
            ("viewer@example.com", "Demo Viewer", "Viewer"),
        ):
            Membership.objects.create(
                user=User.objects.create_user(email, name, password),
                organization=org, role=org.roles.get(name=role), department=finance,
            )
        return org
