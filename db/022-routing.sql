-- Coverage uses the client time zone. Staff identifiers are scoped and
-- revalidated against live workspace membership on every claim.
CREATE TABLE crm.lead_route (
 workspace_id text PRIMARY KEY REFERENCES crm.workspace,
 roster uuid[] NOT NULL CHECK(cardinality(roster)<=100),
 start_hour integer NOT NULL CHECK(start_hour BETWEEN 0 AND 23),
 end_hour integer NOT NULL CHECK(end_hour BETWEEN 1 AND 24 AND end_hour>start_hour),
 minutes integer NOT NULL CHECK(minutes BETWEEN 1 AND 1440),
 cursor_id uuid REFERENCES iam.account,
 revision integer NOT NULL CHECK(revision>0)
);
ALTER TABLE crm.lead_route ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.lead_route FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE ON crm.lead_route TO app_user;
CREATE POLICY route_admin ON crm.lead_route TO app_user
 USING (crm.has_access(workspace_id,'admin')) WITH CHECK (crm.has_access(workspace_id,'admin'));

ALTER TABLE crm.form_receipt ADD UNIQUE(workspace_id,id,contact_id);
CREATE TABLE crm.lead_claim (
 workspace_id text NOT NULL,
 receipt_id uuid NOT NULL,
 contact_id uuid NOT NULL,
 deal_id uuid,
 owner_id uuid REFERENCES iam.account,
 due_at timestamptz NOT NULL,
 alerted_at timestamptz,
 assigned_at timestamptz,
 reason text CHECK(reason IN ('closed','empty','paused')),
 PRIMARY KEY(workspace_id,receipt_id),
 UNIQUE(workspace_id,deal_id),
 FOREIGN KEY(workspace_id,receipt_id,contact_id) REFERENCES crm.form_receipt(workspace_id,id,contact_id),
 FOREIGN KEY(workspace_id,contact_id,deal_id) REFERENCES crm.opportunity(workspace_id,contact_id,id),
 CHECK ((reason IS NULL AND owner_id IS NOT NULL AND deal_id IS NOT NULL AND assigned_at IS NOT NULL)
   OR (reason IS NOT NULL AND owner_id IS NULL AND deal_id IS NULL AND assigned_at IS NULL AND alerted_at IS NOT NULL))
);
ALTER TABLE crm.lead_claim ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.lead_claim FORCE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE(owner_id,deal_id,assigned_at,reason) ON crm.lead_claim TO app_user;
CREATE POLICY claim_read ON crm.lead_claim FOR SELECT TO app_user USING (crm.has_access(workspace_id,'admin'));
CREATE POLICY claim_create ON crm.lead_claim FOR INSERT TO app_user WITH CHECK (crm.has_access(workspace_id,'admin'));
CREATE POLICY claim_recover ON crm.lead_claim FOR UPDATE TO app_user
 USING (crm.has_access(workspace_id,'admin') AND assigned_at IS NULL)
 WITH CHECK (crm.has_access(workspace_id,'admin') AND assigned_at IS NOT NULL);
