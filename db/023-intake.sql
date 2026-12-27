-- No visitor identifiers. Only a scoped publication can charge its own budget.
CREATE TABLE crm.intake_window (
 workspace_id text NOT NULL,
 form_id uuid NOT NULL,
 opened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 used integer NOT NULL CHECK(used BETWEEN 1 AND 60),
 PRIMARY KEY(workspace_id,form_id),
 FOREIGN KEY(workspace_id,form_id) REFERENCES crm.hosted_form
);
ALTER TABLE crm.intake_window ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.intake_window FORCE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,UPDATE(opened_at,used) ON crm.intake_window TO app_user;
CREATE POLICY charge_publication ON crm.intake_window FOR ALL TO app_user
 USING (form_id::text=current_setting('app.form_id',true) AND EXISTS(
 SELECT FROM crm.hosted_form f WHERE f.active AND f.workspace_id=intake_window.workspace_id AND f.id=intake_window.form_id));

ALTER TABLE crm.form_receipt
 ADD COLUMN screening text NOT NULL DEFAULT 'clear' CHECK(screening IN ('clear','held','released','discarded')),
 ADD COLUMN reviewed_by uuid REFERENCES iam.account,
 ADD COLUMN reviewed_at timestamptz,
 ADD CHECK ((screening IN ('released','discarded'))=(reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)),
 ADD CHECK (screening NOT IN ('held','discarded') OR decision='pending');
GRANT UPDATE(screening,reviewed_by,reviewed_at) ON crm.form_receipt TO app_user;
CREATE POLICY initial_screening ON crm.form_receipt AS RESTRICTIVE FOR INSERT TO app_user
 WITH CHECK (screening IN ('clear','held') AND reviewed_by IS NULL AND reviewed_at IS NULL);
ALTER POLICY classify_receipt ON crm.form_receipt
 USING (crm.has_access(workspace_id,'admin') AND decision IN ('pending','review') AND screening IN ('clear','released'));
CREATE POLICY screen_receipt ON crm.form_receipt FOR UPDATE TO app_user
 USING (crm.has_access(workspace_id,'admin') AND screening='held')
 WITH CHECK (crm.has_access(workspace_id,'admin') AND decision='pending' AND screening IN ('released','discarded')
   AND reviewed_by::text=current_setting('app.actor_id',true) AND reviewed_at IS NOT NULL);
