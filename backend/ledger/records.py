"""The rules for the accounts, voucher types and fiscal periods that vouchers rely on.

Callers hold the organization lock.
"""

from common.errors import RuleError
from common.rules import check_unique, store

from .models import FiscalPeriod
from .services import last_closing, long_date


def save_voucher_type(kind, data):
    if "code" in data:
        posted = kind.pk and kind.vouchers.exclude(number=None)
        if posted and data["code"] != kind.code and posted.exists():
            raise RuleError(code="Posted vouchers already use this code.")
        check_unique(kind, "code", data["code"], "Another voucher type already uses this code.")
    return store(kind, data)


def delete_voucher_type(kind):
    if kind.vouchers.exists():
        raise RuleError("Vouchers use this type, so it can't be deleted.")
    kind.delete()


def is_inside(node, account):
    while node:
        if node.pk == account.pk:
            return True
        node = node.parent
    return False


def save_account(account, data):
    if "code" in data:
        check_unique(account, "code", data["code"], "Another account already uses this code.")

    def value(field):
        return data.get(field, getattr(account, field))

    parent, type_ = value("parent"), value("type")
    postable, active = value("is_postable"), value("is_active")
    errors = {}
    if parent:
        if parent.is_postable:
            errors["parent"] = "Choose a group. This account takes entries itself."
        elif account.pk and is_inside(parent, account):
            errors["parent"] = "An account can't sit inside itself."
        elif parent.type != type_:
            errors["type"] = f"Accounts in this group must have the type {parent.type}."
        elif active and not parent.is_active:
            errors["is_active"] = "Its group is switched off. Switch the group on first."
    if account.pk:
        children = account.children.all()
        if postable and children.exists():
            errors["is_postable"] = "This group has accounts in it, so it can't take entries."
        if type_ != account.type and children.exists():
            errors["type"] = "This group has accounts in it, so its type can't change."
        if not active and children.filter(is_active=True).exists():
            errors["is_active"] = "Switch off the accounts in this group first."
        if account.lines.exists():
            if not postable:
                errors["is_postable"] = "This account has entries, so it can't be a group."
            if type_ != account.type:
                errors["type"] = "This account has entries, so its type can't change."
    if errors:
        raise RuleError(**errors)
    return store(account, data)


def delete_account(account):
    if account.children.exists():
        raise RuleError("Move or delete the accounts in this group first.")
    if account.lines.exists():
        raise RuleError("This account has entries. Switch it off instead.")
    account.delete()


def save_period(period, data):
    start, end = data.get("start", period.start), data.get("end", period.end)
    if end < start:
        raise RuleError(end="The end can't be before the start.")
    if period.pk and (start, end) != (period.start, period.end):
        if period.is_closed:
            raise RuleError(start="Reopen the period first.")
        if period.posted_vouchers().exists():
            raise RuleError(
                start="Vouchers are posted in this period, so its dates can't change."
            )
    clash = FiscalPeriod.objects.filter(
        organization=period.organization, start__lte=end, end__gte=start
    ).exclude(pk=period.pk).first()
    if clash:
        raise RuleError(start=f"These dates overlap {clash.name}.")
    return store(period, data)


def delete_period(period):
    if period.is_closed:
        raise RuleError("Reopen the period first.")
    if period.posted_vouchers().exists():
        raise RuleError("Vouchers are posted in this period.")
    period.delete()


def switch_period(period, closed):
    """Closes or reopens it. Returns whether that changed anything."""
    last = None if closed else last_closing(period.organization)
    if last and period.start <= last.date:
        raise RuleError(
            f"The books are closed up to {long_date(last.date)}. Undo the year-end closing first."
        )
    if closed and (drafts := period.draft_vouchers().count()):
        raise RuleError(f"Post or delete the drafts dated in this period first ({drafts}).")
    if period.is_closed == closed:
        return False
    store(period, {"is_closed": closed})
    return True
