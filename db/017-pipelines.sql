-- Existing contacts keep one primary Sales deal for the contact editor.
CREATE TABLE crm.pipeline (
 workspace_id text NOT NULL REFERENCES crm.workspace,
 id text NOT NULL,
 name text NOT NULL,
 PRIMARY KEY(workspace_id,id),
 UNIQUE(workspace_id,name)
);
INSERT INTO crm.pipeline SELECT workspace_id,'sales','Sales' FROM crm.workspace;
ALTER TABLE crm.pipeline ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.pipeline FORCE ROW LEVEL SECURITY;
GRANT INSERT ON crm.pipeline TO provision_user,app_user;
GRANT SELECT ON crm.pipeline TO app_user;
CREATE POLICY provision_pipeline ON crm.pipeline FOR INSERT TO provision_user
 WITH CHECK (crm.may_provision(workspace_id));
CREATE POLICY read_pipeline ON crm.pipeline FOR SELECT TO app_user
 USING (crm.has_access(workspace_id,'viewer'));
CREATE POLICY add_pipeline ON crm.pipeline FOR INSERT TO app_user
 WITH CHECK (crm.has_access(workspace_id,'admin'));

ALTER TABLE crm.stage DROP CONSTRAINT stage_workspace_id_position_key,
 ADD COLUMN pipeline_id text NOT NULL DEFAULT 'sales',
 ADD COLUMN status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','won','lost')),
 ADD COLUMN retired boolean NOT NULL DEFAULT false,
 ADD UNIQUE(workspace_id,pipeline_id,position),
 ADD FOREIGN KEY(workspace_id,pipeline_id) REFERENCES crm.pipeline;
UPDATE crm.stage SET status='won' WHERE id='won';
GRANT INSERT,UPDATE(retired) ON crm.stage TO app_user;
CREATE POLICY add_stage ON crm.stage FOR INSERT TO app_user
 WITH CHECK (pipeline_id <> 'sales' AND crm.has_access(workspace_id,'admin'));
CREATE POLICY retire_stage ON crm.stage FOR UPDATE TO app_user
 USING (pipeline_id <> 'sales' AND NOT retired AND crm.has_access(workspace_id,'admin'))
 WITH CHECK (retired AND crm.has_access(workspace_id,'admin'));

ALTER TABLE crm.opportunity DROP CONSTRAINT opportunity_workspace_id_contact_id_key,
 ADD COLUMN is_primary boolean NOT NULL DEFAULT true,
 ADD COLUMN deal_version integer NOT NULL DEFAULT 1 CHECK(deal_version>0),
 ADD COLUMN owner_id uuid REFERENCES iam.account,
 ADD COLUMN currency text NOT NULL DEFAULT 'USD' CHECK(currency IN ('USD','GBP','EUR','JPY','KWD')),
 ADD COLUMN probability smallint NOT NULL DEFAULT 0 CHECK(probability BETWEEN 0 AND 100),
 ADD COLUMN expected_close date,
 ADD COLUMN loss_reason text CHECK(loss_reason IN ('price','timing','competitor','other')),
 ADD UNIQUE(workspace_id,contact_id,id);
CREATE UNIQUE INDEX primary_deal ON crm.opportunity(workspace_id,contact_id) WHERE is_primary;
CREATE INDEX stage_deals ON crm.opportunity(workspace_id,stage_id);
ALTER TABLE crm.stage_change
 ADD COLUMN actor_id uuid REFERENCES iam.account,
 ADD COLUMN previous_version integer GENERATED ALWAYS AS (version-1) STORED;
ALTER TABLE crm.stage_change ALTER COLUMN actor_id SET DEFAULT nullif(current_setting('app.actor_id',true),'')::uuid;

ALTER TABLE jobs.outbox DROP CONSTRAINT outbox_workspace_id_kind_contact_id_revision_key,
 ADD FOREIGN KEY(workspace_id,contact_id,opportunity_id) REFERENCES crm.opportunity(workspace_id,contact_id,id);
CREATE UNIQUE INDEX stage_event ON jobs.outbox(workspace_id,opportunity_id,revision) WHERE kind='opportunity.stage_entered';
CREATE UNIQUE INDEX contact_event ON jobs.outbox(workspace_id,kind,contact_id,revision) WHERE kind<>'opportunity.stage_entered';
