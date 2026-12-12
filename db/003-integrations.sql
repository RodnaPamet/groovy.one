-- A disconnected row is a tombstone. Its revision survives reconnection.
CREATE TABLE crm.integration (
  workspace_id text NOT NULL REFERENCES crm.workspace(workspace_id),
  provider text NOT NULL CHECK (provider IN ('higgsfield', 'scenario')),
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  state text NOT NULL DEFAULT 'disconnected' CHECK (state IN ('disconnected', 'ready', 'paused')),
  owner_id uuid,
  binding_id uuid,
  target_hint text CHECK (target_hint ~ '^[A-Za-z0-9_-]{4}$'),
  config_enc bytea,
  credentials_enc bytea,
  credential_revision integer CHECK (credential_revision BETWEEN 1 AND revision),
  health text NOT NULL DEFAULT 'unchecked' CHECK (health IN ('unchecked', 'verified', 'failed')),
  tested_at timestamptz,
  PRIMARY KEY (workspace_id, provider),
  CHECK ((health = 'unchecked') = (tested_at IS NULL)),
  CHECK (
    (state = 'disconnected' AND health = 'unchecked' AND
      num_nonnulls(owner_id, binding_id, target_hint, config_enc, credentials_enc, credential_revision) = 0)
    OR
    (state <> 'disconnected' AND
      num_nonnulls(owner_id, binding_id, target_hint, config_enc, credentials_enc, credential_revision) = 6)
  )
);

-- No free text, URLs, credentials or provider payloads in the append-only audit.
CREATE TABLE crm.integration_event (
  workspace_id text NOT NULL,
  provider text NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  actor_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('connect', 'probe', 'rotate', 'pause', 'resume', 'disconnect')),
  health text NOT NULL CHECK (health IN ('unchecked', 'verified', 'failed')),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, provider, revision),
  FOREIGN KEY (workspace_id, provider) REFERENCES crm.integration(workspace_id, provider)
);

ALTER TABLE crm.integration ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.integration FORCE ROW LEVEL SECURITY;
ALTER TABLE crm.integration_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.integration_event FORCE ROW LEVEL SECURITY;

CREATE POLICY manage_integration ON crm.integration FOR ALL TO app_user USING (
  workspace_id = nullif(current_setting('app.tenant_id', true), '')
  AND crm.has_access(workspace_id, 'admin')
);
CREATE POLICY read_integration_history ON crm.integration_event FOR SELECT TO app_user USING (
  workspace_id = nullif(current_setting('app.tenant_id', true), '')
  AND crm.has_access(workspace_id, 'admin')
);
CREATE POLICY record_integration_history ON crm.integration_event FOR INSERT TO app_user WITH CHECK (
  workspace_id = nullif(current_setting('app.tenant_id', true), '')
  AND actor_id::text = current_setting('app.actor_id', true)
  AND crm.has_access(workspace_id, 'admin')
);
GRANT SELECT, INSERT, UPDATE ON crm.integration TO app_user;
GRANT SELECT, INSERT ON crm.integration_event TO app_user;
