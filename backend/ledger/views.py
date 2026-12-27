from rest_framework import serializers
from rest_framework.decorators import action
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError
from rest_framework.response import Response

from access.catalogue import POST
from access.serializers import OrgField
from access.views import OrgViewSet
from audit.services import record

from .closing import close_year, overview, undo_closing
from .models import Account, FiscalPeriod, Voucher, VoucherType
from .report_views import exact
from .serializers import (
    AccountSerializer, PeriodSerializer, VoucherSerializer, VoucherTypeSerializer,
)
from .services import last_closing, long_date, post_voucher, reverse_voucher
from .starter import add_chart, add_periods, add_voucher_types


class Conflict(APIException):
    status_code = 409
    default_detail = "Someone else changed this voucher. Reopen it to see the latest version."


class StarterMixin:
    """POST starter/ fills an empty list with the usual records."""

    @action(detail=False, methods=["post"])
    def starter(self, request):
        return self.dispatch_write(self.fill, request)

    def fill(self, request):
        if self.get_queryset().exists():
            raise ValidationError({"detail": "This only works while the list is empty."})
        made = self.add_starter(request.membership.organization)
        for obj in made:
            record(request.membership, "created", obj, after=self.snapshot(obj))
        return Response({"created": len(made)}, status=201)


class AccountViewSet(StarterMixin, OrgViewSet):
    module = "accounts"
    queryset = Account.objects.select_related("parent").order_by("code")
    serializer_class = AccountSerializer
    search = ("code", "name")
    # The tree and the account picker need the whole chart, and it stays small.
    pagination_class = None
    add_starter = staticmethod(add_chart)

    def check_change(self, obj, data):
        if data is None:
            if obj.children.exists():
                raise ValidationError(
                    {"detail": "Move or delete the accounts in this group first."}
                )
            if obj.lines.exists():
                raise ValidationError(
                    {"detail": "This account has entries. Switch it off instead."}
                )


class VoucherTypeViewSet(StarterMixin, OrgViewSet):
    module = "voucher_types"
    queryset = VoucherType.objects.order_by("code")
    serializer_class = VoucherTypeSerializer
    search = ("code", "name")
    add_starter = staticmethod(add_voucher_types)

    def check_change(self, obj, data):
        if data is None and obj.vouchers.exists():
            raise ValidationError({"detail": "Vouchers use this type, so it can't be deleted."})


class CloseYearForm(serializers.Serializer):
    end = serializers.DateField()
    account = OrgField(queryset=Account.objects.all())
    type = OrgField(queryset=VoucherType.objects.all())
    profit = serializers.DecimalField(max_digits=20, decimal_places=2)


class PeriodViewSet(StarterMixin, OrgViewSet):
    module = "periods"
    queryset = FiscalPeriod.objects.order_by("-start")
    serializer_class = PeriodSerializer
    search = ("name",)
    add_starter = staticmethod(add_periods)

    def check_change(self, obj, data):
        if data is None:
            if obj.is_closed:
                raise ValidationError({"detail": "Reopen the period first."})
            if obj.posted_vouchers().exists():
                raise ValidationError({"detail": "Vouchers are posted in this period."})

    @action(detail=True, methods=["post"], required_action=POST)
    def close(self, request, pk=None):
        return self.dispatch_write(self.switch, request, True)

    @action(detail=True, methods=["post"], required_action=POST)
    def reopen(self, request, pk=None):
        return self.dispatch_write(self.switch, request, False)

    @action(detail=False, url_path="year-end", required_action=POST)
    def year_end(self, request):
        end = None
        if given := request.query_params.get("end"):
            end = serializers.DateField().run_validation(given)
        return Response(exact(overview(request.membership.organization, end)))

    @action(detail=False, methods=["post"], url_path="close-year", required_action=POST)
    def close_year(self, request):
        return self.dispatch_write(self.do_close_year, request)

    @action(detail=False, methods=["post"], url_path="undo-close-year", required_action=POST)
    def undo_close_year(self, request):
        return self.dispatch_write(self.do_undo_close_year, request)

    def require_posting(self):
        if not self.request.membership.can("vouchers", POST):
            raise PermissionDenied("This posts a voucher, and your role can't post vouchers.")

    def log_posted(self, voucher):
        after = VoucherSerializer(voucher, context=self.get_serializer_context()).data
        record(self.request.membership, "posted", voucher,
               after={k: v for k, v in after.items() if k != "id"})

    def do_close_year(self, request):
        self.require_posting()
        form = CloseYearForm(data=request.data, context=self.get_serializer_context())
        form.is_valid(raise_exception=True)
        given, org = form.validated_data, request.membership.organization
        voucher, closed = close_year(org, kind=given.pop("type"), user=request.user, **given)
        self.log_posted(voucher)
        for period in closed:
            record(request.membership, "closed", period)
        return Response({"voucher": voucher.pk, "number": voucher.number}, status=201)

    def do_undo_close_year(self, request):
        self.require_posting()
        original, voucher = undo_closing(
            request.membership.organization, request.data.get("voucher"), request.user
        )
        record(request.membership, "reversed", original)
        self.log_posted(voucher)
        return Response({"voucher": voucher.pk, "number": voucher.number}, status=201)

    def switch(self, request, closed):
        period = self.get_object()
        last = None if closed else last_closing(period.organization)
        if last and period.start <= last.date:
            raise ValidationError({"detail": (
                f"The books are closed up to {long_date(last.date)}. Undo the year-end closing first."
            )})
        if closed and (drafts := period.draft_vouchers().count()):
            raise ValidationError(
                {"detail": f"Post or delete the drafts dated in this period first ({drafts})."}
            )
        if period.is_closed != closed:
            period.is_closed = closed
            period.save(update_fields=["is_closed"])
            record(request.membership, "closed" if closed else "reopened", period)
        return Response(self.get_serializer(period).data)


