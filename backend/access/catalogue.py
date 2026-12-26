"""Every module in the system and the actions that make sense for it."""

READ, WRITE, DELETE, POST = "read", "write", "delete", "post"
RWD = (READ, WRITE, DELETE)

MODULES = {
    "users": ("Users, roles, departments", RWD),
    "accounts": ("Chart of accounts", RWD),
    "voucher_types": ("Voucher types", RWD),
    "vouchers": ("Vouchers", (*RWD, POST)),
    "periods": ("Fiscal periods", (*RWD, POST)),
    "reports": ("Reports", (READ,)),
    "audit": ("Audit log", (READ,)),
}

ALL_PERMISSIONS = {(m, a) for m, (_, actions) in MODULES.items() for a in actions}

ADMIN = "Admin"
DEFAULT_ROLES = {
    ADMIN: ALL_PERMISSIONS,
    "Accountant": {
        ("accounts", READ), ("accounts", WRITE),
        ("voucher_types", READ), ("voucher_types", WRITE),
        ("vouchers", READ), ("vouchers", WRITE), ("vouchers", DELETE), ("vouchers", POST),
        ("periods", READ), ("periods", POST),
        ("reports", READ), ("audit", READ),
    },
    "Data Entry": {
        ("accounts", READ), ("voucher_types", READ),
        ("vouchers", READ), ("vouchers", WRITE), ("periods", READ),
    },
    "Viewer": {
        ("accounts", READ), ("voucher_types", READ), ("vouchers", READ),
        ("periods", READ), ("reports", READ),
    },
}
