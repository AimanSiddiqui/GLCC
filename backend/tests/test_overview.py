from datetime import date
from decimal import Decimal

import pytest
from django.core.management import CommandError, call_command

from access.models import Organization, User
from ledger.demo import fill_books
from ledger.models import FiscalPeriod, Voucher
from ledger.reports import balance_sheet, income_statement, months_until, overview

from .test_vouchers import books, make  # noqa: F401
from .test_year_end import close, year  # noqa: F401

URL = "/api/reports/overview/"


def test_overview(year, admin):  # noqa: F811
    r = admin.get(URL, {"as_of": "2026-12-31"}).json()
    months = {m["month"]: (m["income"], m["expense"]) for m in r["months"]}
    assert len(months) == 12 and list(months)[0] == "2026-01-01"
    assert (months["2026-02-01"], months["2026-03-01"]) == (("500.00", "0.00"), ("0.00", "120.00"))
    assert (r["income"], r["expense"], r["profit"], r["assets"]) == (
        "500.00", "120.00", "380.00", "1500.00")
    assert [(x["name"], x["amount"]) for x in r["top_expenses"]] == [("Rent", "120.00")]
    # Closing the year changes none of it.
    close(admin, year)
    assert admin.get(URL, {"as_of": "2026-12-31"}).json() == r
    # Later months move the window along.
    later = admin.get(URL, {"as_of": "2027-02-15"}).json()
    assert (later["start"], later["income"], later["expense"]) == ("2026-03-01", "0.00", "120.00")


def test_months_cross_the_year():
    assert months_until(date(2026, 3, 31), 4) == [
        date(2025, 12, 1), date(2026, 1, 1), date(2026, 2, 1), date(2026, 3, 1)]


def test_other_organizations_stay_out(year, other_org, as_user):  # noqa: F811
    outsider = as_user(other_org.memberships.first().user)
    r = outsider.get(URL, {"as_of": "2026-12-31"}).json()
    assert (r["income"], r["assets"], r["top_expenses"]) == ("0.00", "0.00", [])


def test_overview_needs_the_reports_permission(org, add_member, as_user):
    client = as_user(add_member(org, "entry@x.test", "Data Entry").user)
    assert client.get(URL, {"as_of": "2026-12-31"}).status_code == 403


@pytest.mark.parametrize("today", [date(2026, 1, 1), date(2028, 2, 29), date(2026, 12, 31)])
def test_demo_books_add_up_on_any_day(org, today):
    fill_books(org, org.memberships.get().user, today)
    for day in (date(today.year - 1, 6, 30), date(today.year - 1, 12, 31), today):
        sheet = balance_sheet(org, day)
        assert sheet["assets"] == sheet["funding"] > 0
        # Nothing a reader would stumble over, such as less than no cash.
        assert all(r["amount"] > 0 or r["code"] == "1220" for r in sheet["sections"][0]["rows"])
    before = income_statement(org, date(today.year - 1, 1, 1), date(today.year - 1, 12, 31))
    assert before["profit"] > Decimal(10000)
    assert overview(org, today)["profit"] > 0
    assert not Voucher.objects.filter(date__gt=today).exists()
    assert Voucher.objects.filter(status="draft").count() == 2


def test_seed_demo(db, monkeypatch):
    # Early in the year there is less to post, which keeps this test short.
    monkeypatch.setattr("django.utils.timezone.localdate", lambda: date(2026, 1, 1))
    with pytest.raises(CommandError, match="--password"):
        call_command("seed_demo")
    with monkeypatch.context() as patch:
        patch.setattr("ledger.management.commands.seed_demo.fill_books", lambda *given: None)
        call_command("seed_demo", password="another-long-one")
    assert User.objects.get(email="viewer@example.com").check_password("another-long-one")
    # An older demo without vouchers is filled in, with its users left alone.
    call_command("seed_demo", password="changed")
    assert Voucher.objects.count() > 100 and Organization.objects.count() == 1
    assert User.objects.get(email="viewer@example.com").check_password("another-long-one")
    with pytest.raises(CommandError, match="already there"):
        call_command("seed_demo", password="another-long-one")


def test_health(client, db):
    assert client.get("/api/health/").json() == {"ok": True}
