from rest_framework.routers import SimpleRouter

from .views import AccountViewSet, VoucherTypeViewSet

router = SimpleRouter()
router.register("accounts", AccountViewSet)
router.register("voucher-types", VoucherTypeViewSet)
urlpatterns = router.urls
