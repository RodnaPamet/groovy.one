ALTER TABLE crm.workspace ADD COLUMN time_zone text NOT NULL DEFAULT 'UTC';
GRANT UPDATE(time_zone) ON crm.workspace TO app_user;
CREATE POLICY configure_day ON crm.workspace FOR UPDATE TO app_user
 USING (crm.has_access(workspace_id,'admin'))
 WITH CHECK (crm.has_access(workspace_id,'admin'));

-- Tasks are immutable timeline notes. Keep the existing record encryption,
-- rotation, generation fence, retention and deletion paths.
ALTER TABLE crm.record_item
 ADD COLUMN deal_id uuid,
 ADD COLUMN work_id uuid,
 ADD COLUMN revision integer,
 ADD FOREIGN KEY(workspace_id,contact_id,deal_id)
   REFERENCES crm.opportunity(workspace_id,contact_id,id),
 ADD CHECK ((work_id IS NULL AND revision IS NULL AND deal_id IS NULL)
   OR (kind='note' AND work_id IS NOT NULL AND revision IS NOT NULL AND revision>0
     AND (revision<>1 OR work_id=id)));
CREATE UNIQUE INDEX work_revision ON crm.record_item(workspace_id,work_id,revision)
 WHERE work_id IS NOT NULL;
