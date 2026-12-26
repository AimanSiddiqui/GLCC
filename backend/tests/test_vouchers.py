from concurrent.futures import ThreadPoolExecutor
from datetime import date
from decimal import Decimal

import pytest
from django.db import connection, connections

from access.models import Role
from audit.models import AuditLog
from ledger.models import FiscalPeriod, Voucher, VoucherLine
from ledger.starter import add_chart, add_periods, add_voucher_types

URL = "/api/vouchers/"


class Books:
    def __init__(self, org):
        self.org = org
        self.acc = {a.code: a for a in add_chart(org)}
        self.kind = {t.code: t for t in add_voucher_types(org)}
        self.periods = add_periods(org, 2026)

    def line(self, code, debit="0", credit="0"):
        return {"account": code and self.acc[code].pk, "description": "", "debit": debit,
                "credit": credit}

    def body(self, amount="100.00", **change):
        return {"type": self.kind["PV"].pk, "date": "2026-03-15", "note": "Rent",
                "lines": [self.line("5120", amount), self.line("1120", credit=amount)], **change}


@pytest.fixture
def books(org):
    return Books(org)


def make(client, books, **change):
    r = client.post(URL, books.body(**change))
    assert r.status_code == 201, r.json()
    return r.json()


def test_draft_then_post(books, admin):
    v = make(admin, books)
    assert (v["status"], v["number"], v["amount"], v["version"]) == ("draft", None, "100.00", 1)
    r = admin.post(f"{URL}{v['id']}/post/", {"version": 1}).json()
    assert (r["status"], r["number"], r["posted_by"]) == ("posted", "PV-0001", "Ada Admin")
    assert make(admin, books, post=True)["number"] == "PV-0002"
    assert make(admin, books, post=True, type=books.kind["JV"].pk)["number"] == "JV-0001"


def test_deleted_drafts_leave_no_gap(books, admin):
    v = make(admin, books)
    assert admin.delete(f"{URL}{v['id']}/").status_code == 204
    assert make(admin, books, post=True)["number"] == "PV-0001"


def test_unfinished_drafts_can_be_saved(books, admin):
    v = make(admin, books, lines=[books.line(None, "5"), books.line("1120")])
    assert v["lines"][0]["account"] is None
    assert make(admin, books, lines=[])["amount"] == "0.00"


@pytest.mark.parametrize("lines,message", [
    ([], "two lines"),
    ([("5120", "5", "0")], "two lines"),
    ([("5120", "5", "0"), ("1120", "0", "4.99")], "differ by 0.01"),
    ([(None, "5", "0"), ("1120", "0", "5")], "Line 1 has no account"),
    ([("5120", "0", "0"), ("1120", "0", "0")], "Line 1 has no amount"),
    ([("5000", "5", "0"), ("1120", "0", "5")], "is a group"),
])
def test_bad_vouchers_cannot_be_posted(books, admin, lines, message):
    lines = [books.line(*x) for x in lines]
    v = make(admin, books, lines=lines)
    r = admin.post(f"{URL}{v['id']}/post/", {"version": 1})
    assert r.status_code == 400 and message in r.json()["detail"]
    # Saving and posting in one step leaves nothing behind when it is refused.
    logged = AuditLog.objects.count()
    assert admin.post(URL, books.body(lines=lines, post=True)).status_code == 400
    assert Voucher.objects.count() == 1 and AuditLog.objects.count() == logged
    books.kind["PV"].refresh_from_db()
    assert books.kind["PV"].next_number == 1


@pytest.mark.parametrize("debit,credit", [("5", "5"), ("-5", "0"), ("1.001", "0"), ("x", "0"), ("10000000000000", "0")])
def test_bad_amounts_are_refused_even_in_drafts(books, admin, debit, credit):
    r = admin.post(URL, books.body(lines=[books.line("5120", debit, credit)]))
    assert r.status_code == 400 and "lines" in r.json()


def test_amounts_are_exact(books, admin):
    lines = [books.line("5120", "0.10"), books.line("5130", "0.20"), books.line("1120", credit="0.30")]
    assert make(admin, books, lines=lines, post=True)["amount"] == "0.30"
    big = "9999999999999.99"
    assert make(admin, books, amount=big, post=True)["amount"] == big


def test_switched_off_accounts(books, admin):
    v = make(admin, books, post=True)
    rent = books.acc["5120"]
    assert admin.patch(f"/api/accounts/{rent.pk}/", {"is_active": False}).status_code == 200
    assert "switched off" in admin.post(URL, books.body(post=True)).json()["detail"]
    assert admin.post(f"{URL}{v['id']}/reverse/", {"date": "2026-03-20"}).status_code == 201


