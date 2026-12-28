"""The database and the services hold on their own, without the API in front of them."""

from concurrent.futures import ThreadPoolExecutor
from threading import Event

import pytest
from django.db import IntegrityError, connections, transaction

from access import services as access
from access.models import Membership, Role, User
from audit.models import AuditLog
from common.errors import Conflict, NotAllowed, RuleError
from ledger import records, services
from ledger.models import Account, Voucher, VoucherLine

from .conftest import PASSWORD
from .test_vouchers import Books, books  # noqa: F401


def draft(books, *lines):  # noqa: F811
    lines = lines or (("5120", 100, 0), ("1120", 0, 100))
    return services.create_draft(
        books.org, User.objects.first(),
        [{"account": code and books.acc[code], "debit": d, "credit": c} for code, d, c in lines],
        type=books.kind["PV"], date="2026-03-15",
    )


def refused(work, message):
    with pytest.raises(IntegrityError, match=message), transaction.atomic():
        work()


@pytest.mark.parametrize("lines", [
    [("5120", 100, 0), ("1120", 0, 99)], [("5120", 0, 0), ("1120", 0, 0)],
    [(None, 5, 0), ("1120", 0, 5)], [("5120", 5, 0)],
])
def test_database_refuses_to_post_a_bad_voucher(books, lines):  # noqa: F811
    v = draft(books, *lines)
    refused(lambda: services.mark_posted(v, v.created_by), "doesn't balance")


def test_database_locks_posted_vouchers(books):  # noqa: F811
    v, other = draft(books), draft(books)
    services.post_voucher(v, v.created_by)
    mine, line = Voucher.objects.filter(pk=v.pk), v.lines.first()
    extra = {"position": 9, "account": line.account, "debit": 5}
    for work in (
        lambda: mine.update(note="x"), lambda: mine.update(status="draft", number=None),
        lambda: mine._raw_delete(mine.db),
    ):
        refused(work, "is posted")
    for work in (
        lambda: v.lines.update(debit=7), lambda: v.lines.all().delete(),
        lambda: VoucherLine.objects.create(voucher=v, **extra),
        lambda: other.lines.filter(position=1).update(voucher=v, position=9),
        lambda: v.lines.filter(position=1).update(voucher=other, position=9),
    ):
        refused(work, "lines of a posted voucher")
    refused(lambda: Voucher.objects.create(
        organization=books.org, type=v.type, date=v.date, created_by=v.created_by,
        status="posted", number="PV-9999"), "starts as a draft")
    services.delete_draft(other)
    assert Voucher.objects.get().lines.count() == 2


@pytest.mark.django_db(transaction=True)
def test_a_line_added_while_someone_posts(org):
    """Without the lock on the voucher, both would succeed and the books would not balance."""
    books = Books(org)
    v = draft(books)
    added, go_on = Event(), Event()

    def add_line():
        try:
            with transaction.atomic():
                VoucherLine.objects.create(voucher=v, position=9, account=books.acc["5120"], debit=5)
                added.set()
                go_on.wait(10)
        finally:
            connections.close_all()

    def post():
        try:
            added.wait(10)
            go_on_soon.submit(lambda: (Event().wait(0.5), go_on.set()))
            services.mark_posted(Voucher.objects.get(pk=v.pk), v.created_by)
        finally:
            connections.close_all()

    with ThreadPoolExecutor(1) as go_on_soon, ThreadPoolExecutor(2) as pool:
        line, posting = pool.submit(add_line), pool.submit(post)
        line.result()
        with pytest.raises(IntegrityError, match="doesn't balance"):
            posting.result()
    assert Voucher.objects.get().status == "draft"


def test_database_locks_the_audit_log(books, admin):  # noqa: F811
    admin.post("/api/departments/", {"code": "X", "name": "X"})
    refused(lambda: AuditLog.objects.update(action="x"), "Audit entries")
    refused(lambda: AuditLog.objects.all().delete(), "Audit entries")


def test_access_rules_hold_without_the_api(org, add_member):
    boss = org.memberships.get()
    clerk = add_member(org, "clerk@acme.test", "Data Entry")
    with pytest.raises(NotAllowed):
        access.create_role(clerk, "Mighty", {("users", "write")})
    with pytest.raises(NotAllowed):
        access.add_member(clerk, "new@acme.test", "New", PASSWORD, boss.role)
    with pytest.raises(RuleError, match="own role"):
        access.change_member(clerk, clerk, role=boss.role)
    with pytest.raises(NotAllowed):
        access.reset_password(clerk, boss, "a-fresh-long-password")
    with pytest.raises(RuleError, match="built-in Admin"):
        access.delete_role(boss, boss.role)
    with pytest.raises(RuleError, match="remove yourself"):
        access.remove_member(boss, boss)
    # Another person with full access, who is not in the Admin role.
    twin = Role.objects.create(organization=org, name="Twin")
    twin.set_permissions(boss.role.permission_set())
    other = add_member(org, "twin@acme.test", twin)
    for work in (lambda: access.remove_member(other, boss),
                 lambda: access.change_member(other, boss, is_active=False),
                 lambda: access.change_member(other, boss, role=twin)):
        with pytest.raises(RuleError, match="needs an active Admin"):
            work()
    with pytest.raises(RuleError) as e:
        access.add_member(boss, "ADMIN@acme.test", "Again", PASSWORD, twin)
    assert "email" in e.value.errors
    assert Membership.objects.count() == 3


def test_ledger_rules_hold_without_the_api(books):  # noqa: F811
    v = draft(books)
    with pytest.raises(Conflict):
        services.change_draft(v, 7, note="x")
    services.post_voucher(v, v.created_by)
    with pytest.raises(RuleError, match="only be reversed"):
        services.change_draft(v, v.version, note="x")
    with pytest.raises(RuleError, match="only be reversed"):
        services.delete_draft(v)
    rent = Account.objects.get(code="5120")
    with pytest.raises(RuleError, match="has entries"):
        records.delete_account(rent)
    with pytest.raises(RuleError) as e:
        records.save_account(rent, {"parent": books.acc["1000"]})
    assert "type" in e.value.errors
