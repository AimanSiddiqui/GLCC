from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from common.serializers import OrgField

from .catalogue import ALL_PERMISSIONS, READ
from .models import Department, Membership, Role


def permission_map(pairs):
    out = {}
    for module, action in sorted(pairs):
        out.setdefault(module, []).append(action)
    return out


class DepartmentSerializer(serializers.ModelSerializer):
    member_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Department
        fields = ["id", "code", "name", "member_count"]


@extend_schema_field({
    "type": "object", "example": {"vouchers": ["read", "write"]},
    "additionalProperties": {"type": "array", "items": {"type": "string"}},
})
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


class RoleSerializer(serializers.ModelSerializer):
    permissions = PermissionsField()
    member_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = Role
        fields = ["id", "name", "is_system", "permissions", "member_count"]
        read_only_fields = ["is_system"]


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

    def get_is_self(self, member) -> bool:
        return member.user_id == self.context["request"].user.pk

    def validate_email(self, value):
        value = value.lower()
        if self.instance and value != self.instance.user.email:
            raise serializers.ValidationError("The email can't be changed.")
        return value

    def validate(self, data):
        if self.instance and "password" in data:
            raise serializers.ValidationError(
                {"password": "Use the reset password action instead."}
            )
        if not self.instance and not data.get("password"):
            raise serializers.ValidationError({"password": "Enter a password."})
        return data
