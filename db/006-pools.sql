-- Only the migration command provisions logins and binds the root key.
CREATE ROLE groovy_app NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
CREATE ROLE groovy_identity NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
CREATE ROLE groovy_worker NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
CREATE ROLE job_user NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
GRANT app_user TO groovy_app, groovy_identity;
GRANT access_user, provision_user TO groovy_identity;
GRANT job_user TO groovy_worker;
GRANT SELECT ON iam.key_binding TO access_user;
GRANT USAGE ON SCHEMA crm TO access_user;

-- Resolve only the authenticated user's grants, without giving the application
-- pool permission to read account, session or directory tables.
CREATE FUNCTION crm.session_scope(session_digest text)
RETURNS TABLE(actor uuid, workspaces jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE who uuid;
BEGIN
  SELECT a.id INTO who FROM iam.session s JOIN iam.account a ON s.user_id=a.id
    WHERE s.token_hash=session_digest AND s.expires_at>now() AND NOT a.disabled;
  IF who IS NULL THEN RETURN; END IF;
  PERFORM set_config('app.actor_id',who::text,true),set_config('app.session_hash',session_digest,true);
  RETURN QUERY SELECT who,coalesce(jsonb_agg(jsonb_build_object(
    'id',m.workspace_id,'name',c.name,'role',m.role,'agency',a.name,'agencyId',a.id)
    ORDER BY c.position,c.workspace_id),'[]'::jsonb)
    FROM iam.effective_access m JOIN iam.client c USING(workspace_id)
      JOIN iam.agency a ON a.id=c.agency_id WHERE m.user_id=who;
END $$;
ALTER FUNCTION crm.session_scope(text) OWNER TO access_user;
REVOKE ALL ON FUNCTION crm.session_scope(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION crm.session_scope(text) TO app_user;

CREATE FUNCTION crm.record_action(event text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE target text := current_setting('app.tenant_id',true);
BEGIN
  IF crm.has_access(target,'viewer') IS NOT TRUE THEN RAISE insufficient_privilege; END IF;
  INSERT INTO iam.audit(request_id,actor_id,workspace_id,action,result) VALUES
    (current_setting('app.request_id')::uuid,current_setting('app.actor_id')::uuid,target,event,'ok');
END $$;
ALTER FUNCTION crm.record_action(text) OWNER TO access_user;
REVOKE ALL ON FUNCTION crm.record_action(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION crm.record_action(text) TO app_user;
