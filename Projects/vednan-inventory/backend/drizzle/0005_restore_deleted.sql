-- A deleted (voided) entry can be restored. While it is deleted it stays frozen, and a
-- restore may only undo the deletion, never change the entry on the way back.
CREATE OR REPLACE FUNCTION vednan_guard_invoice() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  line_sum numeric(14,2);
  line_count integer;
BEGIN
  IF OLD.status = 'voided' THEN
    IF NEW.status = 'voided' THEN
      RAISE EXCEPTION 'INVALID_STATE: a deleted entry cannot be changed' USING ERRCODE = 'check_violation';
    END IF;
    IF (to_jsonb(NEW) - ARRAY['status', 'voided_at', 'voided_by', 'void_reason', 'updated_at'])
       IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status', 'voided_at', 'voided_by', 'void_reason', 'updated_at'])
       OR (NEW.status = 'received') IS DISTINCT FROM (OLD.received_at IS NOT NULL) THEN
      RAISE EXCEPTION 'INVALID_STATE: restoring an entry cannot change it' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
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
