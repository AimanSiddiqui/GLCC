from rest_framework import serializers

from access.serializers import OrgField, OrgSerializer

from .models import Account, VoucherType


class VoucherTypeSerializer(OrgSerializer):
    class Meta:
        model = VoucherType
        fields = ["id", "code", "name"]

    def validate_code(self, value):
        return self.check_unique("code", value, "Another voucher type already uses this code.")

    def create(self, data):
        return VoucherType.objects.create(organization=self.org, **data)


class AccountSerializer(OrgSerializer):
    parent = OrgField(queryset=Account.objects.all(), allow_null=True, required=False)
    parent_name = serializers.CharField(source="parent.name", read_only=True, default=None)

    class Meta:
        model = Account
        fields = [
            "id", "code", "name", "type", "parent", "parent_name", "is_postable", "is_active",
        ]

    def validate_code(self, value):
        return self.check_unique("code", value, "Another account already uses this code.")

    def validate(self, data):
        account = self.instance

        def value(field, default=None):
            return data.get(field, getattr(account, field, default))

        parent, type_ = value("parent"), value("type")
        postable, active = value("is_postable", True), value("is_active", True)
        errors = {}

        if parent:
            if parent.is_postable:
                errors["parent"] = "Choose a group. This account takes entries itself."
            elif account and self.is_inside(parent, account):
                errors["parent"] = "An account can't sit inside itself."
            elif parent.type != type_:
                errors["type"] = f"Accounts in this group must have the type {parent.type}."
            elif active and not parent.is_active:
                errors["is_active"] = "Its group is switched off. Switch the group on first."
        if account:
            children = account.children.all()
            if postable and children.exists():
                errors["is_postable"] = "This group has accounts in it, so it can't take entries."
            if type_ != account.type and children.exists():
                errors["type"] = "This group has accounts in it, so its type can't change."
            if not active and children.filter(is_active=True).exists():
                errors["is_active"] = "Switch off the accounts in this group first."
        if errors:
            raise serializers.ValidationError(errors)
        return data

    @staticmethod
    def is_inside(node, account):
        while node:
            if node.pk == account.pk:
                return True
            node = node.parent
        return False

    def create(self, data):
        return Account.objects.create(organization=self.org, **data)
