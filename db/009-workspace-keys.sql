-- Run together with the offline reseal in key-migration.ts. Only the bootstrap
-- principal can migrate existing clients. Provisioners may insert before the
-- directory entry exists and can never retrieve or replace a stored key.
LOCK TABLE crm.workspace, crm.contact, crm.opportunity, crm.integration,
  iam.support_grant IN ACCESS EXCLUSIVE MODE;

DO $$
BEGIN
  IF row_security_active('crm.workspace') THEN
    RAISE EXCEPTION 'Workspace key migration requires full bootstrap visibility';
  END IF;
END $$;

CREATE TABLE crm.workspace_key (
  workspace_id text NOT NULL REFERENCES crm.workspace(workspace_id),
  purpose text NOT NULL CHECK (purpose IN ('records', 'integration', 'support')),
  generation integer NOT NULL CHECK (generation > 0),
  wrapping_key text NOT NULL CHECK (wrapping_key = 'local-v1'),
  status text NOT NULL CHECK (status IN ('active', 'retired')),
  wrapped bytea NOT NULL CHECK (octet_length(wrapped) = 60),
  PRIMARY KEY (workspace_id, purpose, generation)
);
CREATE UNIQUE INDEX one_active_key ON crm.workspace_key(workspace_id, purpose)
  WHERE status='active';
ALTER TABLE crm.workspace_key ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.workspace_key FORCE ROW LEVEL SECURITY;
GRANT INSERT ON crm.workspace_key TO provision_user;
GRANT SELECT ON crm.workspace_key TO app_user, support_viewer, access_user;
CREATE POLICY provision_key ON crm.workspace_key FOR INSERT TO provision_user
  WITH CHECK (generation=1 AND status='active' AND crm.may_provision(workspace_id));
CREATE POLICY read_key ON crm.workspace_key FOR SELECT TO app_user USING (
  status='active' AND (
    (purpose='records' AND crm.has_access(workspace_id,'viewer')) OR
    (purpose='integration' AND crm.has_access(workspace_id,'admin'))
  )
);
CREATE POLICY temporary_key ON crm.workspace_key FOR SELECT TO support_viewer USING (
  status='active' AND purpose='records' AND crm.support_allowed(workspace_id)
);
-- The support inbox may span clients. The grant's own RLS policy rechecks
-- the live operator session, approving owner and expiry for each reason.
CREATE POLICY reason_key ON crm.workspace_key FOR SELECT TO access_user USING (
  status='active' AND purpose='support' AND (
    iam.approver(workspace_id) OR EXISTS (
      SELECT FROM iam.support_grant g WHERE g.workspace_id=workspace_key.workspace_id
        AND g.operator_id::text=current_setting('app.actor_id',true)
    )
  )
);
