-- Only the offline maintenance role may retire an aggregate. The normal
-- contact policy also prevents inserts or updates with retired=true.
ALTER TABLE crm.contact ADD COLUMN retired boolean NOT NULL DEFAULT false;
CREATE POLICY active_contact ON crm.contact AS RESTRICTIVE
 USING (NOT retired) WITH CHECK (NOT retired);
CREATE POLICY active_subject ON crm.record_item AS RESTRICTIVE FOR INSERT TO app_user
 WITH CHECK (contact_id IS NULL OR EXISTS (
   SELECT FROM crm.contact c WHERE c.workspace_id=record_item.workspace_id AND c.id=record_item.contact_id
 ));
CREATE TABLE crm.disposition (
  workspace_id text NOT NULL,
  contact_id uuid NOT NULL,
  actor_id uuid NOT NULL REFERENCES iam.account,
  sequence bigint GENERATED ALWAYS AS IDENTITY,
  kind text NOT NULL CHECK (kind IN ('hold','release','review','compensated','erased')),
  entry_id uuid,
  markers text[] NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(workspace_id,contact_id,sequence),
  FOREIGN KEY(workspace_id,contact_id) REFERENCES crm.contact,
  FOREIGN KEY(workspace_id,entry_id) REFERENCES crm.import_entry,
  CHECK ((kind IN ('review','compensated'))=(entry_id IS NOT NULL)),
  CHECK (kind='erased' OR cardinality(markers)=0)
);
CREATE UNIQUE INDEX one_compensation ON crm.disposition(workspace_id,entry_id) WHERE entry_id IS NOT NULL;
CREATE INDEX erased_points ON crm.disposition USING gin(markers) WHERE kind='erased';
ALTER TABLE crm.disposition ENABLE ROW LEVEL SECURITY;
ALTER TABLE crm.disposition FORCE ROW LEVEL SECURITY;
GRANT SELECT ON crm.disposition TO app_user;
CREATE POLICY disposition_read ON crm.disposition FOR SELECT TO app_user
 USING (crm.has_access(workspace_id,'admin'));

-- Capture destinations when the request arrives, before a later edit can
-- detach them. Pre-upgrade requests still match by contact and aliases.
ALTER TABLE crm.preference_event ADD COLUMN exclusions text[] NOT NULL DEFAULT '{}'
 CHECK (kind='erasure' OR cardinality(exclusions)=0);
CREATE INDEX requested_points ON crm.preference_event USING gin(exclusions) WHERE kind='erasure';