class VoucherViewSet(OrgViewSet):
    """Create and update accept `post: true` to save and post in one step, or not at all."""

    module = "vouchers"
    queryset = (
        Voucher.objects.select_related(
            "type", "created_by", "posted_by", "reverses", "reversed_by"
        )
        .prefetch_related("lines__account")
        .order_by("-date", "-id")
    )
    serializer_class = VoucherSerializer
    search = ("number", "note", "reference", "type__name")

    def get_queryset(self):
        rows = super().get_queryset()
        status = self.request.query_params.get("status") if self.action == "list" else None
        if status == "reversed":
            return rows.filter(reversed_by__isnull=False)
        if status in Voucher.Status.values:
            return rows.filter(status=status, reversed_by__isnull=True)
        return rows

    def check_version(self, voucher, version):
        if version != voucher.version:
            raise Conflict()

    def check_change(self, obj, data):
        if obj and obj.status != Voucher.Status.DRAFT:
            raise ValidationError({"detail": "Posted vouchers can only be reversed."})
        if obj and data is not None:
            self.check_version(obj, data.get("version"))

    def wants_post(self):
        if self.request.data.get("post") is not True:
            return False
        if not self.request.membership.can(self.module, POST):
            raise PermissionDenied("You can save this voucher, but not post it.")
        return True

    def perform_create(self, serializer):
        super().perform_create(serializer)
        if self.wants_post():
            self.post_and_log(serializer.instance)

    def perform_update(self, serializer):
        super().perform_update(serializer)
        if self.wants_post():
            self.post_and_log(serializer.instance)

    def post_and_log(self, voucher):
        post_voucher(voucher, self.request.user)
        record(self.request.membership, "posted", voucher, after=self.snapshot(voucher))

    @action(detail=True, methods=["post"], url_path="post", required_action=POST)
    def post_draft(self, request, pk=None):
        return self.dispatch_write(self.do_post, request)

    def do_post(self, request):
        voucher = self.get_object()
        self.check_version(voucher, request.data.get("version"))
        self.post_and_log(voucher)
        return Response(self.get_serializer(voucher).data)

    @action(detail=True, methods=["post"], required_action=POST)
    def reverse(self, request, pk=None):
        return self.dispatch_write(self.do_reverse, request)

    def do_reverse(self, request):
        original = self.get_object()
        date = serializers.DateField()
        try:
            wanted = date.run_validation(request.data.get("date"))
        except ValidationError as e:
            raise ValidationError({"date": e.detail})
        voucher = reverse_voucher(original, wanted, request.user)
        record(request.membership, "reversed", original)
        record(request.membership, "posted", voucher, after=self.snapshot(voucher))
        return Response(self.get_serializer(voucher).data, status=201)
