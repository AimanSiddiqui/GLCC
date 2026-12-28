from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import (
    OpenApiParameter, extend_schema, extend_schema_view, inline_serializer,
)
from rest_framework import serializers
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from access.catalogue import POST
from common.api import exact
from common.serializers import OrgField
from common.views import OrgViewSet

from . import records, services
from .closing import close_year, overview, undo_closing
from .models import Account, FiscalPeriod, Voucher, VoucherType
from .serializers import (
    AccountSerializer, PeriodSerializer, VoucherSerializer, VoucherTypeSerializer,
)
from .starter import add_chart, add_periods, add_voucher_types


class StarterMixin:
    """POST starter/ fills an empty list with the usual records."""

    @extend_schema(
        request=None,
        responses={201: inline_serializer("Created", {"created": serializers.IntegerField()})},
    )
    @action(detail=False, methods=["post"])
    def starter(self, request):
        return self.dispatch_write(self.fill, request)

    def fill(self, request):
        if self.get_queryset().exists():
            raise ValidationError({"detail": "This only works while the list is empty."})
        made = self.add_starter(self.org)
        for obj in made:
            self.log("created", obj, after=self.snapshot(obj))
        return Response({"created": len(made)}, status=201)


class AccountViewSet(StarterMixin, OrgViewSet):
    module = "accounts"
    queryset = Account.objects.select_related("parent").order_by("code")
    serializer_class = AccountSerializer
    search = ("code", "name")
    # The tree and the account picker need the whole chart, and it stays small.
    pagination_class = None
    add_starter = staticmethod(add_chart)

    def create_record(self, data):
        return records.save_account(Account(organization=self.org), data)

    def update_record(self, obj, data):
        return records.save_account(obj, data)

    def delete_record(self, obj):
        records.delete_account(obj)


class VoucherTypeViewSet(StarterMixin, OrgViewSet):
    module = "voucher_types"
    queryset = VoucherType.objects.order_by("code")
    serializer_class = VoucherTypeSerializer
    search = ("code", "name")
    add_starter = staticmethod(add_voucher_types)

    def create_record(self, data):
        return records.save_voucher_type(VoucherType(organization=self.org), data)

    def update_record(self, obj, data):
        return records.save_voucher_type(obj, data)

    def delete_record(self, obj):
        records.delete_voucher_type(obj)


class CloseYearForm(serializers.Serializer):
    end = serializers.DateField()
    account = OrgField(queryset=Account.objects.all())
    type = OrgField(queryset=VoucherType.objects.all())
    profit = serializers.DecimalField(max_digits=20, decimal_places=2)


class PostedInfo(serializers.Serializer):
    voucher = serializers.IntegerField()
    number = serializers.CharField()


class PeriodViewSet(StarterMixin, OrgViewSet):
    module = "periods"
    queryset = FiscalPeriod.objects.order_by("-start")
    serializer_class = PeriodSerializer
    search = ("name",)
    add_starter = staticmethod(add_periods)

    def create_record(self, data):
        return records.save_period(FiscalPeriod(organization=self.org), data)

    def update_record(self, obj, data):
        return records.save_period(obj, data)

    def delete_record(self, obj):
        records.delete_period(obj)

    @extend_schema(request=None)
    @action(detail=True, methods=["post"], required_action=POST)
    def close(self, request, pk=None):
        return self.dispatch_write(self.switch, request, True)

    @extend_schema(request=None)
    @action(detail=True, methods=["post"], required_action=POST)
    def reopen(self, request, pk=None):
        return self.dispatch_write(self.switch, request, False)

    @extend_schema(
        parameters=[OpenApiParameter("end", OpenApiTypes.DATE)],
        responses=OpenApiTypes.OBJECT,
    )
    @action(detail=False, url_path="year-end", required_action=POST)
    def year_end(self, request):
        end = None
        if given := request.query_params.get("end"):
            end = serializers.DateField().run_validation(given)
        return Response(exact(overview(self.org, end)))

    @extend_schema(request=CloseYearForm, responses={201: PostedInfo})
    @action(detail=False, methods=["post"], url_path="close-year", required_action=POST)
    def close_year(self, request):
        return self.dispatch_write(self.do_close_year, request)

    @extend_schema(
        request=inline_serializer("UndoCloseYear", {"voucher": serializers.IntegerField()}),
        responses={201: PostedInfo},
    )
    @action(detail=False, methods=["post"], url_path="undo-close-year", required_action=POST)
    def undo_close_year(self, request):
        return self.dispatch_write(self.do_undo_close_year, request)

    def require_posting(self):
        if not self.request.membership.can("vouchers", POST):
            raise PermissionDenied("This posts a voucher, and your role can't post vouchers.")

    def log_posted(self, voucher):
        after = VoucherSerializer(voucher, context=self.get_serializer_context()).data
        self.log("posted", voucher, after={k: v for k, v in after.items() if k != "id"})

    def do_close_year(self, request):
        self.require_posting()
        form = CloseYearForm(data=request.data, context=self.get_serializer_context())
        form.is_valid(raise_exception=True)
        given, org = form.validated_data, self.org
        voucher, closed = close_year(org, kind=given.pop("type"), user=request.user, **given)
        self.log_posted(voucher)
        for period in closed:
            self.log("closed", period)
        return Response({"voucher": voucher.pk, "number": voucher.number}, status=201)

    def do_undo_close_year(self, request):
        self.require_posting()
        original, voucher = undo_closing(self.org, request.data.get("voucher"), request.user)
        self.log("reversed", original)
        self.log_posted(voucher)
        return Response({"voucher": voucher.pk, "number": voucher.number}, status=201)

    def switch(self, request, closed):
        period = self.get_object()
        if records.switch_period(period, closed):
            self.log("closed" if closed else "reopened", period)
        return Response(self.get_serializer(period).data)


@extend_schema_view(list=extend_schema(parameters=[
    OpenApiParameter("status", enum=["draft", "posted", "reversed"]),
]))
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

    def create_record(self, data):
        data.pop("version", None)
        return services.create_draft(self.org, self.request.user, **data)

    def update_record(self, obj, data):
        return services.change_draft(obj, data.pop("version", None), **data)

    def delete_record(self, obj):
        services.delete_draft(obj)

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
        services.post_voucher(voucher, self.request.user)
        self.log("posted", voucher, after=self.snapshot(voucher))

    @extend_schema(request=inline_serializer("PostDraft", {"version": serializers.IntegerField()}))
    @action(detail=True, methods=["post"], url_path="post", required_action=POST)
    def post_draft(self, request, pk=None):
        return self.dispatch_write(self.do_post, request)

    def do_post(self, request):
        voucher = self.get_object()
        services.check_version(voucher, request.data.get("version"))
        self.post_and_log(voucher)
        return Response(self.get_serializer(voucher).data)

    @extend_schema(
        request=inline_serializer("Reverse", {"date": serializers.DateField()}),
        responses={201: VoucherSerializer},
    )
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
        voucher = services.reverse_voucher(original, wanted, request.user)
        self.log("reversed", original)
        self.log("posted", voucher, after=self.snapshot(voucher))
        return Response(self.get_serializer(voucher).data, status=201)
