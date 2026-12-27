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
    next_number = models.PositiveIntegerField(default=1)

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


class FiscalPeriod(models.Model):
    """A span of dates. Vouchers can only be posted into an open one."""

    organization = models.ForeignKey(
        "access.Organization", models.CASCADE, related_name="periods"
    )
    name = models.CharField(max_length=60)
    start = models.DateField()
    end = models.DateField()
    is_closed = models.BooleanField(default=False)

    class Meta:
        verbose_name = "fiscal period"
        ordering = ["-start"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(end__gte=models.F("start")), name="period_ends_after_start"
            )
        ]

    def __str__(self):
        return self.name

    def posted_vouchers(self):
        return Voucher.objects.filter(
            organization=self.organization, date__range=(self.start, self.end)
        ).exclude(status=Voucher.Status.DRAFT)

    def draft_vouchers(self):
        return Voucher.objects.filter(
            organization=self.organization, date__range=(self.start, self.end),
            status=Voucher.Status.DRAFT,
        )


class Voucher(models.Model):
    """Drafts change freely. Once posted, a voucher can only be reversed."""

    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        POSTED = "posted", "Posted"

    organization = models.ForeignKey(
        "access.Organization", models.CASCADE, related_name="vouchers"
    )
    type = models.ForeignKey(VoucherType, models.PROTECT, related_name="vouchers")
    # Given on posting, so deleted drafts leave no gaps in the numbers.
    number = models.CharField(max_length=30, null=True, editable=False)
    date = models.DateField()
    reference = models.CharField(max_length=60, blank=True)
    note = models.CharField(max_length=255, blank=True)
    status = models.CharField(max_length=10, choices=Status, default=Status.DRAFT)
    # Goes up on every change, so nobody saves over, or posts, a version they never saw.
    version = models.PositiveIntegerField(default=1)
    reverses = models.OneToOneField(
        "self", models.PROTECT, null=True, related_name="reversed_by"
    )
    # Year-end closings and their reversals. The income statement leaves them out.
    is_closing = models.BooleanField(default=False, editable=False)
    created_by = models.ForeignKey("access.User", models.PROTECT, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    posted_by = models.ForeignKey("access.User", models.PROTECT, null=True, related_name="+")
    posted_at = models.DateTimeField(null=True)

    class Meta:
        ordering = ["-date", "-id"]
        indexes = [models.Index(fields=["organization", "-date", "-id"])]
        constraints = [
            models.UniqueConstraint(fields=["organization", "number"], name="voucher_number_once"),
            models.CheckConstraint(
                condition=models.Q(status="draft", number__isnull=True)
                | models.Q(status="posted", number__isnull=False),
                name="voucher_number_when_posted",
            ),
        ]

    def __str__(self):
        return self.number or f"Draft {self.pk}"

    def delete(self, *args, **kwargs):
        if self.status != self.Status.DRAFT:
            raise TypeError("Posted vouchers can't be deleted.")
        return super().delete(*args, **kwargs)


class VoucherLine(models.Model):
    voucher = models.ForeignKey(Voucher, models.CASCADE, related_name="lines")
    position = models.PositiveIntegerField()
    # Drafts may be unfinished. Posting requires an account and one amount on every line.
    account = models.ForeignKey(Account, models.PROTECT, null=True, related_name="lines")
    description = models.CharField(max_length=255, blank=True)
    debit = models.DecimalField(max_digits=15, decimal_places=2, default=0)
    credit = models.DecimalField(max_digits=15, decimal_places=2, default=0)

    class Meta:
        ordering = ["position"]
        constraints = [
            models.UniqueConstraint(fields=["voucher", "position"], name="line_position_once"),
            models.CheckConstraint(
                condition=models.Q(debit__gte=0, credit=0) | models.Q(debit=0, credit__gte=0),
                name="line_is_debit_or_credit",
            ),
        ]
