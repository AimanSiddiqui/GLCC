import os
from getpass import getpass

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.core.validators import validate_email

from access.models import User
from access.services import create_organization


class Command(BaseCommand):
    help = "Create an organization with the default roles and its first Admin."

    def add_arguments(self, parser):
        parser.add_argument("name")
        parser.add_argument("--currency", required=True, help="Three-letter code, such as USD")
        parser.add_argument("--admin-email", required=True)
        parser.add_argument("--admin-name", required=True)

    def handle(self, *args, **o):
        email = o["admin_email"].strip().lower()
        if len(o["currency"]) != 3 or not o["currency"].isalpha():
            raise CommandError("The currency must be a three-letter code.")
        if User.objects.filter(email=email).exists():
            raise CommandError("This email already has an account.")
        password = os.environ.get("LEDGER_ADMIN_PASSWORD") or getpass("Admin password: ")
        try:
            validate_email(email)
            validate_password(password, User(email=email, name=o["admin_name"]))
        except ValidationError as e:
            raise CommandError(" ".join(e.messages))
        org = create_organization(o["name"], o["currency"], email, o["admin_name"], password)
        self.stdout.write(self.style.SUCCESS(f"Created {org.name}. Sign in as {email}."))
