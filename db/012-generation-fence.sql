-- A format marker alone admits ciphertext from retired keys. Check the
-- actual stored row (including ON CONFLICT updates) under the caller's RLS.
CREATE FUNCTION crm.check_generation() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE
  header bytea;
  fields bytea[];
  value bytea;
BEGIN
  -- A transaction-wide snapshot taken before rotation could see a retired
  -- key as active on its first insert. Require fresh statement snapshots.
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE feature_not_supported USING MESSAGE='Protected writes require READ COMMITTED';
  END IF;
  CASE TG_TABLE_NAME
    WHEN 'contact' THEN
      fields := ARRAY[NEW.name_enc, NEW.email_enc, NEW.phone_enc, NEW.company_enc,
        NEW.owner_enc, NEW.source_enc, NEW.notes_enc, NEW.email_index];
    WHEN 'opportunity' THEN fields := ARRAY[NEW.title_enc];
    WHEN 'integration' THEN fields := ARRAY[NEW.config_enc, NEW.credentials_enc];
    WHEN 'runway_render' THEN fields := ARRAY[NEW.task_enc];
    WHEN 'support_grant' THEN fields := ARRAY[NEW.reason_enc];
  END CASE;
  SELECT decode('02','hex') || int4send(generation) INTO header
    FROM crm.workspace_key
    WHERE workspace_id=NEW.workspace_id AND purpose=TG_ARGV[0] AND status='active';
  FOREACH value IN ARRAY fields LOOP
    IF value IS NOT NULL AND (header IS NULL OR length(value)<33 OR
      substring(value FROM 1 FOR 5)<>header) THEN
      RAISE check_violation USING MESSAGE='Invalid workspace key generation';
    END IF;
  END LOOP;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION crm.check_generation() FROM PUBLIC;

CREATE TRIGGER active_generation AFTER INSERT OR UPDATE ON crm.contact
 FOR EACH ROW EXECUTE FUNCTION crm.check_generation('records');
CREATE TRIGGER active_generation AFTER INSERT OR UPDATE ON crm.opportunity
 FOR EACH ROW EXECUTE FUNCTION crm.check_generation('records');
CREATE TRIGGER active_generation AFTER INSERT OR UPDATE ON crm.integration
 FOR EACH ROW EXECUTE FUNCTION crm.check_generation('integration');
CREATE TRIGGER active_generation AFTER INSERT OR UPDATE ON crm.runway_render
 FOR EACH ROW EXECUTE FUNCTION crm.check_generation('integration');
CREATE TRIGGER active_generation AFTER INSERT OR UPDATE OF reason_enc,workspace_id ON iam.support_grant
 FOR EACH ROW EXECUTE FUNCTION crm.check_generation('support');
