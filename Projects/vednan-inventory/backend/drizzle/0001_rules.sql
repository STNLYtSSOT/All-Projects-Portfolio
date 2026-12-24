-- Rules that protect the books, enforced by Postgres itself so no bug or bad
-- request can break them. Error messages start with a code the API maps to
-- its own error codes (INSUFFICIENT_STOCK, INVALID_STATE, APPEND_ONLY).

-- 1. The stock ledger and the audit log are append-only, even for Admin.
CREATE OR REPLACE FUNCTION vednan_reject_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'APPEND_ONLY: % rows cannot be changed or deleted', TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER stock_movements_append_only
  BEFORE UPDATE OR DELETE ON stock_movements
  FOR EACH ROW EXECUTE FUNCTION vednan_reject_change();
--> statement-breakpoint
CREATE TRIGGER stock_movements_no_truncate
  BEFORE TRUNCATE ON stock_movements
  FOR EACH STATEMENT EXECUTE FUNCTION vednan_reject_change();
--> statement-breakpoint
CREATE TRIGGER audit_log_append_only
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION vednan_reject_change();
--> statement-breakpoint
CREATE TRIGGER audit_log_no_truncate
  BEFORE TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION vednan_reject_change();
--> statement-breakpoint

-- 2. Every movement updates stock_levels; no batch may go below zero at a location.
CREATE OR REPLACE FUNCTION vednan_apply_movement() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  batch_product uuid;
  current_qty integer;
BEGIN
  SELECT product_id INTO batch_product FROM batches WHERE id = NEW.batch_id;
  IF batch_product IS DISTINCT FROM NEW.product_id THEN
    RAISE EXCEPTION 'INVALID_STATE: movement product does not match batch product'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT on_hand INTO current_qty FROM stock_levels
    WHERE batch_id = NEW.batch_id AND location_id = NEW.location_id
    FOR UPDATE;

  IF coalesce(current_qty, 0) + NEW.qty < 0 THEN
    RAISE EXCEPTION 'INSUFFICIENT_STOCK: batch % has % at this location, movement needs %',
      NEW.batch_id, coalesce(current_qty, 0), -NEW.qty
      USING ERRCODE = 'check_violation';
  END IF;

  -- Update when the row exists; ON CONFLICT would check the raw negative qty first.
  IF current_qty IS NULL THEN
    INSERT INTO stock_levels (batch_id, location_id, product_id, on_hand, updated_at)
      VALUES (NEW.batch_id, NEW.location_id, NEW.product_id, NEW.qty, now());
  ELSE
    UPDATE stock_levels SET on_hand = on_hand + NEW.qty, updated_at = now()
      WHERE batch_id = NEW.batch_id AND location_id = NEW.location_id;
  END IF;

  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER stock_movements_apply
  BEFORE INSERT ON stock_movements
  FOR EACH ROW EXECUTE FUNCTION vednan_apply_movement();
--> statement-breakpoint

-- 3. Invoices: totals must equal their lines when received; received invoices are
--    frozen except for voiding; voided invoices are frozen completely.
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

  IF OLD.status = 'received' AND NEW.status = 'received' AND (
       NEW.total IS DISTINCT FROM OLD.total OR NEW.subtotal IS DISTINCT FROM OLD.subtotal
    OR NEW.supplier_id IS DISTINCT FROM OLD.supplier_id OR NEW.register IS DISTINCT FROM OLD.register
    OR NEW.invoice_date IS DISTINCT FROM OLD.invoice_date OR NEW.invoice_no IS DISTINCT FROM OLD.invoice_no
  ) THEN
    RAISE EXCEPTION 'INVALID_STATE: received invoices can only be voided, not edited'
      USING ERRCODE = 'check_violation';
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
CREATE TRIGGER invoices_guard
  BEFORE UPDATE ON invoices
  FOR EACH ROW EXECUTE FUNCTION vednan_guard_invoice();
--> statement-breakpoint

-- Lines can only change while their invoice is a draft.
CREATE OR REPLACE FUNCTION vednan_guard_invoice_lines() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  inv_status invoice_status;
BEGIN
  SELECT status INTO inv_status FROM invoices
    WHERE id = coalesce(NEW.invoice_id, OLD.invoice_id);
  -- During a cascade delete of a draft the parent may already be gone.
  IF inv_status IS NOT NULL AND inv_status <> 'draft' THEN
    RAISE EXCEPTION 'INVALID_STATE: lines of a % invoice cannot be changed', inv_status
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN coalesce(NEW, OLD);
END;
$$;
--> statement-breakpoint
CREATE TRIGGER invoice_lines_guard
  BEFORE INSERT OR UPDATE OR DELETE ON invoice_lines
  FOR EACH ROW EXECUTE FUNCTION vednan_guard_invoice_lines();
--> statement-breakpoint

-- 4. Payments: never on a voided invoice, and live payments never exceed the total.
CREATE OR REPLACE FUNCTION vednan_guard_payment() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  inv_total numeric(14,2);
  inv_status invoice_status;
  paid numeric(14,2);
BEGIN
  SELECT total, status INTO inv_total, inv_status FROM invoices WHERE id = NEW.invoice_id FOR UPDATE;
  IF inv_status = 'voided' AND NEW.status NOT IN ('voided', 'bounced') THEN
    RAISE EXCEPTION 'INVALID_STATE: cannot pay a voided invoice' USING ERRCODE = 'check_violation';
  END IF;
  SELECT coalesce(sum(amount), 0) INTO paid FROM payments
    WHERE invoice_id = NEW.invoice_id AND status IN ('pending', 'cleared');
  IF paid > inv_total THEN
    RAISE EXCEPTION 'INVALID_STATE: payments % exceed invoice total %', paid, inv_total
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER payments_guard
  AFTER INSERT OR UPDATE ON payments
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION vednan_guard_payment();
--> statement-breakpoint

-- Payments are never deleted; mistakes are voided with a reason.
CREATE TRIGGER payments_no_delete
  BEFORE DELETE ON payments
  FOR EACH ROW EXECUTE FUNCTION vednan_reject_change();
