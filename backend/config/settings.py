import os
from importlib.util import find_spec
from pathlib import Path

import dj_database_url
from django.core.exceptions import ImproperlyConfigured
from django.utils.csp import CSP
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
# Real environment variables win over the file.
load_dotenv(BASE_DIR / ".env")


def env_list(name):
    return [v.strip() for v in os.environ.get(name, "").split(",") if v.strip()]


DEBUG = os.environ.get("DJANGO_DEBUG", "0") == "1"
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "")
if not SECRET_KEY:
    if not DEBUG:
        raise ImproperlyConfigured("Set DJANGO_SECRET_KEY when debug is off.")
    SECRET_KEY = "development-only-key-never-use-this-on-a-real-server"

ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS")
CSRF_TRUSTED_ORIGINS = env_list("DJANGO_CSRF_TRUSTED_ORIGINS")
# How many proxies stand in front, such as Caddy. Only then are their headers believed.
PROXIES = int(os.environ.get("PROXIES", "0"))
# The built client. Where it is set, Django serves the pages as well as the API.
CLIENT_DIR = os.environ.get("CLIENT_DIR", "")

# In development only, and only where requirements-dev.txt is installed.
API_DOCS = DEBUG and find_spec("drf_spectacular_sidecar") is not None

INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "rest_framework",
    "drf_spectacular",
    # The pages at /api/docs/ are for development and need files of their own.
    *(["django.contrib.staticfiles", "drf_spectacular_sidecar"] if API_DOCS else []),
    "access",
    "audit",
    "ledger",
]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.middleware.csp.ContentSecurityPolicyMiddleware",
    *(["whitenoise.middleware.WhiteNoiseMiddleware"] if CLIENT_DIR else []),
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]
ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"

if not os.environ.get("DATABASE_URL"):
    raise ImproperlyConfigured("Set DATABASE_URL, or copy .env.example to .env.")
DATABASES = {"default": dj_database_url.config(conn_max_age=60, conn_health_checks=True)}
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

AUTH_USER_MODEL = "access.User"
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": f"django.contrib.auth.password_validation.{name}"}
    for name in (
        "UserAttributeSimilarityValidator",
        "MinimumLengthValidator",
        "CommonPasswordValidator",
        "NumericPasswordValidator",
    )
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = os.environ.get("TIME_ZONE", "UTC")
USE_TZ = True

SESSION_COOKIE_SECURE = CSRF_COOKIE_SECURE = not DEBUG
SESSION_COOKIE_AGE = 60 * 60 * 12
SECURE_CSP = {
    "default-src": [CSP.SELF], "object-src": [CSP.NONE], "base-uri": [CSP.SELF],
    "form-action": [CSP.SELF], "frame-ancestors": [CSP.NONE],
}
if PROXIES:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SECURE_SSL_REDIRECT = True
    SECURE_HSTS_SECONDS = 60 * 60 * 24 * 30
if CLIENT_DIR:
    WHITENOISE_ROOT = CLIENT_DIR
    # Vite puts a hash in these names, so a changed file always has a new one.
    WHITENOISE_IMMUTABLE_FILE_TEST = r"^/assets/.+-[\w-]{8}\.\w+$"
if not DEBUG:
    # Shared by all server processes, so the sign-in limit counts them together.
    CACHES = {"default": {
        "BACKEND": "django.core.cache.backends.db.DatabaseCache", "LOCATION": "cache",
    }}

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["access.permissions.SessionAuth"],
    # Views opt in to a module. A view that forgets to is closed, not open.
    "DEFAULT_PERMISSION_CLASSES": ["access.permissions.ModulePermission"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser"],
    "DEFAULT_PAGINATION_CLASS": "common.pagination.Pages",
    "EXCEPTION_HANDLER": "common.api.handle_error",
    "DEFAULT_THROTTLE_RATES": {"login": "10/min"},
    "NUM_PROXIES": PROXIES,
    "DEFAULT_SCHEMA_CLASS": "config.schema.Schema",
    "TEST_REQUEST_DEFAULT_FORMAT": "json",
}
SPECTACULAR_SETTINGS = {
    "TITLE": "Ledger API",
    "VERSION": "1.0.0",
    "DESCRIPTION": (
        "Sign in with `POST /api/auth/login/`. The session cookie does the rest, and every change "
        "needs the `csrftoken` cookie sent back as the `X-CSRFToken` header.\n\n"
        "Amounts are text, such as `\"1500.00\"`, because JSON numbers are not exact. A refusal "
        "answers with `detail`, or with a list of messages for each field."
    ),
    "SERVE_INCLUDE_SCHEMA": False,
    "COMPONENT_SPLIT_REQUEST": True,
    "SWAGGER_UI_DIST": "SIDECAR",
    "SWAGGER_UI_FAVICON_HREF": "SIDECAR",
}
if API_DOCS:
    STATIC_URL = "static/"
    TEMPLATES = [{"BACKEND": "django.template.backends.django.DjangoTemplates", "APP_DIRS": True}]

# To the console, where Docker and most hosts collect it. Without this, Django keeps the
# errors of a real server to itself.
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "filters": {"details": {"()": "config.logs.RequestDetails"}},
    "formatters": {"line": {"format": "{asctime} {levelname} {name}: {message}{who}", "style": "{"}},
    "handlers": {
        "console": {"class": "logging.StreamHandler", "filters": ["details"], "formatter": "line"},
    },
    "root": {"handlers": ["console"], "level": "WARNING"},
    "loggers": {"django": {
        "handlers": ["console"], "level": os.environ.get("LOG_LEVEL", "INFO"), "propagate": False,
    }},
}
