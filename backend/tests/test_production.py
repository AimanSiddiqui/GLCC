"""The settings of a real server, in a process of its own: they are read once, on start."""

import json
import os
import subprocess
import sys
from pathlib import Path

SCRIPT = """
import json, django
from django.conf import settings
django.setup()
from django.test import Client
https = {"HTTP_X_FORWARDED_PROTO": "https", "HTTP_HOST": "ledger.test"}
out = {}
for name, path, extra in (
    ("plain", "/", {"HTTP_HOST": "ledger.test"}), ("page", "/vouchers/7", https),
    ("asset", "/assets/app-abcd1234.js", https), ("no_asset", "/assets/gone.js", https),
    ("no_api", "/api/nothing/", https), ("other_host", "/", {**https, "HTTP_HOST": "evil.test"}),
):
    r = Client().get(path, **extra)
    body = b"".join(r.streaming_content) if r.streaming else r.content
    out[name] = [r.status_code, dict(r.headers), body.decode()[:200]]
out["flags"] = [settings.DEBUG, settings.SESSION_COOKIE_SECURE, settings.CSRF_COOKIE_SECURE,
                settings.REST_FRAMEWORK["NUM_PROXIES"]]
print(json.dumps(out))
"""


def test_production_settings(tmp_path):
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<title>Ledger</title>")
    (tmp_path / "assets" / "app-abcd1234.js").write_text("1")
    env = {**os.environ, "DJANGO_SETTINGS_MODULE": "config.settings", "DJANGO_DEBUG": "0",
           "DJANGO_SECRET_KEY": "x" * 60, "DJANGO_ALLOWED_HOSTS": "ledger.test", "PROXIES": "1",
           "CLIENT_DIR": str(tmp_path)}
    done = subprocess.run([sys.executable, "-c", SCRIPT], env=env, capture_output=True, text=True,
                          cwd=Path(__file__).parent.parent, timeout=60)
    assert done.returncode == 0, done.stderr
    out = json.loads(done.stdout.splitlines()[-1])
    assert out["flags"] == [False, True, True, 1]
    status, headers, _ = out["plain"]
    assert (status, headers["Location"]) == (301, "https://ledger.test/")
    status, headers, body = out["page"]
    assert (status, body, headers["Cache-Control"]) == (200, "<title>Ledger</title>", "no-cache")
    assert "default-src 'self'" in headers["Content-Security-Policy"]
    assert headers["Strict-Transport-Security"] and headers["X-Frame-Options"] == "DENY"
    assert out["asset"][0] == 200 and "immutable" in out["asset"][1]["Cache-Control"]
    assert [out[n][0] for n in ("no_asset", "no_api", "other_host")] == [404, 404, 400]
