from rest_framework import serializers

from common.serializers import OrgField

from .models import Account, FiscalPeriod, Voucher, VoucherLine, VoucherType


class VoucherTypeSerializer(serializers.ModelSerializer):
    class Meta:
        model = VoucherType
        fields = ["id", "code", "name"]


class AccountSerializer(serializers.ModelSerializer):
    parent = OrgField(queryset=Account.objects.all(), allow_null=True, required=False)
    parent_name = serializers.CharField(source="parent.name", read_only=True, default=None)

    class Meta:
        model = Account
        fields = [
            "id", "code", "name", "type", "parent", "parent_name", "is_postable", "is_active",
        ]


class PeriodSerializer(serializers.ModelSerializer):
    class Meta:
        model = FiscalPeriod
        fields = ["id", "name", "start", "end", "is_closed"]
        read_only_fields = ["is_closed"]


class LineSerializer(serializers.ModelSerializer):
    account = OrgField(queryset=Account.objects.all(), allow_null=True)
    account_name = serializers.CharField(source="account.name", read_only=True, default=None)
    account_code = serializers.CharField(source="account.code", read_only=True, default=None)

    class Meta:
        model = VoucherLine
        fields = ["account", "account_code", "account_name", "description", "debit", "credit"]
        extra_kwargs = {"debit": {"min_value": 0}, "credit": {"min_value": 0}}

    def validate(self, data):
        if data.get("debit") and data.get("credit"):
            raise serializers.ValidationError("A line is either a debit or a credit.")
        return data


class VoucherSerializer(serializers.ModelSerializer):
    type = OrgField(queryset=VoucherType.objects.all())
    type_name = serializers.CharField(source="type.name", read_only=True)
    lines = LineSerializer(many=True, max_length=500)
    version = serializers.IntegerField(required=False)
    status = serializers.SerializerMethodField()
    amount = serializers.SerializerMethodField()
    reverses_number = serializers.CharField(source="reverses.number", read_only=True, default=None)
    reversed_by = serializers.SerializerMethodField()
    reversed_by_number = serializers.SerializerMethodField()
    created_by = serializers.CharField(source="created_by.name", read_only=True)
    posted_by = serializers.CharField(source="posted_by.name", read_only=True, default=None)

    class Meta:
        model = Voucher
        fields = [
            "id", "type", "type_name", "number", "date", "reference", "note", "status",
            "version", "amount", "lines", "reverses", "reverses_number", "reversed_by",
            "reversed_by_number", "is_closing", "created_by", "posted_by", "posted_at",
        ]
        read_only_fields = ["number", "reverses", "posted_at"]

    def get_status(self, v) -> str:
        return "reversed" if hasattr(v, "reversed_by") else v.status

    def get_amount(self, v) -> str:
        return f"{sum(line.debit for line in v.lines.all()):.2f}"

    def get_reversed_by(self, v) -> int | None:
        return v.reversed_by.pk if hasattr(v, "reversed_by") else None

    def get_reversed_by_number(self, v) -> str | None:
        return v.reversed_by.number if hasattr(v, "reversed_by") else None
