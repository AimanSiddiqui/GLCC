from rest_framework.routers import SimpleRouter

from .views import AccountViewSet, PeriodViewSet, VoucherTypeViewSet, VoucherViewSet

router = SimpleRouter()
router.register("accounts", AccountViewSet)
router.register("voucher-types", VoucherTypeViewSet)
router.register("periods", PeriodViewSet)
router.register("vouchers", VoucherViewSet)
urlpatterns = router.urls
