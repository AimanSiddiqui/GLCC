from django.urls import include, path

urlpatterns = [
    path("api/", include(app)) for app in ("access.urls", "audit.urls", "ledger.urls")
]
