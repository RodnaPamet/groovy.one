INSERT INTO crm.stage(workspace_id,id,name,position,pipeline_id,status)
 SELECT workspace_id,'lost','Lost',5,id,'lost' FROM crm.pipeline WHERE id='sales';
CREATE INDEX stage_replay ON crm.stage_change(workspace_id,opportunity_id,version DESC)
 INCLUDE(to_stage,changed_at);
