from decimal import Decimal
from io import BytesIO

import pytest
from fontTools.ttLib import TTFont
from pypdf import PdfReader

from access.models import Role
from ledger import report_views
from ledger.pdf import FONTS

from .test_vouchers import URL, Books, books, make  # noqa: F401

TB, GL, CHART = (f"/api/reports/{n}/" for n in ("trial-balance", "general-ledger", "chart"))
YEAR = {"start": "2026-01-01", "end": "2026-12-31"}


def text_of(response):
    assert response.status_code == 200, response.content
    assert response["Content-Type"] == "application/pdf"
    pages = PdfReader(BytesIO(response.content)).pages
    return [p.extract_text() for p in pages]


@pytest.fixture
def trade(books, admin):  # noqa: F811
    """Capital in January, rent in February and March, one reversed, and a draft."""
    capital = [books.line("1120", "1000.00"), books.line("3110", credit="1000.00")]
    make(admin, books, date="2026-01-05", lines=capital, note="Capital", post=True)
    make(admin, books, date="2026-02-10", amount="100.10", post=True)
    wrong = make(admin, books, date="2026-03-10", amount="55.00", post=True)
    admin.post(f"{URL}{wrong['id']}/reverse/", {"date": "2026-04-01"})
    make(admin, books, date="2026-02-11", amount="999.00")
    return books


def test_trial_balance(trade, admin):
    r = admin.get(TB, {"as_of": "2026-12-31"}).json()
    assert [(x["code"], x["debit"], x["credit"]) for x in r["rows"]] == [
        ("1120", "899.90", "0.00"), ("3110", "0.00", "1000.00"), ("5120", "100.10", "0.00"),
    ]
    assert Decimal(r["debit"]) == Decimal(r["credit"]) == Decimal("1000.00")


@pytest.mark.parametrize("as_of,total,count", [
    ("2026-01-04", "0", 0), ("2026-01-05", "1000", 2), ("2026-03-31", "1000", 3),
])
def test_trial_balance_stops_at_its_date(trade, admin, as_of, total, count):
    r = admin.get(TB, {"as_of": as_of}).json()
    assert (Decimal(r["debit"]), Decimal(r["credit"]), len(r["rows"])) == (Decimal(total),) * 2 + (count,)


def ledger(client, books, code, **more):  # noqa: F811
    r = client.get(GL, {"account": books.acc[code].pk, **YEAR, **more})
    assert r.status_code == 200, r.json()
    return r.json()


def test_general_ledger_runs_a_balance(trade, admin):
    r = ledger(admin, trade, "1120", start="2026-02-01")
    assert [Decimal(r[k]) for k in ("opening", "debit", "credit", "closing")] == [
        Decimal(x) for x in ("1000.00", "55.00", "155.10", "899.90")]
    assert [(x["number"], Decimal(x["balance"])) for x in r["rows"]] == [
        ("PV-0002", Decimal("899.90")), ("PV-0003", Decimal("844.90")), ("PV-0004", Decimal("899.90"))]
    assert r["rows"][0]["description"] == "Rent"  # falls back to the voucher's note


def test_pages_continue_the_balance(trade, admin):
    whole = ledger(admin, trade, "1120")
    parts = [ledger(admin, trade, "1120", page=n, page_size=1) for n in (1, 2, 3, 4)]
    assert [p["rows"][0] for p in parts] == whole["rows"]
    assert {(p["count"], str(p["closing"])) for p in parts} == {(4, str(whole["closing"]))}
    assert ledger(admin, trade, "1120", page=9)["rows"] == []


def test_ledger_and_trial_balance_agree(trade, admin):
    for row in admin.get(TB, {"as_of": "2026-12-31"}).json()["rows"]:
        closing = Decimal(ledger(admin, trade, row["code"])["closing"])
        assert closing == Decimal(row["debit"]) - Decimal(row["credit"])


def test_bad_questions(trade, other_org, admin):
    mine = trade.acc["1120"].pk
    theirs = Books(other_org).acc["1120"].pk
    assert "as_of" in admin.get(TB).json()
    assert "as_of" in admin.get(TB + "pdf/", {"as_of": "soon"}).json()
    assert "account" in admin.get(GL, {**YEAR, "account": theirs}).json()
    assert "account" in admin.get(GL + "pdf/", {**YEAR, "account": theirs}).json()
    assert "end" in admin.get(GL, {"account": mine, "start": "2026-02-01", "end": "2026-01-01"}).json()


