-- Identity and portfolio metadata are separate from client records. The
-- CRM role can check one active permission but cannot read the directory.
CREATE ROLE access_user NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
CREATE SCHEMA iam;
REVOKE ALL ON SCHEMA iam FROM PUBLIC;
GRANT USAGE ON SCHEMA iam TO access_user;

CREATE TABLE iam.agency (
  id text PRIMARY KEY,
  name text NOT NULL
);
CREATE TABLE iam.client (
  workspace_id text PRIMARY KEY REFERENCES crm.workspace,
  agency_id text NOT NULL REFERENCES iam.agency,
  name text NOT NULL,
  position int NOT NULL
);
INSERT INTO iam.agency VALUES ('primary', 'Groovy Agency');
INSERT INTO iam.client SELECT workspace_id, 'primary', name,
  CASE workspace_id WHEN 'studio' THEN 0 ELSE 1 END FROM crm.workspace;

CREATE TABLE iam.account (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email_index bytea UNIQUE NOT NULL,
  email_enc bytea NOT NULL,
  pass_hash text NOT NULL,
  totp_enc bytea,
  last_step bigint NOT NULL DEFAULT -1,
  disabled boolean NOT NULL DEFAULT false
);
CREATE TABLE iam.agency_member (
  agency_id text REFERENCES iam.agency,
  user_id uuid REFERENCES iam.account,
  PRIMARY KEY(agency_id, user_id)
);
CREATE TABLE iam.membership (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id text NOT NULL REFERENCES iam.client,
  user_id uuid REFERENCES iam.account,
  email_enc bytea NOT NULL,
  email_index bytea NOT NULL,
  role text NOT NULL CHECK (role IN ('admin','editor','viewer')),
  revoked boolean NOT NULL DEFAULT false,
  invite_hash text UNIQUE,
  expires_at timestamptz,
  created_by uuid NOT NULL REFERENCES iam.account,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(workspace_id, email_index),
  UNIQUE(workspace_id, user_id),
  CHECK (role <> 'admin' OR user_id IS NOT NULL),
  CHECK (user_id IS NULL OR invite_hash IS NULL)
);
CREATE TABLE iam.session (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES iam.account,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '8 hours'
);
CREATE TABLE iam.enrollment (
  hash text PRIMARY KEY,
  secret_enc bytea NOT NULL
);
CREATE TABLE iam.throttle (
  bucket text PRIMARY KEY,
  attempts integer NOT NULL,
  until_at timestamptz NOT NULL
);
CREATE TABLE iam.audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL,
  actor_id uuid,
  workspace_id text,
  action text NOT NULL,
  result text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON iam.agency, iam.client TO access_user;
GRANT SELECT, INSERT ON iam.agency_member TO access_user;
GRANT SELECT, INSERT, UPDATE ON iam.account, iam.membership TO access_user;
GRANT SELECT, INSERT, DELETE ON iam.session TO access_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON iam.enrollment TO access_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON iam.throttle TO access_user;
GRANT INSERT ON iam.audit TO access_user;

-- A workspace setting alone is insufficient. The session, actor and
-- explicit membership must still match. Privileged grants require MFA.
CREATE FUNCTION crm.has_access(target text, required text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
  SELECT target = current_setting('app.tenant_id', true) AND EXISTS (
    SELECT 1 FROM iam.membership m JOIN iam.account a ON a.id=m.user_id
      JOIN iam.session s ON s.user_id=a.id
    WHERE m.workspace_id=target AND NOT m.revoked AND NOT a.disabled
      AND s.token_hash=current_setting('app.session_hash',true) AND s.expires_at>now()
      AND a.id::text=current_setting('app.actor_id',true)
      AND (m.role<>'admin' OR a.totp_enc IS NOT NULL)
      AND CASE required WHEN 'viewer' THEN true
                        WHEN 'editor' THEN m.role IN ('editor','admin')
                        WHEN 'admin' THEN m.role='admin'
                        ELSE false END
  )
$$;
ALTER FUNCTION crm.has_access(text,text) OWNER TO access_user;
REVOKE ALL ON FUNCTION crm.has_access(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION crm.has_access(text,text) TO app_user;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['workspace','stage','contact','opportunity','stage_change'] LOOP
    EXECUTE format('DROP POLICY workspace_only ON crm.%I', t);
    EXECUTE format('CREATE POLICY read_granted ON crm.%I FOR SELECT TO app_user
      USING (crm.has_access(workspace_id,''viewer''))', t);
    IF t IN ('contact','opportunity','stage_change') THEN
      EXECUTE format('CREATE POLICY insert_granted ON crm.%I FOR INSERT TO app_user
        WITH CHECK (crm.has_access(workspace_id,''editor''))', t);
    END IF;
    IF t IN ('contact','opportunity') THEN
      EXECUTE format('CREATE POLICY update_granted ON crm.%I FOR UPDATE TO app_user
        USING (crm.has_access(workspace_id,''editor''))
        WITH CHECK (crm.has_access(workspace_id,''editor''))', t);
    END IF;
  END LOOP;
END $$;
