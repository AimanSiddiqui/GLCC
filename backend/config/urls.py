from pathlib import Path

from django.conf import settings
from django.http import HttpResponse
from django.urls import include, path, re_path
from django.utils.csp import CSP
from django.views.decorators.csp import csp_override
from django.views.decorators.http import require_safe
from rest_framework.permissions import AllowAny

urlpatterns = [
    path("api/", include(app)) for app in ("access.urls", "audit.urls", "ledger.urls")
]

if settings.API_DOCS:
    from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerSplitView

    # The page sets styles from its script, which the policy of the app itself forbids.
    relaxed = csp_override({
        **settings.SECURE_CSP, "style-src": [CSP.SELF, CSP.UNSAFE_INLINE],
        "img-src": [CSP.SELF, "data:"],
    })
    open_to_all = {"permission_classes": [AllowAny]}
    urlpatterns += [
        path("api/schema/", SpectacularAPIView.as_view(**open_to_all), name="schema"),
        path("api/docs/", relaxed(SpectacularSwaggerSplitView.as_view(**open_to_all))),
    ]


@require_safe
def client(request):
    """Every page is the same file. The client reads the address and picks the screen."""
    page = HttpResponse((Path(settings.CLIENT_DIR) / "index.html").read_bytes())
    page["Cache-Control"] = "no-cache"
    return page


if settings.CLIENT_DIR:
    urlpatterns.append(re_path(r"^(?!api/|assets/)", client))