def test_other_organizations_stay_out(trade, other_org, as_user):
    rival = as_user(other_org.memberships.get().user)
    assert rival.get(TB, {"as_of": "2026-12-31"}).json()["rows"] == []
    assert rival.get(CHART).json() == []


def test_reports_need_their_own_permission(trade, org, add_member, as_user):
    for name, permissions, code in (("A", {("vouchers", "read")}, 403), ("B", {("reports", "read")}, 200)):
        role = Role.objects.create(organization=org, name=name)
        role.set_permissions(permissions)
        c = as_user(add_member(org, f"{name}@acme.test", role).user)
        for tail in ("", "pdf/"):
            assert c.get(TB + tail, {"as_of": "2026-12-31"}).status_code == code
            assert c.get(GL + tail, {"account": trade.acc["1120"].pk, **YEAR}).status_code == code
            assert c.get(CHART + tail).status_code == code


def test_pdfs_hold_the_same_figures(trade, admin):
    page, = text_of(admin.get(TB + "pdf/", {"as_of": "2026-12-31"}))
    for part in ("Trial balance", "Acme", "31 Dec 2026", "USD", "899.90", "Page 1 of 1", "Ada Admin"):
        assert part in page
    assert page.count("1,000.00") == 3  # capital and both totals
    page, = text_of(admin.get(GL + "pdf/", {"account": trade.acc["1120"].pk, **YEAR}))
    for part in ("1120 Bank account", "Opening balance", "PV-0004", "844.90 Dr", "155.10"):
        assert part in page
    page, = text_of(admin.get(CHART + "pdf/"))
    assert "26 accounts" in page and "Accumulated depreciation" in page


def test_empty_pdfs(books, admin):  # noqa: F811
    assert "Total" in text_of(admin.get(TB + "pdf/", {"as_of": "2026-12-31"}))[0]
    page = text_of(admin.get(GL + "pdf/", {"account": books.acc["1120"].pk, **YEAR}))[0]
    assert "Opening balance" in page and "0.00" in page


def test_other_scripts_print(trade, org, admin):
    org.name = "شرکت Żółć Ελλάς"
    org.save()
    assert "Żółć Ελλάς" in text_of(admin.get(CHART + "pdf/"))[0]


def test_every_urdu_letter_prints(trade, org, admin):
    letters = "ابپتٹثجچحخدڈذرڑزژسشصضطظعغفقکگلمنںوؤہھءیئےۓآأۂۃ۔،؟؛۰۱۲۳۴۵۶۷۸۹"
    for name in ("NotoNaskhArabic.ttf", "NotoNaskhArabic-Bold.ttf"):
        assert set(map(ord, letters)) <= TTFont(FONTS / name).getBestCmap().keys()
    org.name = letters
    org.save()
    page = PdfReader(BytesIO(admin.get(CHART + "pdf/").content)).pages[0]
    assert any("Noto" in font["/BaseFont"] for font in page["/Resources"]["/Font"].values())


def test_long_reports_repeat_their_headings(trade, admin):
    note = "A long description that has to wrap onto a second line of the report "
    for _ in range(3):
        lines = [{**trade.line("1120", "1.00"), "description": note * 2} for _ in range(20)]
        make(admin, trade, lines=[*lines, trade.line("3110", credit="20.00")], post=True)
    pages = text_of(admin.get(GL + "pdf/", {"account": trade.acc["1120"].pk, **YEAR}))
    assert len(pages) > 1
    for n, page in enumerate(pages, 1):
        assert "General ledger" in page and "Voucher" in page and f"Page {n} of {len(pages)}" in page
    assert sum(p.count("1.00 ") + p.count("1.00\n") for p in pages) >= 60
    assert "Closing balance" in pages[-1]


def test_an_oversized_pdf_is_refused_not_cut(trade, admin, monkeypatch):
    monkeypatch.setattr(report_views, "PDF_LIMIT", 3)
    r = admin.get(GL + "pdf/", {"account": trade.acc["1120"].pk, **YEAR})
    assert r.status_code == 400 and "4 entries" in r.json()["detail"]
