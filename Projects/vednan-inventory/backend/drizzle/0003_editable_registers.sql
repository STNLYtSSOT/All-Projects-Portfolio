-- Entries can be corrected after they are saved or received. The totals still have
-- to hold when the correction is finished, so they are checked at commit instead of
-- the row being frozen. Voided entries stay frozen, and the audit log keeps the old
-- and new values. The stock ledger is untouched: corrections are new movements.
CREATE OR REPLACE FUNCTION vednan_guard_invoice() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  line_sum numeric(14,2);
  line_count integer;
BEGIN
  IF OLD.status = 'voided' THEN
    RAISE EXCEPTION 'INVALID_STATE: voided invoices cannot be changed' USING ERRCODE = 'check_violation';
  END IF;

  IF OLD.status = 'received' AND NEW.status = 'draft' THEN
    RAISE EXCEPTION 'INVALID_STATE: a received invoice cannot go back to draft' USING ERRCODE = 'check_violation';
  END IF;

  IF OLD.status = 'received' AND NEW.register IS DISTINCT FROM OLD.register THEN
    RAISE EXCEPTION 'INVALID_STATE: an entry cannot move to another register' USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.status = 'received' AND OLD.status = 'draft' THEN
    SELECT coalesce(sum(line_total), 0), count(*) INTO line_sum, line_count
      FROM invoice_lines WHERE invoice_id = NEW.id;
    IF line_count = 0 AND NOT NEW.is_historical THEN
      RAISE EXCEPTION 'INVALID_STATE: an invoice needs at least one line' USING ERRCODE = 'check_violation';
    END IF;
    IF line_count > 0 AND (NEW.subtotal <> line_sum OR NEW.total <> line_sum) THEN
      RAISE EXCEPTION 'INVALID_STATE: invoice total % does not equal its lines %', NEW.total, line_sum
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
-- Lines can change until their invoice is voided.
CREATE OR REPLACE FUNCTION vednan_guard_invoice_lines() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  inv_status invoice_status;
BEGIN
  SELECT status INTO inv_status FROM invoices
    WHERE id = coalesce(NEW.invoice_id, OLD.invoice_id);
  IF inv_status = 'voided' THEN
    RAISE EXCEPTION 'INVALID_STATE: lines of a voided invoice cannot be changed'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN coalesce(NEW, OLD);
END;
$$;
--> statement-breakpoint
-- At commit: a received invoice equals its lines, and is not paid more than its total.
CREATE OR REPLACE FUNCTION vednan_check_received() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  inv invoices%ROWTYPE;
  inv_id uuid;
  line_sum numeric(14,2);
  line_count integer;
  paid numeric(14,2);
BEGIN
  IF TG_TABLE_NAME = 'invoices' THEN
    inv_id := NEW.id;
  ELSIF TG_OP = 'DELETE' THEN
    inv_id := OLD.invoice_id;
  ELSE
    inv_id := NEW.invoice_id;
  END IF;
  SELECT * INTO inv FROM invoices WHERE id = inv_id;
  IF NOT FOUND OR inv.status <> 'received' THEN
    RETURN NULL;
  END IF;
  SELECT coalesce(sum(line_total), 0), count(*) INTO line_sum, line_count
    FROM invoice_lines WHERE invoice_id = inv_id;
  IF line_count = 0 AND NOT inv.is_historical THEN
    RAISE EXCEPTION 'INVALID_STATE: an invoice needs at least one line' USING ERRCODE = 'check_violation';
  END IF;
  IF line_count > 0 AND (inv.subtotal <> line_sum OR inv.total <> line_sum) THEN
    RAISE EXCEPTION 'INVALID_STATE: invoice total % does not equal its lines %', inv.total, line_sum
      USING ERRCODE = 'check_violation';
  END IF;
  SELECT coalesce(sum(amount), 0) INTO paid FROM payments
    WHERE invoice_id = inv_id AND status IN ('pending', 'cleared');
  IF paid > inv.total THEN
    RAISE EXCEPTION 'INVALID_STATE: payments % exceed invoice total %', paid, inv.total
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER invoices_check_received
  AFTER UPDATE ON invoices
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION vednan_check_received();
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER invoice_lines_check_received
  AFTER INSERT OR UPDATE OR DELETE ON invoice_lines
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION vednan_check_received();
