-- A grant is a short-lived, read-only local check. Keep its authorization
-- record even if the actor loses access before a result can be committed.
CREATE TABLE crm.integration_probe (
  workspace_id text NOT NULL,
  provider text NOT NULL,
  id uuid NOT NULL,
  actor_id uuid NOT NULL,
  binding_id uuid NOT NULL,
  revision integer NOT NULL,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (workspace_id,provider,id),
  FOREIGN KEY (workspace_id,provider,revision)
    REFERENCES crm.integration_event(workspace_id,provider,revision)
);
CREATE INDEX recent_probes ON crm.integration_probe(workspace_id,provider,started_at DESC);
ALTER TABLE crm.integration_probe ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.integration_probe FORCE ROW LEVEL SECURITY;
GRANT SELECT ON crm.integration_probe TO app_user;
GRANT INSERT(workspace_id,provider,id,actor_id,binding_id,revision) ON crm.integration_probe TO app_user;
CREATE POLICY read_checks ON crm.integration_probe FOR SELECT TO app_user USING (
  workspace_id = current_setting('app.tenant_id',true) AND crm.has_access(workspace_id,'admin')
);
CREATE POLICY start_check ON crm.integration_probe FOR INSERT TO app_user WITH CHECK (
  workspace_id = current_setting('app.tenant_id',true)
  AND actor_id::text = current_setting('app.actor_id',true)
  AND crm.has_access(workspace_id,'admin')
  AND EXISTS (
    SELECT FROM crm.integration i WHERE i.workspace_id=integration_probe.workspace_id
      AND i.provider=integration_probe.provider AND i.revision=integration_probe.revision
      AND i.binding_id=integration_probe.binding_id AND i.state='ready'
  )
);

-- Historical checks predate receipts and retain their original attribution.
ALTER TABLE crm.integration_event
  DROP CONSTRAINT integration_event_action_check,
  ADD CONSTRAINT integration_event_action_check CHECK
    (action IN ('connect','reauthorize','probe','rotate','pause','resume','disconnect')),
  ADD COLUMN probe_id uuid,
  ADD COLUMN failure_code text CHECK (failure_code IN
    ('invalid_credentials','access_denied','balance','rate_limited','unavailable','timeout','bad_response')),
  ADD COLUMN elapsed_ms integer CHECK (elapsed_ms>=0),
  ADD FOREIGN KEY (workspace_id,provider,probe_id) REFERENCES crm.integration_probe(workspace_id,provider,id),
  ADD UNIQUE (workspace_id,provider,probe_id),
  ADD CONSTRAINT check_result CHECK (
    (probe_id IS NULL AND failure_code IS NULL AND elapsed_ms IS NULL)
    OR (probe_id IS NOT NULL AND action='probe' AND elapsed_ms IS NOT NULL
      AND ((health='verified' AND failure_code IS NULL) OR (health='failed' AND failure_code IS NOT NULL)))
  );

-- New results require a matching grant even if an application query omits a
-- predicate. Existing receipts without grant IDs remain readable.
CREATE POLICY settle_check ON crm.integration_event AS RESTRICTIVE
  FOR INSERT TO app_user WITH CHECK (
    action <> 'probe' OR EXISTS (
      SELECT FROM crm.integration_probe p JOIN crm.integration i
        USING (workspace_id,provider,binding_id)
      WHERE p.workspace_id=integration_event.workspace_id
        AND p.provider=integration_event.provider AND p.id=integration_event.probe_id
        AND p.actor_id=integration_event.actor_id AND p.revision+1=integration_event.revision
        AND p.started_at>clock_timestamp()-interval '15 seconds'
        AND i.state='ready' AND i.revision=integration_event.revision
        AND i.health=integration_event.health
    )
  );
