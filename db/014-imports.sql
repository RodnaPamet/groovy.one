-- Only committed decisions go to disk. A source alias is claimed once.
CREATE TABLE crm.import_entry (
  workspace_id text NOT NULL REFERENCES crm.workspace,
  id uuid NOT NULL,
  actor_id uuid NOT NULL,
  batch_index bytea NOT NULL CHECK (length(batch_index)=37),
  ordinal integer NOT NULL CHECK (ordinal BETWEEN 1 AND 100),
  decision text NOT NULL CHECK (decision IN ('created','linked','rejected')),
  contact_id uuid,
  contact_version integer,
  alias_index bytea CHECK (length(alias_index)=37),
  receipt_enc bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(workspace_id,id),
  UNIQUE(workspace_id,batch_index,ordinal),
  UNIQUE(workspace_id,alias_index),
  FOREIGN KEY(workspace_id,contact_id) REFERENCES crm.contact,
  CHECK ((decision='rejected')=(contact_id IS NULL)),
  CHECK ((contact_id IS NULL)=(contact_version IS NULL)),
  CHECK (contact_id IS NOT NULL OR alias_index IS NULL)
);
ALTER TABLE crm.import_entry ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.import_entry FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON crm.import_entry TO app_user;
CREATE POLICY import_read ON crm.import_entry FOR SELECT TO app_user
 USING (crm.has_access(workspace_id,'admin'));
CREATE POLICY import_commit ON crm.import_entry FOR INSERT TO app_user
 WITH CHECK (crm.has_access(workspace_id,'admin') AND actor_id::text=current_setting('app.actor_id',true));

CREATE OR REPLACE FUNCTION crm.check_generation() RETURNS trigger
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
        NEW.owner_enc, NEW.source_enc, NEW.notes_enc, NEW.email_index, NEW.phone_index];
    WHEN 'import_entry' THEN fields := ARRAY[NEW.batch_index, NEW.alias_index, NEW.receipt_enc];
    WHEN 'company' THEN fields := ARRAY[NEW.name_enc];
    WHEN 'record_item' THEN fields := ARRAY[NEW.payload_enc, NEW.label_index, NEW.value_index];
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
CREATE TRIGGER active_generation AFTER INSERT OR UPDATE ON crm.import_entry
 FOR EACH ROW EXECUTE FUNCTION crm.check_generation('records');