def test_posted_vouchers_are_locked(books, admin):
    v = make(admin, books, post=True)
    url = f"{URL}{v['id']}/"
    assert admin.patch(url, {"note": "x", "version": v["version"]}).status_code == 400
    assert admin.delete(url).status_code == 400
    assert admin.post(url + "post/", {"version": v["version"]}).status_code == 400
    with pytest.raises(TypeError):
        Voucher.objects.get(pk=v["id"]).delete()


def test_reversal(books, admin):
    v = make(admin, books, post=True)
    url = f"{URL}{v['id']}/reverse/"
    assert admin.post(url, {"date": "2026-03-14"}).status_code == 400
    assert "date" in admin.post(url, {}).json()
    r = admin.post(url, {"date": "2026-04-01"}).json()
    assert (r["number"], r["reverses"], r["status"]) == ("PV-0002", v["id"], "posted")
    assert [(x["debit"], x["credit"]) for x in r["lines"]] == [("0.00", "100.00"), ("100.00", "0.00")]
    again = admin.get(f"{URL}{v['id']}/").json()
    assert (again["status"], again["reversed_by_number"]) == ("reversed", "PV-0002")
    assert "Already reversed" in admin.post(url, {"date": "2026-04-01"}).json()["detail"]
    assert admin.post(f"{URL}{r['id']}/reverse/", {"date": "2026-04-02"}).status_code == 400
    draft = make(admin, books)
    assert admin.post(f"{URL}{draft['id']}/reverse/", {"date": "2026-04-01"}).status_code == 400
    for status, n in (("draft", 1), ("posted", 1), ("reversed", 1), ("", 3)):
        assert admin.get(f"{URL}?status={status}").json()["count"] == n
    totals = VoucherLine.objects.exclude(voucher__status="draft").values_list("debit", "credit")
    assert sum(d - c for d, c in totals) == Decimal(0)


def test_stale_versions_are_refused(books, admin):
    v = make(admin, books)
    url = f"{URL}{v['id']}/"
    assert admin.patch(url, books.body(note="Second", version=1)).json()["version"] == 2
    assert admin.patch(url, books.body(note="Third", version=1)).status_code == 409
    assert admin.patch(url, books.body(note="Third")).status_code == 409
    assert admin.post(url + "post/", {"version": 1}).status_code == 409
    assert admin.get(url).json()["note"] == "Second"


def test_periods_guard_posting(books, admin):
    march = books.periods[2]
    url = f"/api/periods/{march.pk}/"
    v = make(admin, books, post=True)
    draft = make(admin, books)
    assert "drafts" in admin.post(url + "close/").json()["detail"]
    admin.delete(f"{URL}{draft['id']}/")
    assert admin.post(url + "close/").json()["is_closed"] is True
    assert "closed" in admin.post(URL, books.body(post=True)).json()["detail"]
    assert "closed" in admin.post(f"{URL}{v['id']}/reverse/", {"date": "2026-03-20"}).json()["detail"]
    assert "No fiscal period" in admin.post(URL, books.body(post=True, date="2030-01-01")).json()["detail"]
    assert admin.delete(url).status_code == 400
    assert admin.post(url + "reopen/").json()["is_closed"] is False
    assert "start" in admin.patch(url, {"end": "2026-03-10"}).json()
    assert admin.patch(url, {"name": "Q1 end"}).status_code == 200
    assert admin.delete(url).status_code == 400
    assert make(admin, books, post=True)["status"] == "posted"


def test_period_dates(books, admin):
    new = {"name": "X", "start": "2026-12-31", "end": "2027-01-31"}
    assert "December 2026" in admin.post("/api/periods/", new).json()["start"][0]
    assert "end" in admin.post("/api/periods/", {**new, "start": "2027-02-01"}).json()
    assert admin.post("/api/periods/", {**new, "start": "2027-01-01"}).status_code == 201
    last = FiscalPeriod.objects.get(name="X")
    assert (last.start, last.is_closed) == (date(2027, 1, 1), False)
    assert admin.delete(f"/api/periods/{last.pk}/").status_code == 204


