"""The database itself keeps the books straight, whatever program writes to it.

A voucher starts as a draft. It can only be marked as posted while its lines balance, and from
then on neither it nor its lines can change. The services check the same and explain it better,
so a user should never see these errors.
"""

from django.db import migrations

GUARDS = """
CREATE FUNCTION ledger_guard_voucher() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    found record;
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.status = 'posted' THEN
            RAISE EXCEPTION 'A voucher starts as a draft.' USING ERRCODE = 'check_violation';
        END IF;
        RETURN NEW;
    END IF;
    IF OLD.status = 'posted' THEN
        RAISE EXCEPTION 'Voucher % is posted and can''t change.', OLD.number
            USING ERRCODE = 'check_violation';
    END IF;
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    IF NEW.status = 'posted' THEN
        SELECT count(*) AS lines, coalesce(sum(debit) - sum(credit), 0) AS difference,
               count(*) FILTER (WHERE account_id IS NULL OR debit + credit = 0) AS unfinished
          INTO found FROM ledger_voucherline WHERE voucher_id = NEW.id;
        IF found.lines < 2 OR found.unfinished > 0 OR found.difference <> 0 THEN
            RAISE EXCEPTION 'Voucher % is unfinished or doesn''t balance.', NEW.number
                USING ERRCODE = 'check_violation';
        END IF;
    END IF;
    RETURN NEW;
END $$;

CREATE FUNCTION ledger_guard_line() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
    parent_status text;
    parent_id bigint;
BEGIN
    FOREACH parent_id IN ARRAY CASE TG_OP
        WHEN 'INSERT' THEN ARRAY[NEW.voucher_id]
        WHEN 'DELETE' THEN ARRAY[OLD.voucher_id]
        ELSE ARRAY[OLD.voucher_id, NEW.voucher_id]
    END LOOP
        -- The lock makes a line and a posting at the same moment wait for each other.
        SELECT status INTO parent_status FROM ledger_voucher WHERE id = parent_id FOR SHARE;
        IF parent_status = 'posted' THEN
            RAISE EXCEPTION 'The lines of a posted voucher can''t change.'
                USING ERRCODE = 'check_violation';
        END IF;
    END LOOP;
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

CREATE TRIGGER ledger_guard_voucher BEFORE INSERT OR UPDATE OR DELETE ON ledger_voucher
    FOR EACH ROW EXECUTE FUNCTION ledger_guard_voucher();
CREATE TRIGGER ledger_guard_line BEFORE INSERT OR UPDATE OR DELETE ON ledger_voucherline
    FOR EACH ROW EXECUTE FUNCTION ledger_guard_line();
"""

REMOVE = """
DROP TRIGGER ledger_guard_line ON ledger_voucherline;
DROP TRIGGER ledger_guard_voucher ON ledger_voucher;
DROP FUNCTION ledger_guard_line();
DROP FUNCTION ledger_guard_voucher();
"""


class Migration(migrations.Migration):
    dependencies = [("ledger", "0003_year_end_closing")]
    operations = [migrations.RunSQL(GUARDS, REMOVE)]
