import os

os.environ.setdefault("DJANGO_DEBUG", "1")
from .settings import *  # noqa: E402,F403

# Fast hashing keeps the test suite quick. Never use this outside tests.
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
