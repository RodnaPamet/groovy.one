-- Extend the provider allowlist in place, preserving bindings and probe history.
ALTER TABLE crm.integration
  DROP CONSTRAINT integration_provider_check,
  ADD CONSTRAINT integration_provider_v11
    CHECK (provider IN ('higgsfield', 'scenario', 'runway'));

-- One operator-issued slot can dispatch at most one paid request per database.
-- The initial state also covers interrupted or ambiguous submissions.
CREATE TABLE crm.runway_render (
  workspace_id text NOT NULL REFERENCES crm.workspace(workspace_id),
  slot uuid PRIMARY KEY,
  actor_id uuid NOT NULL,
  approved_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  approval text NOT NULL CHECK (approval ~ '^[0-9a-f]{64}$'),
  credits integer NOT NULL DEFAULT 60 CHECK (credits = 60),
  state text NOT NULL DEFAULT 'unknown' CHECK (state IN ('unknown','running','failed','canceled','succeeded')),
  task_enc bytea,
  checked_at timestamptz,
  CHECK ((state = 'unknown') = (task_enc IS NULL))
);
ALTER TABLE crm.runway_render ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.runway_render FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT(workspace_id,slot,actor_id,approval), UPDATE(state,task_enc,checked_at)
  ON crm.runway_render TO app_user;
CREATE POLICY render_admin ON crm.runway_render FOR ALL TO app_user USING (
  workspace_id = current_setting('app.tenant_id',true) AND crm.has_access(workspace_id,'admin')
);
CREATE POLICY render_actor ON crm.runway_render AS RESTRICTIVE FOR INSERT TO app_user WITH CHECK (
  actor_id::text = current_setting('app.actor_id',true)
);
