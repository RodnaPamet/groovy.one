-- Disposable contract fixture. Run once in a new test database only.
CREATE ROLE app_user NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE SCHEMA crm;
GRANT USAGE ON SCHEMA crm TO app_user;
CREATE TABLE crm.connection (
  tenant_id text NOT NULL CHECK (tenant_id <> ''),
  id uuid NOT NULL,
  provider text NOT NULL CHECK (provider IN ('higgsfield','scenario','runway')),
  secret_encrypted bytea NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  PRIMARY KEY (tenant_id, id)
);
CREATE TABLE crm.render (
  tenant_id text NOT NULL,
  id uuid NOT NULL,
  connection_id uuid NOT NULL,
  intent_key uuid NOT NULL,
  brief_encrypted bytea NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN
    ('draft','reserved','submitting','unknown','accepted','running','ingesting',
     'review','approved','rejected','cancel_requested','canceled','failed','blocked')),
  provider_job_id text,
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, connection_id) REFERENCES crm.connection (tenant_id, id),
  UNIQUE (tenant_id, connection_id, intent_key),
  UNIQUE (tenant_id, connection_id, provider_job_id)
);
CREATE TABLE crm.asset (
  tenant_id text NOT NULL,
  id uuid NOT NULL,
  render_id uuid NOT NULL,
  sha256 bytea NOT NULL CHECK (octet_length(sha256) = 32),
  locator_encrypted bytea NOT NULL,
  PRIMARY KEY (tenant_id, id),
  FOREIGN KEY (tenant_id, render_id) REFERENCES crm.render (tenant_id, id),
  UNIQUE (tenant_id, render_id, sha256)
);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['connection','render','asset'] LOOP
    EXECUTE format('ALTER TABLE crm.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE crm.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON crm.%I FOR ALL TO app_user
      USING (tenant_id = nullif(current_setting(''app.tenant_id'',true),''''))
      WITH CHECK (tenant_id = nullif(current_setting(''app.tenant_id'',true),''''))', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON crm.%I TO app_user',t);
  END LOOP;
END $$;
