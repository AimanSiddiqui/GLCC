from concurrent.futures import ThreadPoolExecutor

import pytest
from django.db import connection, connections

from access.models import Role
from audit.models import AuditLog
from ledger.models import FiscalPeriod, Voucher
from ledger.starter import add_periods

from .test_reports import TB, YEAR, text_of
from .test_vouchers import URL, Books, books, make  # noqa: F401

IS, BS = "/api/reports/income-statement/", "/api/reports/balance-sheet/"
P = "/api/periods/"


@pytest.fixture
def year(books, admin):  # noqa: F811
    """1,000 capital, 500 sales, 120 rent: a profit of 380."""
    def move(date, debit, credit, amount):
        lines = [books.line(debit, amount), books.line(credit, credit=amount)]
        make(admin, books, date=date, lines=lines, post=True)
    books.move = move
    move("2026-01-05", "1120", "3110", "1000.00")
    move("2026-02-10", "1130", "4110", "500.00")
    move("2026-03-10", "5120", "2110", "120.00")
    return books


def shape(section):
    return [(r["code"], r["depth"], r["amount"]) for r in section["rows"]]


def close(client, books, **change):  # noqa: F811
    return client.post(P + "close-year/", {
        "end": "2026-12-31", "account": books.acc["3120"].pk, "type": books.kind["JV"].pk,
        "profit": "380.00", **change})


def undo(client):
    last = client.get(P + "year-end/").json()["last"]
    return client.post(P + "undo-close-year/", {"voucher": last and last["voucher"]})


def test_income_statement(year, admin):
    r = admin.get(IS, YEAR).json()
    income, expense = r["sections"]
    assert (shape(income), income["total"]) == ([("4110", 1, "500.00")], "500.00")
    assert (shape(expense), expense["total"]) == ([("5120", 1, "120.00")], "120.00")
    assert r["profit"] == "380.00"
    march = admin.get(IS, {"start": "2026-03-01", "end": "2026-03-31"}).json()
    assert march["profit"] == "-120.00" and march["sections"][0]["rows"] == []


def test_balance_sheet(year, admin):
    r = admin.get(BS, {"as_of": "2026-12-31"}).json()
    assets, liabilities, equity = r["sections"]
    assert shape(assets) == [("1100", 1, "1500.00"), ("1120", 2, "1000.00"), ("1130", 2, "500.00")]
    assert shape(liabilities) == [("2110", 1, "120.00")]
    assert shape(equity) == [("3110", 1, "1000.00"), ("", 1, "380.00")]
    assert r["assets"] == r["funding"] == "1500.00"
    before = admin.get(BS, {"as_of": "2026-01-01"}).json()
    assert before["assets"] == before["funding"] == "0.00"


def test_several_top_groups_are_all_shown(year, admin):
    new = {"code": "6000", "name": "Fees", "type": "expense", "parent": None, "is_postable": True}
    fees = admin.post("/api/accounts/", new).json()
    lines = [{**year.line("5120", "5.00"), "account": fees["id"]}, year.line("1120", credit="5.00")]
    make(admin, year, date="2026-04-01", lines=lines, post=True)
    expense = admin.get(IS, YEAR).json()["sections"][1]
    assert shape(expense) == [("5000", 1, "120.00"), ("5120", 2, "120.00"), ("6000", 1, "5.00")]
    assert expense["total"] == "125.00"


