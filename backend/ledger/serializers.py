from rest_framework import serializers

from access.serializers import OrgField, OrgSerializer

from .models import Account, FiscalPeriod, Voucher, VoucherLine, VoucherType


class VoucherTypeSerializer(OrgSerializer):
    class Meta:
        model = VoucherType
        fields = ["id", "code", "name"]

    def validate_code(self, value):
        kind = self.instance
        if kind and value != kind.code and kind.vouchers.exclude(number=None).exists():
            raise serializers.ValidationError("Posted vouchers already use this code.")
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
            if account.lines.exists():
                if not postable:
                    errors["is_postable"] = "This account has entries, so it can't be a group."
                if type_ != account.type:
                    errors["type"] = "This account has entries, so its type can't change."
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


class PeriodSerializer(OrgSerializer):
    class Meta:
        model = FiscalPeriod
        fields = ["id", "name", "start", "end", "is_closed"]
        read_only_fields = ["is_closed"]

    def validate(self, data):
        period = self.instance
        start = data.get("start", getattr(period, "start", None))
        end = data.get("end", getattr(period, "end", None))
        if end < start:
            raise serializers.ValidationError({"end": "The end can't be before the start."})
        if period and (start, end) != (period.start, period.end):
            if period.is_closed:
                raise serializers.ValidationError({"start": "Reopen the period first."})
            if period.posted_vouchers().exists():
                raise serializers.ValidationError(
                    {"start": "Vouchers are posted in this period, so its dates can't change."}
                )
        others = FiscalPeriod.objects.filter(
            organization=self.org, start__lte=end, end__gte=start
        ).exclude(pk=getattr(period, "pk", None))
        if clash := others.first():
            raise serializers.ValidationError({"start": f"These dates overlap {clash.name}."})
        return data

    def create(self, data):
        return FiscalPeriod.objects.create(organization=self.org, **data)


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


class VoucherSerializer(OrgSerializer):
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

    def get_status(self, v):
        return "reversed" if hasattr(v, "reversed_by") else v.status

    def get_amount(self, v):
        return f"{sum(line.debit for line in v.lines.all()):.2f}"

    def get_reversed_by(self, v):
        return v.reversed_by.pk if hasattr(v, "reversed_by") else None

    def get_reversed_by_number(self, v):
        return v.reversed_by.number if hasattr(v, "reversed_by") else None

    def write_lines(self, voucher, lines):
        voucher.lines.all().delete()
        VoucherLine.objects.bulk_create(
            VoucherLine(voucher=voucher, position=i, **line) for i, line in enumerate(lines, 1)
        )
        voucher._prefetched_objects_cache = {}

    def create(self, data):
        lines = data.pop("lines")
        data.pop("version", None)
        user = self.context["request"].user
        voucher = Voucher.objects.create(organization=self.org, created_by=user, **data)
        self.write_lines(voucher, lines)
        return voucher

    def update(self, voucher, data):
        lines = data.pop("lines", None)
        data["version"] = voucher.version + 1
        voucher = super().update(voucher, data)
        if lines is not None:
            self.write_lines(voucher, lines)
        return voucher
