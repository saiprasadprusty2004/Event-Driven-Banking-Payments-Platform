CREATE FUNCTION reject_ledger_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'ledger entries are immutable';
END;
$$;

CREATE TRIGGER ledger_entries_are_immutable
    BEFORE UPDATE OR DELETE ON ledger_entries
    FOR EACH ROW EXECUTE FUNCTION reject_ledger_mutation();

CREATE FUNCTION assert_transfer_ledger_balanced() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    posting_count INTEGER;
    debit_total NUMERIC(19,2);
    credit_total NUMERIC(19,2);
BEGIN
    SELECT COUNT(*),
           COALESCE(SUM(amount) FILTER (WHERE direction = 'DEBIT'), 0),
           COALESCE(SUM(amount) FILTER (WHERE direction = 'CREDIT'), 0)
      INTO posting_count, debit_total, credit_total
      FROM ledger_entries
     WHERE transfer_id = NEW.transfer_id;

    IF posting_count <> 2 OR debit_total <> credit_total THEN
        RAISE EXCEPTION 'transfer % must have exactly two balanced ledger entries', NEW.transfer_id;
    END IF;
    RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER transfer_ledger_must_balance
    AFTER INSERT ON ledger_entries
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION assert_transfer_ledger_balanced();
