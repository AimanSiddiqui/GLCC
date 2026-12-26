import pytest
from django.core.cache import cache
from rest_framework.test import APIClient

from access.models import Membership, User
from access.services import create_organization

PASSWORD = "correct-horse-battery"


@pytest.fixture(autouse=True)
def clear_throttle():
    cache.clear()


@pytest.fixture
def org(db):
    return create_organization("Acme", "USD", "admin@acme.test", "Ada Admin", PASSWORD)


@pytest.fixture
def other_org(db):
    return create_organization("Rival", "EUR", "admin@rival.test", "Riva Admin", PASSWORD)


@pytest.fixture
def add_member():
    def make(org, email, role):
        role = org.roles.get(name=role) if isinstance(role, str) else role
        user = User.objects.create_user(email, email.split("@")[0], PASSWORD)
        return Membership.objects.create(user=user, organization=org, role=role)

    return make


@pytest.fixture
def as_user():
    def make(user):
        client = APIClient()
        client.force_login(user)
        return client

    return make


@pytest.fixture
def admin(org, as_user):
    return as_user(User.objects.get(email="admin@acme.test"))
