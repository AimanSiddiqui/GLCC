"""The rules of who may do what. Views, commands and imports all go through here.

`actor` is the membership of the person who makes the change. Callers hold the
organization lock, so a check such as "last admin" can't be overtaken.
"""

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import transaction

from common.errors import NotAllowed, RuleError
from common.rules import check_unique, store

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


def check_within_own(actor, permissions):
    """Nobody can hand out, or take over, more access than they have."""
    if not permissions <= actor.role.permission_set():
        raise NotAllowed("This role has access that you don't have yourself.")


def check_password(password, user):
    try:
        validate_password(password, user)
    except ValidationError as e:
        raise RuleError(password=e.messages)


def set_password(user, password):
    check_password(password, user)
    user.set_password(password)
    user.save(update_fields=["password"])


def save_department(department, data):
    if "code" in data:
        check_unique(
            department, "code", data["code"], "Another department already uses this code."
        )
    return store(department, data)


def delete_department(department):
    if department.memberships.exists():
        raise RuleError("Move its users to another department first.")
    department.delete()


def check_role_name(role, name):
    check_unique(role, "name", name, "Another role already uses this name.")


def check_role(actor, role):
    if role.is_system:
        raise RuleError("The built-in Admin role can't be changed.")
    check_within_own(actor, role.permission_set())


def create_role(actor, name, permissions):
    role = Role(organization=actor.organization, name=name)
    check_role_name(role, name)
    check_within_own(actor, permissions)
    role.save()
    role.set_permissions(permissions)
    return role


def change_role(actor, role, name=None, permissions=None):
    check_role(actor, role)
    if name is not None:
        check_role_name(role, name)
        store(role, {"name": name})
    if permissions is not None:
        check_within_own(actor, permissions)
        role.set_permissions(permissions)
    return role


def delete_role(actor, role):
    check_role(actor, role)
    if role.memberships.exists():
        raise RuleError("Give its users another role first.")
    role.delete()


def add_member(actor, email, name, password, role, **details):
    email = email.strip().lower()
    # Someone removed earlier keeps their user record for history, so reuse it.
    user = User.objects.filter(email=email).first() or User(email=email)
    if user.pk and user.memberships.exists():
        raise RuleError(email="This email already has an account.")
    user.name, user.is_active = name, True
    check_password(password, user)
    check_within_own(actor, role.permission_set())
    user.set_password(password)
    user.save()
    return Membership.objects.create(
        user=user, organization=actor.organization, role=role, **details
    )


def check_member(actor, member, role, is_active):
    """What has to hold before `member` gets this role, or loses access."""
    check_within_own(actor, member.role.permission_set())
    if is_active and role == member.role:
        return
    if member.user_id == actor.user_id:
        raise RuleError("You can't remove yourself or change your own role.")
    if member.role.is_system and member.is_active:
        others = Membership.objects.filter(
            organization=member.organization, role=member.role, is_active=True
        ).exclude(pk=member.pk)
        if not others.exists():
            raise RuleError("Every organization needs an active Admin.")


def change_member(actor, member, name=None, **changes):
    role = changes.get("role", member.role)
    check_member(actor, member, role, changes.get("is_active", True))
    check_within_own(actor, role.permission_set())
    if name is not None and name != member.user.name:
        store(member.user, {"name": name})
    return store(member, changes)


def remove_member(actor, member):
    check_member(actor, member, member.role, is_active=False)
    member.delete()


def reset_password(actor, member, password):
    check_within_own(actor, member.role.permission_set())
    if member.user_id == actor.user_id:
        raise RuleError("Use Change password for your own account.")
    if member.user.memberships.exclude(pk=member.pk).exists():
        raise NotAllowed("This person also belongs to another organization.")
    set_password(member.user, password)
