from django.urls import path
from rest_framework.routers import SimpleRouter

from .report_views import (
    BalanceSheetView, ChartView, GeneralLedgerView, IncomeStatementView, OverviewView,
    TrialBalanceView,
)
from .views import AccountViewSet, PeriodViewSet, VoucherTypeViewSet, VoucherViewSet

router = SimpleRouter()
router.register("accounts", AccountViewSet)
router.register("voucher-types", VoucherTypeViewSet)
router.register("periods", PeriodViewSet)
router.register("vouchers", VoucherViewSet)

REPORTS = {
    "trial-balance": TrialBalanceView, "general-ledger": GeneralLedgerView, "chart": ChartView,
    "income-statement": IncomeStatementView, "balance-sheet": BalanceSheetView,
}
urlpatterns = [
    *router.urls,
    path("reports/overview/", OverviewView.as_view()),
    *(path(f"reports/{name}/", view.as_view()) for name, view in REPORTS.items()),
    *(path(f"reports/{name}/pdf/", view.as_view(pdf=True)) for name, view in REPORTS.items()),
]
