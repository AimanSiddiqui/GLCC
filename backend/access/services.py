from django.db import transaction

from .catalogue import ADMIN, DEFAULT_ROLES
from .models import Membership, Organization, Role, User


@transaction.atomic
def create_organization(name, currency, admin_email, admin_name, admin_password):
    org = Organization.objects.create(name=name, base_currency=currency.upper())
    for role_name, permissions in DEFAULT_ROLES.items():
        role = Role.objects.create(
            organization=org, name=role_name, is_system=role_name == ADMIN
        )
        role.set_permissions(permissions)
    user = User.objects.create_user(admin_email, admin_name, admin_password)
    Membership.objects.create(
        user=user, organization=org, role=org.roles.get(is_system=True)
    )
    return org


def current_membership(user):
    """The organization the user is working in. Add switching here when it is needed."""
    return (
        Membership.objects.filter(user=user, is_active=True)
        .select_related("user", "organization", "role")
        .prefetch_related("role__permissions")
        .order_by("id")
        .first()
    )
