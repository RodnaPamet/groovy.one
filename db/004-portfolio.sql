-- A directory membership or a client grant alone cannot provision clients.
CREATE TABLE iam.agency_owner (
  agency_id text NOT NULL,
  user_id uuid NOT NULL,
  PRIMARY KEY (agency_id,user_id),
  FOREIGN KEY (agency_id,user_id) REFERENCES iam.agency_member
);
-- Before this migration, bootstrap was the only writer of agency_member.
INSERT INTO iam.agency_owner
SELECT am.agency_id,am.user_id FROM iam.agency_member am
  JOIN iam.account a ON a.id=am.user_id
 WHERE am.agency_id='primary' AND a.totp_enc IS NOT NULL
   AND EXISTS (SELECT 1 FROM iam.membership m JOIN iam.client c USING(workspace_id)
    WHERE m.user_id=a.id AND m.role='admin' AND NOT m.revoked AND c.agency_id=am.agency_id);

CREATE TABLE iam.setup_receipt (
  hash text PRIMARY KEY,
  user_id uuid NOT NULL UNIQUE REFERENCES iam.account,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE iam.portfolio_request (
  actor_id uuid NOT NULL REFERENCES iam.account,
  request_id uuid NOT NULL,
  fingerprint text NOT NULL,
  agency_id text NOT NULL REFERENCES iam.agency,
  workspace_id text NOT NULL REFERENCES iam.client,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (actor_id,request_id)
);
CREATE TABLE iam.key_binding (
  singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
  salt bytea NOT NULL,
  verifier bytea NOT NULL
);

GRANT SELECT, INSERT ON iam.agency_owner, iam.setup_receipt, iam.portfolio_request TO access_user;
GRANT INSERT ON iam.agency, iam.client TO access_user;
GRANT UPDATE(name) ON iam.agency TO access_user;

-- Only two INSERT operations are available to the provisioning role.
-- Bind them to the current owner, session, agency and new workspace.
CREATE ROLE provision_user NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
GRANT USAGE ON SCHEMA crm TO provision_user;
GRANT INSERT ON crm.workspace, crm.stage TO provision_user;
CREATE FUNCTION crm.may_provision(target text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT target=current_setting('app.tenant_id',true)
    AND NOT EXISTS (SELECT 1 FROM iam.client WHERE workspace_id=target)
    AND EXISTS(
    SELECT 1 FROM iam.agency_owner o
      JOIN iam.account a ON a.id=o.user_id
      JOIN iam.session s ON s.user_id=a.id
     WHERE o.agency_id=current_setting('app.agency_id',true)
       AND a.id::text=current_setting('app.actor_id',true)
       AND a.totp_enc IS NOT NULL AND NOT a.disabled
       AND s.token_hash=current_setting('app.session_hash',true)
       AND s.expires_at>now()
  )
$$;
ALTER FUNCTION crm.may_provision(text) OWNER TO access_user;
REVOKE ALL ON FUNCTION crm.may_provision(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION crm.may_provision(text) TO provision_user;
CREATE POLICY provision_workspace ON crm.workspace FOR INSERT TO provision_user
  WITH CHECK (crm.may_provision(workspace_id));
CREATE POLICY provision_stages ON crm.stage FOR INSERT TO provision_user
  WITH CHECK (crm.may_provision(workspace_id));