def test_closing_moves_the_profit_and_locks_the_year(year, admin):
    seen = admin.get(P + "year-end/").json()
    assert (seen["end"], seen["income"], seen["expense"], seen["profit"], seen["open_periods"]) == (
        "2026-12-31", "500.00", "120.00", "380.00", 12)
    assert (seen["account"], seen["type"]) == (year.acc["3120"].pk, year.kind["JV"].pk)
    before = admin.get(IS, YEAR).json()
    r = close(admin, year)
    assert r.status_code == 201, r.json()
    voucher = admin.get(f"{URL}{r.json()['voucher']}/").json()
    assert (voucher["number"], voucher["date"], voucher["is_closing"]) == ("JV-0001", "2026-12-31", True)
    assert [(x["account_code"], x["debit"], x["credit"]) for x in voucher["lines"]] == [
        ("4110", "500.00", "0.00"), ("5120", "0.00", "120.00"), ("3120", "0.00", "380.00")]
    # The year keeps its result, while the balance sheet now holds it as retained earnings.
    assert admin.get(IS, YEAR).json() == before
    sheet = admin.get(BS, {"as_of": "2026-12-31"}).json()
    assert shape(sheet["sections"][2]) == [("3110", 1, "1000.00"), ("3120", 1, "380.00")]
    assert sheet["assets"] == sheet["funding"]
    codes = [x["code"] for x in admin.get(TB, {"as_of": "2026-12-31"}).json()["rows"]]
    assert "4110" not in codes and "5120" not in codes
    assert not FiscalPeriod.objects.filter(is_closed=False).exists()
    assert AuditLog.objects.filter(action="closed").count() == 12


def test_a_closed_year_cannot_change(year, admin):
    closing = close(admin, year).json()["voucher"]
    r = admin.post(f"{P}{year.periods[4].pk}/reopen/")
    assert r.status_code == 400 and "closed up to 31 Dec 2026" in r.json()["detail"]
    # Not even through a period added later for older dates.
    add_periods(year.org, 2025)
    r = admin.post(URL, year.body(date="2025-05-01", post=True))
    assert "closed up to 31 Dec 2026" in r.json()["detail"]
    r = admin.post(f"{URL}{closing}/reverse/", {"date": "2026-12-31"})
    assert r.status_code == 400 and "Undo it under Fiscal periods" in r.json()["detail"]
    assert "already closed" in close(admin, year).json()["detail"]


def test_undo_and_close_again(year, admin):
    before = admin.get(BS, {"as_of": "2026-12-31"}).json()
    close(admin, year)
    assert undo(admin).status_code == 201
    assert admin.get(BS, {"as_of": "2026-12-31"}).json() == before
    assert admin.get(IS, YEAR).json()["profit"] == "380.00"
    assert undo(admin).status_code == 400  # nothing left to undo
    assert admin.post(f"{P}{year.periods[11].pk}/reopen/").status_code == 200
    year.move("2026-12-30", "5120", "1120", "80.00")
    assert "changed in the meantime" in close(admin, year).json()["detail"]
    assert close(admin, year, profit="300.00").status_code == 201
    sheet = admin.get(BS, {"as_of": "2026-12-31"}).json()
    assert shape(sheet["sections"][2])[-1] == ("3120", 1, "300.00")


def test_the_next_year_closes_only_its_own_profit(year, admin):
    close(admin, year)
    add_periods(year.org, 2027)
    year.move("2027-06-01", "5120", "1120", "50.00")
    seen = admin.get(P + "year-end/").json()
    assert (seen["end"], seen["profit"], seen["last"]["date"]) == ("2027-12-31", "-50.00", "2026-12-31")
    sheet = admin.get(BS, {"as_of": "2027-12-31"}).json()
    assert shape(sheet["sections"][2])[1:] == [("3120", 1, "380.00"), ("", 1, "-50.00")]
    first = Voucher.objects.get(is_closing=True)
    r = close(admin, year, end="2027-12-31", profit="-50.00")
    assert r.status_code == 201
    line = Voucher.objects.get(pk=r.json()["voucher"]).lines.last()
    assert (line.account.code, str(line.debit)) == ("3120", "50.00")  # a loss
    # Only the latest closing can be undone.
    r = admin.post(P + "undo-close-year/", {"voucher": first.pk})
    assert r.status_code == 400
    assert undo(admin).status_code == 201
    assert admin.get(P + "year-end/").json()["last"]["voucher"] == first.pk


