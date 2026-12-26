import pytest

from access.models import Role
from audit.models import AuditLog
from ledger.models import Account, VoucherType
from ledger.starter import CHART, add_chart

URL = "/api/accounts/"


@pytest.fixture
def chart(org):
    return {a.code: a for a in add_chart(org)}


def body(**change):
    return {"code": "9", "name": "New", "type": "asset", **change}


def test_starter_chart_follows_the_rules(chart):
    assert len(chart) == len(CHART)
    for a in chart.values():
        if a.parent:
            assert a.parent.type == a.type and not a.parent.is_postable
        assert a.is_postable != a.children.exists()


@pytest.mark.parametrize("path,model", [("accounts", Account), ("voucher-types", VoucherType)])
def test_starter_works_once_and_is_logged(org, admin, path, model):
    made = admin.post(f"/api/{path}/starter/").json()["created"]
    assert made == model.objects.filter(organization=org).count() > 0
    assert AuditLog.objects.filter(action="created").count() == made
    assert admin.post(f"/api/{path}/starter/").status_code == 400


def test_whole_chart_comes_in_one_answer(chart, admin):
    rows = admin.get(URL).json()
    assert [r["code"] for r in rows] == sorted(chart)
    assert next(r for r in rows if r["code"] == "1110")["parent_name"] == "Current assets"


def test_add_account(org, chart, admin):
    r = admin.post(URL, body(code="1150", parent=chart["1100"].pk))
    assert r.status_code == 201, r.json()
    assert r.json()["is_postable"] and r.json()["is_active"]


@pytest.mark.parametrize("change,field", [
    ({"code": "1110"}, "code"),
    ({"code": ""}, "code"),
    ({"type": "money"}, "type"),
    ({"parent": "1110"}, "parent"),
    ({"parent": "2000"}, "type"),
    ({"parent": 999999}, "parent"),
])
def test_bad_accounts_are_refused(chart, admin, change, field):
    if change.get("parent") in chart:
        change = {**change, "parent": chart[change["parent"]].pk}
    r = admin.post(URL, body(**change))
    assert r.status_code == 400 and field in r.json()


@pytest.mark.parametrize("code,change,field", [
    ("1100", {"is_postable": True}, "is_postable"),
    ("1100", {"type": "expense", "parent": None}, "type"),
    ("1100", {"is_active": False}, "is_active"),
    ("1110", {"type": "expense"}, "type"),
    ("1000", {"parent": "1000"}, "parent"),
    ("1000", {"parent": "1100"}, "parent"),
])
def test_bad_changes_are_refused(chart, admin, code, change, field):
    if change.get("parent"):
        change = {**change, "parent": chart[change["parent"]].pk}
    r = admin.patch(f"{URL}{chart[code].pk}/", change)
    assert r.status_code == 400 and field in r.json(), r.json()


def test_switching_a_group_off_and_on(chart, admin):
    group = chart["1200"]
    kids = [chart["1210"], chart["1220"]]
    for a in [*kids, group]:
        assert admin.patch(f"{URL}{a.pk}/", {"is_active": False}).status_code == 200
    assert "is_active" in admin.patch(f"{URL}{kids[0].pk}/", {"is_active": True}).json()
    assert "is_active" in admin.post(URL, body(parent=group.pk)).json()
    for a in [group, *kids]:
        assert admin.patch(f"{URL}{a.pk}/", {"is_active": True}).status_code == 200


def test_move_between_groups(chart, admin):
    url = f"{URL}{chart['1140'].pk}/"
    assert admin.patch(url, {"parent": chart["1200"].pk}).json()["parent_name"] == "Fixed assets"
    assert admin.patch(url, {"parent": None, "type": "expense"}).status_code == 200


def test_groups_with_accounts_cannot_be_deleted(chart, admin):
    assert admin.delete(f"{URL}{chart['1200'].pk}/").status_code == 400
    assert admin.delete(f"{URL}{chart['1210'].pk}/").status_code == 204


def test_other_organizations_are_out_of_reach(org, other_org, admin):
    theirs = Account.objects.create(
        organization=other_org, code="1", name="X", type="asset", is_postable=False
    )
    kind = VoucherType.objects.create(organization=other_org, code="PV", name="X")
    assert admin.get(URL).json() == []
    assert "parent" in admin.post(URL, body(parent=theirs.pk)).json()
    for url in (f"{URL}{theirs.pk}/", f"/api/voucher-types/{kind.pk}/"):
        assert admin.get(url).status_code == 404
        assert admin.patch(url, {"name": "Hacked"}).status_code == 404
        assert admin.delete(url).status_code == 404
    assert admin.post(URL, body(code="1")).status_code == 201  # codes are per organization
    assert admin.post("/api/voucher-types/", {"code": "PV", "name": "P"}).status_code == 201


@pytest.mark.parametrize("path,module", [("accounts", "accounts"), ("voucher-types", "voucher_types")])
def test_access_is_per_module(org, add_member, as_user, path, module):
    url = f"/api/{path}/"
    for name, permissions, expected in (
        ("Other", {("users", "read"), ("users", "write")}, (403, 403, 403)),
        ("Reader", {(module, "read")}, (200, 403, 403)),
        ("Writer", {(module, "read"), (module, "write")}, (200, 201, 400)),
    ):
        role = Role.objects.create(organization=org, name=name)
        role.set_permissions(permissions)
        c = as_user(add_member(org, f"{name}@acme.test", role).user)
        new = {"code": "T", "name": "T", "type": "asset"}
        got = (c.get(url).status_code, c.post(url, new).status_code,
               c.post(url + "starter/").status_code)
        assert got == expected, name
        pk = c.get(url).status_code == 200 and org.accounts.first() if module == "accounts" else None
        if pk:
            assert c.delete(f"{url}{pk.pk}/").status_code == 403


def test_voucher_type_codes_are_unique(org, admin):
    url = "/api/voucher-types/"
    assert admin.post(url, {"code": "PV", "name": "Payment"}).status_code == 201
    assert "code" in admin.post(url, {"code": "pv", "name": "Again"}).json()
