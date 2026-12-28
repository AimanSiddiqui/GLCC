"""Audit entries can't be changed or deleted, not even by a program that skips the app."""

from django.db import migrations

GUARD = """
CREATE FUNCTION audit_guard_entry() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Audit entries can''t change.' USING ERRCODE = 'check_violation';
END $$;
CREATE TRIGGER audit_guard_entry BEFORE UPDATE OR DELETE ON audit_auditlog
    FOR EACH ROW EXECUTE FUNCTION audit_guard_entry();
"""
REMOVE = """
DROP TRIGGER audit_guard_entry ON audit_auditlog;
DROP FUNCTION audit_guard_entry();
"""


class Migration(migrations.Migration):
    dependencies = [("audit", "0001_initial")]
    operations = [migrations.RunSQL(GUARD, REMOVE)]
