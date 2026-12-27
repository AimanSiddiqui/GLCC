from pathlib import Path

from django.conf import settings
from django.http import HttpResponse
from django.urls import include, path, re_path
from django.views.decorators.http import require_safe

urlpatterns = [
    path("api/", include(app)) for app in ("access.urls", "audit.urls", "ledger.urls")
]


@require_safe
def client(request):
    """Every page is the same file. The client reads the address and picks the screen."""
    page = HttpResponse((Path(settings.CLIENT_DIR) / "index.html").read_bytes())
    page["Cache-Control"] = "no-cache"
    return page


if settings.CLIENT_DIR:
    urlpatterns.append(re_path(r"^(?!api/|assets/)", client))
