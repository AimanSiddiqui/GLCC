import pytest

from access.catalogue import ALL_PERMISSIONS, DEFAULT_ROLES
from access.models import Department, Membership, Role, User
from audit.models import AuditLog

LONG = "a-fresh-long-password"


def role_with(org, name, *permissions):
    role = Role.objects.create(organization=org, name=name)
    role.set_permissions(set(permissions))
    return role


R, W, D = ("users", "read"), ("users", "write"), ("users", "delete")


def test_default_roles_match_the_plan(org):
    assert {r.name: r.permission_set() for r in org.roles.all()} == DEFAULT_ROLES
    assert [r.name for r in org.roles.filter(is_system=True)] == ["Admin"]


@pytest.mark.parametrize("permissions,expected", [
    ([], (403, 403, 403, 403)),
    ([R], (200, 403, 403, 403)),
    ([R, W], (200, 201, 200, 403)),
    ([R, D], (200, 403, 403, 204)),
    ([R, W, D], (200, 201, 200, 204)),
])
def test_read_write_delete_are_separate(org, add_member, as_user, permissions, expected):
    c = as_user(add_member(org, "x@acme.test", role_with(org, "Custom", *permissions)).user)
    d = Department.objects.create(organization=org, code="D", name="D")
    url = f"/api/departments/{d.pk}/"
    assert (
        c.get("/api/departments/").status_code,
        c.post("/api/departments/", {"code": "N", "name": "N"}).status_code,
        c.patch(url, {"name": "New"}).status_code,
        c.delete(url).status_code,
    ) == expected


@pytest.mark.parametrize("role,users,audit", [
    ("Admin", 200, 200), ("Accountant", 403, 200), ("Data Entry", 403, 403), ("Viewer", 403, 403),
])
def test_default_role_reach(org, add_member, as_user, role, users, audit):
    c = as_user(add_member(org, "x@acme.test", role).user)
    for path in ("members", "roles", "departments", "permissions"):
        assert c.get(f"/api/{path}/").status_code == users
    assert c.get("/api/audit/").status_code == audit


def test_organizations_are_separate(org, other_org, admin):
    theirs = other_org.memberships.get()
    their_role = other_org.roles.get(name="Viewer")
    their_dept = Department.objects.create(organization=other_org, code="X", name="X")
    AuditLog.objects.create(
        organization=other_org, user=theirs.user, action="created", record_type="x",
        record_id="1", record_label="secret",
    )
    for path, pk in (("members", theirs.pk), ("roles", their_role.pk), ("departments", their_dept.pk)):
        assert admin.get(f"/api/{path}/{pk}/").status_code == 404
        assert admin.patch(f"/api/{path}/{pk}/", {"name": "Hacked"}).status_code == 404
        assert admin.delete(f"/api/{path}/{pk}/").status_code == 404
    assert admin.post(f"/api/members/{theirs.pk}/password/", {"password": LONG}).status_code == 404
    assert admin.get("/api/members/").json()["count"] == 1
    assert admin.get("/api/audit/").json()["count"] == 0
    body = {"email": "n@acme.test", "name": "N", "password": LONG}
    assert "role" in admin.post("/api/members/", {**body, "role": their_role.pk}).json()
    mine = org.roles.get(name="Viewer").pk
    bad = admin.post("/api/members/", {**body, "role": mine, "department": their_dept.pk})
    assert "department" in bad.json()
    taken = admin.post("/api/members/", {**body, "email": "ADMIN@rival.test", "role": mine})
    assert "email" in taken.json()


def test_nobody_can_grant_more_than_they_have(org, add_member, as_user):
    manager = add_member(org, "m@acme.test", role_with(org, "Manager", R, W, D))
    boss = org.memberships.get(role__is_system=True)
    c = as_user(manager.user)
    admin_role, viewer = org.roles.get(name="Admin"), org.roles.get(name="Viewer")
    body = {"email": "n@acme.test", "name": "N", "password": LONG}
    assert c.post("/api/members/", {**body, "role": admin_role.pk}).status_code == 403
    assert c.post("/api/roles/", {"name": "Big", "permissions": {"audit": ["read"]}}).status_code == 403
    assert c.patch(f"/api/roles/{viewer.pk}/", {"name": "Mine"}).status_code == 403
    assert c.patch(f"/api/roles/{manager.role_id}/", {"permissions": {"audit": ["read"]}}).status_code == 403
    assert c.patch(f"/api/members/{boss.pk}/", {"is_active": False}).status_code == 403
    assert c.delete(f"/api/members/{boss.pk}/").status_code == 403
    assert c.post(f"/api/members/{boss.pk}/password/", {"password": LONG}).status_code == 403
    assert c.post("/api/roles/", {"name": "Ok", "permissions": {"users": ["read"]}}).status_code == 201


