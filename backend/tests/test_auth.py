import re

import pytest
from rest_framework.test import APIClient

from access.models import User
from audit.models import AuditLog

from .conftest import PASSWORD


def sign_in(client, email="admin@acme.test", password=PASSWORD):
    return client.post("/api/auth/login/", {"email": email, "password": password})


def test_sign_in_and_out(org):
    c = APIClient()
    assert c.get("/api/auth/session/").json() == {"authenticated": False}
    r = sign_in(c, "ADMIN@acme.test")
    assert r.status_code == 200
    assert r.json()["organization"]["name"] == "Acme"
    assert "post" in r.json()["permissions"]["vouchers"]
    assert AuditLog.objects.get().action == "signed in"
    assert c.post("/api/auth/logout/").status_code == 200
    assert c.get("/api/members/").status_code == 401


@pytest.mark.parametrize("email,password", [
    ("admin@acme.test", "wrong"), ("nobody@acme.test", PASSWORD), (None, None), (["x"], {"a": 1}),
])
def test_bad_sign_in(org, email, password):
    r = sign_in(APIClient(), email, password)
    assert r.status_code == 400
    assert r.json() == {"detail": "The email or password is not correct."}


def test_inactive_member_cannot_sign_in_or_continue(org, add_member, as_user):
    m = add_member(org, "v@acme.test", "Admin")
    c = as_user(m.user)
    assert c.get("/api/members/").status_code == 200
    m.is_active = False
    m.save()
    assert c.get("/api/members/").status_code == 403
    assert sign_in(APIClient(), "v@acme.test").status_code == 400


def test_login_is_throttled(org):
    c = APIClient()
    codes = [sign_in(c, password="wrong").status_code for _ in range(11)]
    assert codes == [400] * 10 + [429]


def test_csrf_is_enforced(org):
    c = APIClient(enforce_csrf_checks=True)
    assert sign_in(c).status_code == 403
    c.get("/api/auth/session/")
    token = c.cookies["csrftoken"].value
    body = {"email": "admin@acme.test", "password": PASSWORD}
    assert c.post("/api/auth/login/", body, HTTP_X_CSRFTOKEN=token).status_code == 200
    assert c.post("/api/departments/", {"code": "A", "name": "A"}).status_code == 403
    token = c.cookies["csrftoken"].value
    r = c.post("/api/departments/", {"code": "A", "name": "A"}, HTTP_X_CSRFTOKEN=token)
    assert r.status_code == 201


def test_change_own_password(org, admin):
    url = "/api/auth/password/"
    assert admin.post(url, {"current": "nope", "password": "a-new-long-pass"}).status_code == 400
    assert "password" in admin.post(url, {"current": PASSWORD, "password": "123"}).json()
    assert admin.post(url, {"current": PASSWORD, "password": "a-new-long-pass"}).status_code == 204
    assert admin.get("/api/members/").status_code == 200  # stays signed in
    assert User.objects.get().check_password("a-new-long-pass")


def test_every_route_needs_sign_in(db):
    for path in ("members", "roles", "departments", "audit", "permissions"):
        assert APIClient().get(f"/api/{path}/").status_code == 401, path


def test_password_never_leaves_the_server(org, admin):
    r = admin.post("/api/members/", {
        "email": "n@acme.test", "name": "N", "password": "some-long-secret",
        "role": org.roles.get(name="Viewer").pk,
    })
    assert r.status_code == 201, r.json()
    pages = r.content + admin.get("/api/members/").content + admin.get("/api/audit/").content
    assert not re.search(rb"some-long-secret|\"password\"|md5\$", pages)
