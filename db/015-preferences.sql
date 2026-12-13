-- Only the rotation role can rewrite protected columns. Application writes append.
CREATE TABLE crm.preference_event (
  workspace_id text NOT NULL REFERENCES crm.workspace,
  id uuid NOT NULL,
  actor_id uuid NOT NULL REFERENCES iam.account,
  contact_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  kind text NOT NULL CHECK (kind IN ('grant','withdraw','suppress','resolve','erasure')),
  created_at timestamptz NOT NULL,
  point_index bytea CHECK (length(point_index)=37),
  payload_enc bytea NOT NULL,
  PRIMARY KEY(workspace_id,id),
  UNIQUE(workspace_id,revision),
  FOREIGN KEY(workspace_id,contact_id) REFERENCES crm.contact,
  CHECK ((kind='erasure')=(point_index IS NULL))
);
CREATE INDEX preference_by_contact ON crm.preference_event(workspace_id,contact_id,revision);
CREATE INDEX preference_by_point ON crm.preference_event(workspace_id,point_index,revision);
ALTER TABLE crm.preference_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.preference_event FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON crm.preference_event TO app_user;
CREATE POLICY preference_read ON crm.preference_event FOR SELECT TO app_user
 USING (crm.has_access(workspace_id,'admin'));
CREATE POLICY preference_append ON crm.preference_event FOR INSERT TO app_user
 WITH CHECK (crm.has_access(workspace_id,'admin') AND actor_id::text=current_setting('app.actor_id',true));

ALTER TABLE jobs.outbox DROP CONSTRAINT outbox_kind_check;
ALTER TABLE jobs.outbox ADD CONSTRAINT outbox_kind_check
 CHECK(kind IN ('contact.created','contact.updated','opportunity.stage_entered','preference.changed'));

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
    WHEN 'preference_event' THEN fields := ARRAY[NEW.point_index, NEW.payload_enc];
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
CREATE TRIGGER active_generation AFTER INSERT OR UPDATE ON crm.preference_event
 FOR EACH ROW EXECUTE FUNCTION crm.check_generation('records');
