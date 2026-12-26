from django.db import models
from django.db.models.functions import Lower


class Account(models.Model):
    """One line of the chart of accounts: a group, or an account that takes entries."""

    class Type(models.TextChoices):
        ASSET = "asset", "Asset"
        LIABILITY = "liability", "Liability"
        EQUITY = "equity", "Equity"
        INCOME = "income", "Income"
        EXPENSE = "expense", "Expense"

    organization = models.ForeignKey(
        "access.Organization", models.CASCADE, related_name="accounts"
    )
    code = models.CharField(max_length=20)
    name = models.CharField(max_length=120)
    type = models.CharField(max_length=10, choices=Type)
    parent = models.ForeignKey(
        "self", models.PROTECT, null=True, blank=True, related_name="children"
    )
    is_postable = models.BooleanField(default=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["code"]
        constraints = [
            models.UniqueConstraint("organization", Lower("code"), name="account_code_per_org")
        ]

    def __str__(self):
        return f"{self.code} {self.name}"


class VoucherType(models.Model):
    """A kind of voucher. The code starts its voucher numbers, as in PV-0001."""

    organization = models.ForeignKey(
        "access.Organization", models.CASCADE, related_name="voucher_types"
    )
    code = models.CharField(max_length=10)
    name = models.CharField(max_length=60)

    class Meta:
        verbose_name = "voucher type"
        ordering = ["code"]
        constraints = [
            models.UniqueConstraint(
                "organization", Lower("code"), name="voucher_type_code_per_org"
            )
        ]

    def __str__(self):
        return f"{self.code} {self.name}"