def test_records_with_entries_are_protected(books, admin):
    make(admin, books, post=True)
    rent, pv = f"/api/accounts/{books.acc['5120'].pk}/", f"/api/voucher-types/{books.kind['PV'].pk}/"
    assert "entries" in admin.delete(rent).json()["detail"]
    assert "is_postable" in admin.patch(rent, {"is_postable": False}).json()
    assert "type" in admin.patch(rent, {"type": "asset", "parent": None}).json()
    assert admin.patch(rent, {"name": "Office rent"}).status_code == 200
    assert admin.delete(pv).status_code == 400
    assert "code" in admin.patch(pv, {"code": "PX"}).json()
    assert admin.patch(pv, {"name": "Payments"}).status_code == 200


def test_writing_and_posting_are_separate(books, org, add_member, as_user, admin):
    def client(name, *actions):
        role = Role.objects.create(organization=org, name=name)
        role.set_permissions({("vouchers", a) for a in ("read", *actions)})
        return as_user(add_member(org, f"{name}@acme.test", role).user)

    clerk, boss, reader = client("clerk", "write"), client("boss", "post"), client("reader")
    v = make(clerk, books)
    url = f"{URL}{v['id']}/"
    assert clerk.post(url + "post/", {"version": 1}).status_code == 403
    assert clerk.post(URL, books.body(post=True)).status_code == 403
    assert clerk.patch(url, books.body(version=1, post=True)).status_code == 403
    assert clerk.delete(url).status_code == 403
    assert Voucher.objects.count() == 1 and Voucher.objects.get().status == "draft"
    assert boss.patch(url, books.body(version=1)).status_code == 403
    assert boss.post(url + "post/", {"version": 1}).status_code == 200
    for c in (clerk, reader):
        assert c.post(url + "reverse/", {"date": "2026-03-20"}).status_code == 403
        assert c.post(f"/api/periods/{books.periods[0].pk}/close/").status_code == 403
    assert reader.get(url).status_code == 200
    assert boss.post(url + "reverse/", {"date": "2026-03-20"}).status_code == 201


def test_other_organizations_are_out_of_reach(books, other_org, admin, as_user):
    theirs = Books(other_org)
    rival = as_user(other_org.memberships.get().user)
    v = make(rival, theirs, post=True)
    assert admin.get(URL).json()["count"] == 0
    for path in ("", "post/", "reverse/"):
        assert admin.get(f"{URL}{v['id']}/").status_code == 404
        if path:
            assert admin.post(f"{URL}{v['id']}/{path}", {"date": "2026-03-20"}).status_code == 404
    assert admin.post(f"/api/periods/{theirs.periods[0].pk}/close/").status_code == 404
    assert "type" in admin.post(URL, books.body(type=theirs.kind["PV"].pk)).json()
    assert "lines" in admin.post(URL, books.body(lines=[theirs.line("5120", "5")])).json()
    assert make(admin, books, post=True)["number"] == "PV-0001"


def test_audit_trail(books, admin):
    v = make(admin, books, post=True)
    admin.post(f"{URL}{v['id']}/reverse/", {"date": "2026-03-20"})
    log = [(e.action, e.record_label) for e in AuditLog.objects.order_by("id")]
    assert log == [("created", f"Draft {v['id']}"), ("posted", "PV-0001"),
                   ("reversed", "PV-0001"), ("posted", "PV-0002")]
    assert admin.get("/api/audit/?q=PV-0002").json()["count"] == 1


def in_parallel(work, items):
    def run(item):
        try:
            return work(item)
        finally:
            connections.close_all()

    with ThreadPoolExecutor(len(items)) as pool:
        return list(pool.map(run, items))


@pytest.mark.django_db(transaction=True)
def test_saving_at_the_same_time(org, as_user):
    if connection.vendor != "postgresql":
        pytest.skip("SQLite can't run writers side by side. Set DATABASE_URL to PostgreSQL.")
    books, user = Books(org), org.memberships.get().user
    clients = [as_user(user) for _ in range(12)]
    made = in_parallel(lambda c: c.post(URL, books.body(post=True)), clients)
    assert [r.status_code for r in made] == [201] * 12
    assert sorted(r.json()["number"] for r in made) == [f"PV-{n:04d}" for n in range(1, 13)]
    # Twelve people post, and then reverse, the same voucher: exactly one of each succeeds.
    draft = make(clients[0], books)
    url = f"{URL}{draft['id']}/"
    posts = in_parallel(lambda c: c.post(url + "post/", {"version": 1}).status_code, clients)
    assert sorted(posts) == [200] + [409] * 11
    undo = in_parallel(lambda c: c.post(url + "reverse/", {"date": "2026-03-20"}).status_code, clients)
    assert sorted(undo) == [201] + [400] * 11