@pytest.mark.parametrize("change,message", [
    ({"end": "2026-12-30"}, "last day of a fiscal period"),
    ({"account": "1120"}, "equity account"),
    ({"account": "3000"}, "equity account"),
    ({"end": "2026-01-31", "profit": "0"}, "no income or expense"),
])
def test_bad_closings(year, admin, change, message):
    if "account" in change:
        change = {"account": year.acc[change["account"]].pk}
    r = close(admin, year, **change)
    assert r.status_code == 400 and message in r.json()["detail"]
    assert not Voucher.objects.filter(is_closing=True).exists()


def test_drafts_block_closing(year, admin):
    make(admin, year, date="2026-05-05")
    assert "drafts dated up to 31 Dec 2026 first (1)" in close(admin, year).json()["detail"]


def test_closing_works_when_accounts_are_off_and_result_is_zero(year, admin):
    year.move("2026-06-01", "5120", "1120", "380.00")
    rent = year.acc["5120"]
    rent.is_active = False
    rent.save()
    r = close(admin, year, profit="0")
    assert r.status_code == 201
    assert Voucher.objects.get(pk=r.json()["voucher"]).lines.count() == 2


def test_who_may_close(year, org, add_member, as_user, admin):
    for i, (allowed, status) in enumerate((
        ({"periods": ["read", "write"]}, 403), ({"periods": ["read", "post"]}, 403),
        ({"periods": ["read", "post"], "vouchers": ["read", "post"]}, 201),
    )):
        role = Role.objects.create(organization=org, name=f"R{i}")
        for module, actions in allowed.items():
            for action in actions:
                role.permissions.create(module=module, action=action)
        client = as_user(add_member(org, f"c{i}@x.test", role.name).user)
        assert close(client, year).status_code == status
        assert undo_status(client, admin) == status


def undo_status(client, admin):
    last = admin.get(P + "year-end/").json()["last"]
    return client.post(P + "undo-close-year/", {"voucher": last and last["voucher"]}).status_code


def test_other_organizations_stay_out(year, other_org, as_user, admin):
    outsider = as_user(other_org.memberships.first().user)
    assert outsider.get(IS, YEAR).json()["profit"] == "0.00"
    seen = outsider.get(P + "year-end/").json()
    assert (seen["ends"], seen["profit"], seen["accounts"]) == ([], "0.00", [])
    assert close(outsider, year).status_code == 400
    close(admin, year)
    theirs = Books(other_org)
    make(outsider, theirs, post=True)  # our lock is not theirs
    closing = Voucher.objects.get(is_closing=True).pk
    assert outsider.post(P + "undo-close-year/", {"voucher": closing}).status_code == 400


def test_statement_pdfs(year, admin):
    page, = text_of(admin.get(IS + "pdf/", YEAR))
    for part in ("Income statement", "1 Jan 2026 to 31 Dec 2026", "Total expenses", "Net profit", "380.00"):
        assert part in page
    page, = text_of(admin.get(BS + "pdf/", {"as_of": "2026-12-31"}))
    for part in ("Total assets", "Profit not closed yet", "Total liabilities and equity"):
        assert part in page
    assert page.count("1,500.00") == 3  # the group and both final totals
    page, = text_of(admin.get(IS + "pdf/", {"start": "2026-03-01", "end": "2026-03-31"}))
    assert "Net loss" in page and "-120.00" in page


@pytest.mark.skipif(connection.vendor == "sqlite", reason="SQLite has no row locks")
@pytest.mark.django_db(transaction=True)
def test_a_year_closes_only_once(year, admin, as_user, org):
    clients = [as_user(org.memberships.first().user) for _ in range(6)]

    def attempt(client):
        try:
            return close(client, year).status_code
        finally:
            connections.close_all()

    with ThreadPoolExecutor(6) as pool:
        assert sorted(pool.map(attempt, clients)) == [201] + [400] * 5
