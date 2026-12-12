ALTER TABLE iam.account ADD COLUMN support boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT support_mfa CHECK (NOT support OR totp_enc IS NOT NULL);
ALTER TABLE iam.audit ADD COLUMN support_id uuid;
CREATE ROLE support_viewer NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
GRANT support_viewer TO groovy_identity;
GRANT USAGE ON SCHEMA crm TO support_viewer;
GRANT SELECT ON crm.contact,crm.opportunity,crm.stage TO support_viewer;

-- Support is never a substitute for agency or client membership.
CREATE FUNCTION iam.reject_support_member() RETURNS trigger LANGUAGE plpgsql
 SET search_path=pg_catalog AS $$
BEGIN
 IF EXISTS(SELECT FROM iam.account WHERE id=NEW.user_id AND support) THEN
   RAISE insufficient_privilege;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER ordinary_member BEFORE INSERT OR UPDATE OF user_id ON iam.membership
 FOR EACH ROW EXECUTE FUNCTION iam.reject_support_member();
CREATE TRIGGER ordinary_staff BEFORE INSERT OR UPDATE OF user_id ON iam.staff
 FOR EACH ROW EXECUTE FUNCTION iam.reject_support_member();
CREATE TRIGGER ordinary_agency BEFORE INSERT OR UPDATE OF user_id ON iam.agency_member
 FOR EACH ROW EXECUTE FUNCTION iam.reject_support_member();

CREATE TABLE iam.support_grant(
 id uuid PRIMARY KEY,
 workspace_id text NOT NULL REFERENCES iam.client,
 approved_by uuid NOT NULL REFERENCES iam.account,
 operator_id uuid NOT NULL REFERENCES iam.account,
 reason_enc bytea NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 CHECK (expires_at > created_at AND expires_at <= created_at + interval '2 hours'),
 CHECK (operator_id<>approved_by)
);
CREATE INDEX active_support ON iam.support_grant(operator_id,workspace_id,expires_at) WHERE revoked_at IS NULL;
ALTER TABLE iam.support_grant ENABLE ROW LEVEL SECURITY;
ALTER TABLE iam.support_grant FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE(revoked_at) ON iam.support_grant TO access_user;

CREATE FUNCTION iam.support_owner(target text, actor uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT FROM iam.client c JOIN iam.agency_owner o USING(agency_id)
 JOIN iam.account a ON a.id=o.user_id JOIN iam.membership m ON m.workspace_id=c.workspace_id AND m.user_id=a.id
 WHERE c.workspace_id=target AND a.id=actor AND NOT a.disabled AND NOT a.support AND a.totp_enc IS NOT NULL
 AND NOT m.revoked AND m.role='admin')
$$;
REVOKE ALL ON FUNCTION iam.support_owner(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION iam.support_owner(text,uuid) TO access_user;

CREATE FUNCTION iam.approver(target text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT target=current_setting('app.tenant_id',true) AND EXISTS (
 SELECT FROM iam.session s WHERE s.user_id::text=current_setting('app.actor_id',true)
 AND s.token_hash=current_setting('app.session_hash',true) AND s.expires_at>now() AND iam.support_owner(target,s.user_id))
$$;
REVOKE ALL ON FUNCTION iam.approver(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION iam.approver(text) TO access_user;
CREATE POLICY approve ON iam.support_grant FOR INSERT TO access_user WITH CHECK (
 iam.approver(workspace_id) AND approved_by::text=current_setting('app.actor_id',true) AND revoked_at IS NULL
 AND EXISTS(SELECT FROM iam.account a WHERE a.id=operator_id AND a.support AND NOT a.disabled));
CREATE POLICY manage ON iam.support_grant FOR SELECT TO access_user USING (iam.approver(workspace_id));
CREATE POLICY cancel_grant ON iam.support_grant FOR UPDATE TO access_user
 USING (iam.approver(workspace_id) AND revoked_at IS NULL)
 WITH CHECK(iam.approver(workspace_id) AND revoked_at IS NOT NULL);
CREATE POLICY active_grant ON iam.support_grant FOR SELECT TO access_user USING (
 operator_id::text=current_setting('app.actor_id',true) AND revoked_at IS NULL AND expires_at>clock_timestamp()
 AND iam.support_owner(workspace_id,approved_by)
 AND EXISTS(SELECT FROM iam.account a JOIN iam.session s ON s.user_id=a.id
 WHERE a.id=operator_id AND a.support AND NOT a.disabled AND a.totp_enc IS NOT NULL
 AND s.token_hash=current_setting('app.session_hash',true) AND s.expires_at>clock_timestamp()));

CREATE FUNCTION crm.support_allowed(target text) RETURNS boolean
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT target=current_setting('app.tenant_id',true) AND nullif(current_setting('app.request_id',true),'') IS NOT NULL
 AND EXISTS(SELECT FROM iam.support_grant g WHERE g.workspace_id=target
 AND g.id::text=current_setting('app.support_id',true)
 AND g.operator_id::text=current_setting('app.actor_id',true))
$$;
ALTER FUNCTION crm.support_allowed(text) OWNER TO access_user;
REVOKE ALL ON FUNCTION crm.support_allowed(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION crm.support_allowed(text) TO support_viewer;
CREATE POLICY temporary_read ON crm.contact FOR SELECT TO support_viewer USING(crm.support_allowed(workspace_id));
CREATE POLICY temporary_read ON crm.opportunity FOR SELECT TO support_viewer USING(crm.support_allowed(workspace_id));
CREATE POLICY temporary_read ON crm.stage FOR SELECT TO support_viewer USING(crm.support_allowed(workspace_id));