def test_password_reset_needs_write(org, add_member, as_user):
    reader = as_user(add_member(org, "r@acme.test", role_with(org, "Reader", R)).user)
    target = add_member(org, "t@acme.test", role_with(org, "None"))
    assert reader.post(f"/api/members/{target.pk}/password/", {"password": LONG}).status_code == 403


def test_admin_role_is_locked(org, admin):
    url = f"/api/roles/{org.roles.get(name='Admin').pk}/"
    assert admin.patch(url, {"permissions": {}}).status_code == 400
    assert admin.delete(url).status_code == 400
    assert org.roles.get(name="Admin").permission_set() == ALL_PERMISSIONS


def test_no_lockout(org, admin, add_member, as_user):
    me = org.memberships.get()
    url, viewer = f"/api/members/{me.pk}/", org.roles.get(name="Viewer")
    assert admin.delete(url).status_code == 400
    assert admin.patch(url, {"is_active": False}).status_code == 400
    assert admin.patch(url, {"role": viewer.pk}).status_code == 400
    assert admin.patch(url, {"name": "Ada B"}).status_code == 200
    # A full-access custom role is not the Admin role, so the last Admin is still protected.
    twin = as_user(add_member(org, "t@acme.test", role_with(org, "Twin", *ALL_PERMISSIONS)).user)
    assert twin.delete(url).json() == {"detail": "Every organization needs an active Admin."}
    second = as_user(add_member(org, "b@acme.test", "Admin").user)
    assert second.patch(url, {"role": viewer.pk}).status_code == 200


def test_role_permissions_are_checked_and_applied(org, admin, add_member, as_user):
    bad = [{"reports": ["delete"]}, {"nope": ["read"]}, {"users": "read"}, ["users"], {"users": [[]]}]
    for permissions in bad:
        assert admin.post("/api/roles/", {"name": "B", "permissions": permissions}).status_code == 400
    r = admin.post("/api/roles/", {"name": "Clerk", "permissions": {"users": ["write"]}})
    assert r.json()["permissions"] == {"users": ["read", "write"]}
    assert "name" in admin.post("/api/roles/", {"name": "clerk", "permissions": {}}).json()
    c = as_user(add_member(org, "c@acme.test", Role.objects.get(name="Clerk")).user)
    assert c.get("/api/members/").status_code == 200
    assert admin.patch(f"/api/roles/{r.json()['id']}/", {"permissions": {}}).status_code == 200
    assert c.get("/api/members/").status_code == 403  # applies at once


def test_records_in_use_cannot_be_deleted(org, admin, add_member):
    d = Department.objects.create(organization=org, code="D", name="D")
    m = add_member(org, "x@acme.test", "Viewer")
    m.department = d
    m.save()
    assert admin.delete(f"/api/departments/{d.pk}/").status_code == 400
    assert admin.delete(f"/api/roles/{m.role_id}/").status_code == 400


def test_member_lifecycle(org, admin):
    body = {"email": "New@acme.test", "name": "New", "password": LONG,
            "role": org.roles.get(name="Viewer").pk}
    assert "password" in admin.post("/api/members/", {**body, "password": "12345678"}).json()
    r = admin.post("/api/members/", body)
    assert r.status_code == 201
    url = f"/api/members/{r.json()['id']}/"
    assert admin.patch(url, {"email": "z@acme.test"}).status_code == 400
    assert admin.post(url + "password/", {"password": "another-long-pass"}).status_code == 204
    assert User.objects.get(email="new@acme.test").check_password("another-long-pass")
    assert admin.delete(url).status_code == 204
    assert not Membership.objects.filter(user__email="new@acme.test").exists()
    assert admin.post("/api/members/", body).status_code == 201  # can be added back


def test_changes_are_logged_and_the_log_is_read_only(org, admin):
    r = admin.post("/api/roles/", {"name": "Clerk", "permissions": {"users": ["read"]}})
    url = f"/api/roles/{r.json()['id']}/"
    admin.patch(url, {"permissions": {"users": ["read", "write"]}})
    admin.patch(url, {"name": "Clerk"})  # nothing changed, so nothing logged
    admin.delete(url)
    deleted, updated, created = AuditLog.objects.all()
    assert [e.action for e in (created, updated, deleted)] == ["created", "updated", "deleted"]
    assert updated.before["permissions"] == {"users": ["read"]}
    assert updated.after["permissions"] == {"users": ["read", "write"]}
    assert admin.post("/api/audit/", {}).status_code in (403, 405)
    with pytest.raises(TypeError):
        updated.save()
    with pytest.raises(TypeError):
        updated.delete()


def test_search_and_pages(org, admin):
    for i in range(10):
        Department.objects.create(organization=org, code=f"D{i}", name=f"Team {i}")
    page = admin.get("/api/departments/").json()
    assert (page["count"], len(page["results"])) == (10, 8)
    assert admin.get("/api/departments/?q=team 3").json()["count"] == 1
