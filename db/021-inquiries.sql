-- Legacy receipts predate transport IDs and optional attribution.
ALTER TABLE crm.form_receipt
 ADD COLUMN submission_id uuid,
 ADD COLUMN contact_id uuid,
 ADD COLUMN decision text NOT NULL DEFAULT 'pending'
   CHECK (decision IN ('pending','new','matched','review','resolved','blocked')),
 ADD COLUMN tracking_id uuid,
 ADD COLUMN processed_by uuid REFERENCES iam.account,
 ADD COLUMN processed_at timestamptz,
 ADD UNIQUE(workspace_id,form_id,submission_id),
 ADD FOREIGN KEY(workspace_id,contact_id) REFERENCES crm.contact,
 ADD FOREIGN KEY(workspace_id,tracking_id) REFERENCES crm.hosted_form,
 ADD CHECK ((contact_id IS NOT NULL)=(decision IN ('new','matched','resolved'))),
 ADD CHECK (tracking_id IS NULL OR tracking_id=form_id),
 ALTER COLUMN payload_enc DROP NOT NULL;
CREATE INDEX inquiry_history ON crm.form_receipt(workspace_id,contact_id,received_at,id);
CREATE POLICY intake_initial ON crm.form_receipt AS RESTRICTIVE FOR INSERT TO app_user
 WITH CHECK (submission_id IS NOT NULL AND payload_enc IS NOT NULL AND decision='pending'
   AND processed_by IS NULL AND processed_at IS NULL);
GRANT UPDATE(contact_id,decision,processed_by,processed_at) ON crm.form_receipt TO app_user;
CREATE POLICY classify_receipt ON crm.form_receipt FOR UPDATE TO app_user
 USING (crm.has_access(workspace_id,'admin') AND decision IN ('pending','review'))
 WITH CHECK (crm.has_access(workspace_id,'admin') AND decision<>'pending'
   AND processed_by::text=current_setting('app.actor_id',true) AND processed_at IS NOT NULL);
