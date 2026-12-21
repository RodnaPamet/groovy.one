CREATE TABLE crm.hosted_form (
 workspace_id text NOT NULL REFERENCES crm.workspace,
 id uuid NOT NULL UNIQUE,
 version integer NOT NULL CHECK(version>0),
 consent_version integer NOT NULL CHECK(consent_version>0),
 wrapped bytea NOT NULL,
 schema_enc bytea NOT NULL,
 active boolean NOT NULL DEFAULT true,
 published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,id),
 UNIQUE(workspace_id,version)
);
CREATE UNIQUE INDEX one_live_form ON crm.hosted_form(workspace_id) WHERE active;
ALTER TABLE crm.hosted_form ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.hosted_form FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE(active) ON crm.hosted_form TO app_user;
CREATE POLICY form_admin ON crm.hosted_form FOR SELECT TO app_user USING (crm.has_access(workspace_id,'admin'));
CREATE POLICY form_open ON crm.hosted_form FOR SELECT TO app_user
 USING (active AND id::text=current_setting('app.form_id',true));
CREATE POLICY form_publish ON crm.hosted_form FOR INSERT TO app_user
 WITH CHECK (active AND crm.has_access(workspace_id,'admin'));
CREATE POLICY form_withdraw ON crm.hosted_form FOR UPDATE TO app_user
 USING (active AND crm.has_access(workspace_id,'admin'))
 WITH CHECK (NOT active AND crm.has_access(workspace_id,'admin'));

CREATE TABLE crm.form_receipt (
 workspace_id text NOT NULL,
 id uuid NOT NULL,
 form_id uuid NOT NULL,
 payload_enc bytea NOT NULL,
 received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(workspace_id,id),
 FOREIGN KEY(workspace_id,form_id) REFERENCES crm.hosted_form(workspace_id,id)
);
ALTER TABLE crm.form_receipt ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.form_receipt FORCE ROW LEVEL SECURITY;
GRANT SELECT,INSERT ON crm.form_receipt TO app_user;
CREATE POLICY receipt_admin ON crm.form_receipt FOR SELECT TO app_user USING (crm.has_access(workspace_id,'admin'));
CREATE POLICY intake_only ON crm.form_receipt FOR INSERT TO app_user WITH CHECK (
 form_id::text=current_setting('app.form_id',true) AND EXISTS(
 SELECT FROM crm.hosted_form f WHERE f.active AND f.workspace_id=form_receipt.workspace_id AND f.id=form_receipt.form_id));
