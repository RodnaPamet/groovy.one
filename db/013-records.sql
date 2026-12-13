-- Existing primary numbers remain encrypted. Shared numbers are not unique.
LOCK TABLE crm.contact, crm.workspace_key IN ACCESS EXCLUSIVE MODE;
ALTER TABLE crm.contact ADD COLUMN phone_index bytea CHECK (length(phone_index)=37);
CREATE INDEX contact_phone ON crm.contact(workspace_id,phone_index);
CREATE INDEX contact_page ON crm.contact(workspace_id,created_at DESC,id DESC);

CREATE TABLE crm.company (
  workspace_id text NOT NULL REFERENCES crm.workspace,
  id uuid NOT NULL,
  name_enc bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(workspace_id,id)
);
ALTER TABLE crm.company ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.company FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT ON crm.company TO app_user;
CREATE POLICY company_read ON crm.company FOR SELECT TO app_user
 USING (crm.has_access(workspace_id,'viewer'));
CREATE POLICY company_create ON crm.company FOR INSERT TO app_user
 WITH CHECK (crm.has_access(workspace_id,'editor'));

-- Immutable entries. A relationship points from a contact to a company.
-- Saved filters have no subject contact and belong only to their creator.
CREATE TABLE crm.record_item (
  workspace_id text NOT NULL REFERENCES crm.workspace,
  id uuid NOT NULL,
  actor_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('link','email','phone','field','tag','note','view')),
  contact_id uuid,
  company_id uuid,
  restricted boolean NOT NULL,
  payload_enc bytea NOT NULL,
  label_index bytea CHECK (length(label_index)=37),
  value_index bytea CHECK (length(value_index)=37),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(workspace_id,id),
  FOREIGN KEY(workspace_id,contact_id) REFERENCES crm.contact,
  FOREIGN KEY(workspace_id,company_id) REFERENCES crm.company,
  CHECK ((kind='view')=(contact_id IS NULL)),
  CHECK ((kind='link')=(company_id IS NOT NULL)),
  CHECK ((kind='field')=(label_index IS NOT NULL)),
  CHECK ((kind NOT IN ('note','view'))=(value_index IS NOT NULL)),
  CHECK (NOT restricted OR kind IN ('field','view'))
);
CREATE INDEX item_timeline ON crm.record_item(workspace_id,contact_id,created_at DESC);
CREATE INDEX item_search ON crm.record_item(workspace_id,kind,value_index,contact_id);
CREATE INDEX item_company ON crm.record_item(workspace_id,company_id,contact_id);
CREATE UNIQUE INDEX one_field ON crm.record_item(workspace_id,contact_id,restricted,label_index);
CREATE UNIQUE INDEX one_point ON crm.record_item(workspace_id,contact_id,kind,value_index)
 WHERE kind IN ('email','phone','tag');
CREATE UNIQUE INDEX one_link ON crm.record_item(workspace_id,contact_id,company_id,value_index);
ALTER TABLE crm.record_item ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.record_item FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON crm.record_item TO app_user;
CREATE POLICY audience ON crm.record_item AS RESTRICTIVE FOR ALL TO app_user USING (
  (NOT restricted OR crm.has_access(workspace_id,'admin')) AND
  (kind<>'view' OR actor_id::text=current_setting('app.actor_id',true))
);
CREATE POLICY entry_read ON crm.record_item FOR SELECT TO app_user
 USING (crm.has_access(workspace_id,'viewer'));
CREATE POLICY entry_create ON crm.record_item FOR INSERT TO app_user WITH CHECK (
  actor_id::text=current_setting('app.actor_id',true) AND crm.has_access(workspace_id,'editor')
);
CREATE POLICY entry_delete ON crm.record_item FOR DELETE TO app_user
 USING (kind<>'note' AND crm.has_access(workspace_id,'editor'));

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

CREATE TRIGGER active_generation AFTER INSERT OR UPDATE ON crm.company
 FOR EACH ROW EXECUTE FUNCTION crm.check_generation('records');
CREATE TRIGGER active_generation AFTER INSERT OR UPDATE ON crm.record_item
 FOR EACH ROW EXECUTE FUNCTION crm.check_generation('records');
