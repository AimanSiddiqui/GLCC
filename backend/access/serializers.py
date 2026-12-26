from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from .catalogue import ALL_PERMISSIONS, READ
from .models import Department, Membership, Role, User


def check_password_rules(password, user):
    try:
        validate_password(password, user)
    except DjangoValidationError as e:
        raise serializers.ValidationError({"password": e.messages})


def permission_map(pairs):
    out = {}
    for module, action in sorted(pairs):
        out.setdefault(module, []).append(action)
    return out


class OrgField(serializers.PrimaryKeyRelatedField):
    """A link that only accepts records of the user's own organization."""

    def get_queryset(self):
        org = self.context["request"].membership.organization
        return super().get_queryset().filter(organization=org)


class OrgSerializer(serializers.ModelSerializer):
    @property
    def org(self):
        return self.context["request"].membership.organization

    def check_unique(self, field, value, message):
        same = self.Meta.model.objects.filter(
            organization=self.org, **{f"{field}__iexact": value}
        )
        if self.instance:
            same = same.exclude(pk=self.instance.pk)
        if same.exists():
            raise serializers.ValidationError(message)
        return value


class DepartmentSerializer(OrgSerializer):
    member_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Department
        fields = ["id", "code", "name", "member_count"]

    def validate_code(self, value):
        return self.check_unique("code", value, "Another department already uses this code.")

    def create(self, data):
        return Department.objects.create(organization=self.org, **data)


class PermissionsField(serializers.Field):
    def to_representation(self, manager):
        return permission_map((p.module, p.action) for p in manager.all())

    def to_internal_value(self, data):
        if not isinstance(data, dict) or not all(isinstance(v, list) for v in data.values()):
            raise serializers.ValidationError("Send a list of actions for each module.")
        wanted = set()
        for module, actions in data.items():
            for action in actions:
                if not isinstance(action, str) or (module, action) not in ALL_PERMISSIONS:
                    raise serializers.ValidationError(f"Unknown permission: {module} {action}.")
                # Changing something you cannot see makes no sense, so read comes along.
                wanted |= {(module, action), (module, READ)}
        return wanted


class RoleSerializer(OrgSerializer):
    permissions = PermissionsField()
    member_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Role
        fields = ["id", "name", "is_system", "permissions", "member_count"]
        read_only_fields = ["is_system"]

    def validate_name(self, value):
        return self.check_unique("name", value, "Another role already uses this name.")

    def create(self, data):
        wanted = data.pop("permissions")
        role = Role.objects.create(organization=self.org, **data)
        role.set_permissions(wanted)
        return role

    def update(self, role, data):
        wanted = data.pop("permissions", None)
        role = super().update(role, data)
        if wanted is not None:
            role.set_permissions(wanted)
        return role


class MemberSerializer(serializers.ModelSerializer):
    email = serializers.EmailField(source="user.email", max_length=254)
    name = serializers.CharField(source="user.name", max_length=120)
    password = serializers.CharField(write_only=True, required=False, trim_whitespace=False)
    role = OrgField(queryset=Role.objects.all())
    role_name = serializers.CharField(source="role.name", read_only=True)
    department = OrgField(queryset=Department.objects.all(), allow_null=True, required=False)
    department_name = serializers.CharField(
        source="department.name", read_only=True, default=None
    )
    is_self = serializers.SerializerMethodField()

    class Meta:
        model = Membership
        fields = [
            "id", "email", "name", "password", "role", "role_name",
            "department", "department_name", "is_active", "is_self",
        ]

    def get_is_self(self, member):
        return member.user_id == self.context["request"].user.pk

    def validate_email(self, value):
        value = value.lower()
        if self.instance:
            if value != self.instance.user.email:
                raise serializers.ValidationError("The email can't be changed.")
        elif User.objects.filter(email=value, memberships__isnull=False).exists():
            raise serializers.ValidationError("This email already has an account.")
        return value

    def validate(self, data):
        if self.instance:
            if "password" in data:
                raise serializers.ValidationError(
                    {"password": "Use the reset password action instead."}
                )
        else:
            if not data.get("password"):
                raise serializers.ValidationError({"password": "Enter a password."})
            check_password_rules(data["password"], User(**data["user"]))
        return data

    def create(self, data):
        details, password = data.pop("user"), data.pop("password")
        # Someone removed earlier keeps their user record for history, so reuse it.
        user = User.objects.filter(email=details["email"]).first()
        if user:
            user.name, user.is_active = details["name"], True
            user.set_password(password)
            user.save()
        else:
            user = User.objects.create_user(password=password, **details)
        org = self.context["request"].membership.organization
        return Membership.objects.create(user=user, organization=org, **data)

    def update(self, member, data):
        details = data.pop("user", {})
        if details.get("name", member.user.name) != member.user.name:
            member.user.name = details["name"]
            member.user.save(update_fields=["name"])
        return super().update(member, data)
