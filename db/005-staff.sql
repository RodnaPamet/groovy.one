-- Agency directory and entitlement. No agency ID or plan implies client access.
ALTER TABLE iam.agency ADD COLUMN staff_enabled boolean NOT NULL DEFAULT true;
REVOKE INSERT ON iam.agency FROM access_user;
GRANT INSERT(id,name) ON iam.agency TO access_user;
ALTER TABLE iam.client ADD UNIQUE (agency_id, workspace_id);

CREATE TABLE iam.staff (
  id uuid PRIMARY KEY,
  agency_id text NOT NULL REFERENCES iam.agency,
  user_id uuid REFERENCES iam.account,
  email_index bytea NOT NULL,
  email_enc bytea NOT NULL,
  invite_hash text UNIQUE,
  expires_at timestamptz,
  revoked boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 1 CHECK (revision>0),
  created_by uuid NOT NULL REFERENCES iam.account,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (agency_id,id),
  UNIQUE (agency_id,user_id),
  UNIQUE (agency_id,email_index),
  CHECK ((invite_hash IS NULL) = (expires_at IS NULL)),
  CHECK ((invite_hash IS NOT NULL) = (user_id IS NULL AND NOT revoked))
);
GRANT SELECT, INSERT ON iam.staff TO access_user;
GRANT UPDATE(user_id,invite_hash,expires_at,revoked,revision) ON iam.staff TO access_user;

-- Turning the feature back on cannot resume old access or unused invitations.
CREATE FUNCTION iam.suspend_staff() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog AS $$
BEGIN
  UPDATE iam.staff SET revoked=true, invite_hash=NULL, expires_at=NULL, revision=revision+1
    WHERE agency_id=NEW.id AND NOT revoked;
  RETURN NEW;
END $$;
CREATE TRIGGER suspend_staff AFTER UPDATE OF staff_enabled ON iam.agency
  FOR EACH ROW WHEN (OLD.staff_enabled AND NOT NEW.staff_enabled)
  EXECUTE FUNCTION iam.suspend_staff();

CREATE TABLE iam.assignment (
  agency_id text NOT NULL,
  staff_id uuid NOT NULL,
  workspace_id text NOT NULL,
  role text NOT NULL CHECK (role IN ('viewer','editor')),
  PRIMARY KEY (agency_id,staff_id,workspace_id),
  FOREIGN KEY (agency_id,staff_id) REFERENCES iam.staff(agency_id,id),
  FOREIGN KEY (agency_id,workspace_id) REFERENCES iam.client(agency_id,workspace_id)
);
CREATE TABLE iam.assignment_event (
  agency_id text NOT NULL,
  staff_id uuid NOT NULL,
  workspace_id text NOT NULL,
  request_id uuid NOT NULL,
  actor_id uuid NOT NULL REFERENCES iam.account,
  revision integer NOT NULL,
  action text NOT NULL CHECK(action IN ('add','save','revoke')),
  role text CHECK(role IN ('viewer','editor')),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id,staff_id,revision,workspace_id),
  FOREIGN KEY (agency_id,staff_id) REFERENCES iam.staff(agency_id,id),
  FOREIGN KEY (agency_id,workspace_id) REFERENCES iam.client(agency_id,workspace_id)
);

