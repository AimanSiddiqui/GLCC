from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from access.views import OrgViewSet
from audit.services import record

from .models import Account, VoucherType
from .serializers import AccountSerializer, VoucherTypeSerializer
from .starter import add_chart, add_voucher_types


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
        if data is None and obj.children.exists():
            raise ValidationError({"detail": "Move or delete the accounts in this group first."})


class VoucherTypeViewSet(StarterMixin, OrgViewSet):
    module = "voucher_types"
    queryset = VoucherType.objects.order_by("code")
    serializer_class = VoucherTypeSerializer
    search = ("code", "name")
    add_starter = staticmethod(add_voucher_types)
