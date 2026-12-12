-- Local demo, applied once to a new PGlite cluster by the bootstrap connection.
CREATE ROLE app_user NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
CREATE SCHEMA crm;
GRANT USAGE ON SCHEMA crm TO app_user;

CREATE TABLE crm.workspace (
  workspace_id text PRIMARY KEY,
  name text NOT NULL
);
CREATE TABLE crm.stage (
  workspace_id text NOT NULL REFERENCES crm.workspace,
  id text NOT NULL,
  name text NOT NULL,
  position smallint NOT NULL,
  PRIMARY KEY (workspace_id, id),
  UNIQUE (workspace_id, position)
);
CREATE TABLE crm.contact (
  workspace_id text NOT NULL REFERENCES crm.workspace,
  id uuid NOT NULL,
  name_enc bytea NOT NULL,
  email_enc bytea NOT NULL,
  phone_enc bytea NOT NULL,
  company_enc bytea NOT NULL,
  owner_enc bytea NOT NULL,
  source_enc bytea NOT NULL,
  notes_enc bytea NOT NULL,
  email_index bytea,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, id),
  UNIQUE (workspace_id, email_index)
);
CREATE INDEX contact_recent ON crm.contact (workspace_id, created_at DESC, id);
CREATE TABLE crm.opportunity (
  workspace_id text NOT NULL,
  id uuid NOT NULL,
  contact_id uuid NOT NULL,
  stage_id text NOT NULL,
  title_enc bytea NOT NULL,
  value_cents bigint NOT NULL CHECK (value_cents BETWEEN 0 AND 99999999999),
  PRIMARY KEY (workspace_id, id),
  UNIQUE (workspace_id, contact_id),
  FOREIGN KEY (workspace_id, contact_id) REFERENCES crm.contact,
  FOREIGN KEY (workspace_id, stage_id) REFERENCES crm.stage
);
CREATE TABLE crm.stage_change (
  workspace_id text NOT NULL,
  opportunity_id uuid NOT NULL,
  version integer NOT NULL,
  from_stage text,
  to_stage text NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, opportunity_id, version),
  FOREIGN KEY (workspace_id, opportunity_id) REFERENCES crm.opportunity,
  FOREIGN KEY (workspace_id, from_stage) REFERENCES crm.stage,
  FOREIGN KEY (workspace_id, to_stage) REFERENCES crm.stage,
  CHECK (from_stage IS DISTINCT FROM to_stage)
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['workspace','stage','contact','opportunity','stage_change'] LOOP
    EXECUTE format('ALTER TABLE crm.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE crm.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY workspace_only ON crm.%I FOR ALL TO app_user
      USING (workspace_id = nullif(current_setting(''app.tenant_id'', true), ''''))
      WITH CHECK (workspace_id = nullif(current_setting(''app.tenant_id'', true), ''''))', t);
  END LOOP;
END $$;
GRANT SELECT ON ALL TABLES IN SCHEMA crm TO app_user;
GRANT INSERT, UPDATE ON crm.contact, crm.opportunity TO app_user;
GRANT INSERT ON crm.stage_change TO app_user;