CREATE FUNCTION iam.owns_agency(target text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
  SELECT EXISTS (
    SELECT 1 FROM iam.agency_owner o JOIN iam.account a ON a.id=o.user_id
      JOIN iam.session s ON s.user_id=a.id JOIN iam.agency g ON g.id=o.agency_id
    WHERE o.agency_id=target AND g.staff_enabled
      AND a.id::text=current_setting('app.actor_id',true) AND a.totp_enc IS NOT NULL AND NOT a.disabled
      AND s.token_hash=current_setting('app.session_hash',true) AND s.expires_at>now()
  )
$$;
REVOKE ALL ON FUNCTION iam.owns_agency(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION iam.owns_agency(text) TO access_user;
ALTER TABLE iam.assignment ENABLE ROW LEVEL SECURITY;
ALTER TABLE iam.assignment FORCE ROW LEVEL SECURITY;
ALTER TABLE iam.assignment_event ENABLE ROW LEVEL SECURITY;
ALTER TABLE iam.assignment_event FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, DELETE ON iam.assignment TO access_user;
GRANT INSERT ON iam.assignment_event TO access_user;
CREATE POLICY manage_assignment ON iam.assignment FOR ALL TO access_user
  USING (iam.owns_agency(agency_id)) WITH CHECK (iam.owns_agency(agency_id));
CREATE POLICY read_assignment ON iam.assignment FOR SELECT TO access_user USING (
  EXISTS (SELECT 1 FROM iam.staff f JOIN iam.session s ON s.user_id=f.user_id
    JOIN iam.account a ON a.id=s.user_id JOIN iam.agency g ON g.id=f.agency_id
    WHERE f.id=staff_id AND NOT f.revoked AND g.staff_enabled AND NOT a.disabled
      AND a.id::text=current_setting('app.actor_id',true)
      AND s.token_hash=current_setting('app.session_hash',true) AND s.expires_at>now())
);
-- A client admin can see the source of access in this client’s Team view.
-- This grants no agency-wide roster or assignment management rights.
CREATE POLICY admin_assignment ON iam.assignment FOR SELECT TO access_user USING (
  workspace_id=current_setting('app.tenant_id',true) AND EXISTS (
    SELECT 1 FROM iam.membership m JOIN iam.session s ON s.user_id=m.user_id
      JOIN iam.account a ON a.id=m.user_id
    WHERE m.workspace_id=assignment.workspace_id AND m.role='admin' AND NOT m.revoked
      AND a.id::text=current_setting('app.actor_id',true) AND NOT a.disabled AND a.totp_enc IS NOT NULL
      AND s.token_hash=current_setting('app.session_hash',true) AND s.expires_at>now())
);
CREATE POLICY record_assignment ON iam.assignment_event FOR INSERT TO access_user
  WITH CHECK (iam.owns_agency(agency_id) AND actor_id::text=current_setting('app.actor_id',true)
    AND request_id::text=current_setting('app.request_id',true));

-- Use the same grant resolution for session listings and the database policies.
-- Direct invitations and staff assignments have separate lifetimes.
CREATE VIEW iam.effective_access WITH (security_invoker=true) AS
SELECT user_id,workspace_id,
  CASE WHEN bool_or(role='admin') THEN 'admin'
       WHEN bool_or(role='editor') THEN 'editor' ELSE 'viewer' END AS role
FROM (
  SELECT m.user_id,m.workspace_id,m.role FROM iam.membership m JOIN iam.account a ON a.id=m.user_id
    WHERE NOT m.revoked AND NOT a.disabled AND (m.role<>'admin' OR a.totp_enc IS NOT NULL)
  UNION ALL
  SELECT f.user_id,x.workspace_id,x.role FROM iam.staff f JOIN iam.assignment x
    ON f.id=x.staff_id AND f.agency_id=x.agency_id
    JOIN iam.agency g ON g.id=f.agency_id JOIN iam.account a ON a.id=f.user_id
    WHERE NOT f.revoked AND NOT a.disabled AND g.staff_enabled
) grants GROUP BY user_id,workspace_id;
GRANT SELECT ON iam.effective_access TO access_user;
CREATE OR REPLACE FUNCTION crm.has_access(target text, required text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT target=current_setting('app.tenant_id',true) AND EXISTS (
    SELECT 1 FROM iam.effective_access m JOIN iam.session s ON s.user_id=m.user_id
    WHERE m.workspace_id=target AND s.expires_at>now()
      AND s.token_hash=current_setting('app.session_hash',true)
      AND m.user_id::text=current_setting('app.actor_id',true)
      AND CASE required WHEN 'viewer' THEN true
                        WHEN 'editor' THEN m.role IN ('editor','admin')
                        WHEN 'admin' THEN m.role='admin'
                        ELSE false END
  )
$$;
