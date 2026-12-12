CREATE SCHEMA jobs;
REVOKE ALL ON SCHEMA jobs FROM PUBLIC;
CREATE ROLE queue_reader NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
GRANT USAGE ON SCHEMA jobs TO app_user, job_user, queue_reader;
GRANT USAGE ON SCHEMA iam TO queue_reader;
GRANT SELECT(user_id,workspace_id,role,revoked) ON iam.membership TO queue_reader;
GRANT SELECT(id,disabled,totp_enc) ON iam.account TO queue_reader;
GRANT SELECT(id,agency_id,user_id,revoked) ON iam.staff TO queue_reader;
GRANT SELECT(id,staff_enabled) ON iam.agency TO queue_reader;
GRANT SELECT ON iam.assignment TO queue_reader;
CREATE POLICY job_grant ON iam.assignment FOR SELECT TO queue_reader
 USING (workspace_id=current_setting('app.tenant_id',true));

-- Jobs outlive the initiating session. Recheck the initiating account and
-- editor grants at claim, completion and manual replay.
CREATE FUNCTION jobs.allowed(actor uuid,target text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT target=current_setting('app.tenant_id',true) AND EXISTS (
  SELECT FROM iam.account a WHERE a.id=actor AND NOT a.disabled AND (
    EXISTS(SELECT FROM iam.membership m WHERE m.user_id=a.id AND m.workspace_id=target AND NOT m.revoked
      AND (m.role='editor' OR (m.role='admin' AND a.totp_enc IS NOT NULL)))
    OR EXISTS(SELECT FROM iam.staff f JOIN iam.assignment x ON x.agency_id=f.agency_id AND x.staff_id=f.id
       JOIN iam.agency g ON g.id=f.agency_id WHERE f.user_id=a.id AND NOT f.revoked AND g.staff_enabled
       AND x.workspace_id=target AND x.role='editor')))
$$;
ALTER FUNCTION jobs.allowed(uuid,text) OWNER TO queue_reader;
REVOKE ALL ON FUNCTION jobs.allowed(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION jobs.allowed(uuid,text) TO job_user;

CREATE TABLE jobs.outbox (
 workspace_id text NOT NULL,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 kind text NOT NULL CHECK(kind IN ('contact.created','contact.updated','opportunity.stage_entered')),
 schema_version integer NOT NULL DEFAULT 1 CHECK(schema_version=1),
 contact_id uuid NOT NULL,
 opportunity_id uuid NOT NULL,
 revision integer NOT NULL CHECK(revision>0),
 actor_id uuid NOT NULL REFERENCES iam.account,
 request_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','running','done','paused','dead')),
 due timestamptz NOT NULL DEFAULT now(),
 lease uuid,
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 4),
 generation integer NOT NULL DEFAULT 0,
 failure text CHECK(failure IN ('access_changed','lease_expired','temporary','permanent')),
 PRIMARY KEY(workspace_id,id),
 UNIQUE(workspace_id,kind,contact_id,revision),
 FOREIGN KEY(workspace_id,contact_id) REFERENCES crm.contact,
 FOREIGN KEY(workspace_id,opportunity_id) REFERENCES crm.opportunity,
 CHECK((state='running')=(lease IS NOT NULL))
);
CREATE INDEX pending_jobs ON jobs.outbox(due,workspace_id) WHERE state IN ('queued','running');
CREATE INDEX recent_jobs ON jobs.outbox(workspace_id,created_at DESC);
CREATE TABLE jobs.receipt (
 workspace_id text NOT NULL,
 event_id uuid NOT NULL,
 consumer text NOT NULL CHECK(consumer='local.audit.v1'),
 finished_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,event_id,consumer),
 FOREIGN KEY(workspace_id,event_id) REFERENCES jobs.outbox
);
CREATE TABLE jobs.history (
 workspace_id text NOT NULL,
 event_id uuid NOT NULL,
 sequence bigint GENERATED ALWAYS AS IDENTITY,
 state text NOT NULL,
 failure text,
 generation integer NOT NULL,
 attempt integer NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT now(),
 request_id uuid,
 PRIMARY KEY(workspace_id,event_id,sequence),
 FOREIGN KEY(workspace_id,event_id) REFERENCES jobs.outbox
);
ALTER TABLE jobs.outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE jobs.outbox FORCE ROW LEVEL SECURITY;
ALTER TABLE jobs.receipt ENABLE ROW LEVEL SECURITY;
ALTER TABLE jobs.receipt FORCE ROW LEVEL SECURITY;
ALTER TABLE jobs.history ENABLE ROW LEVEL SECURITY;
ALTER TABLE jobs.history FORCE ROW LEVEL SECURITY;

GRANT INSERT(workspace_id,kind,contact_id,opportunity_id,revision,actor_id,request_id) ON jobs.outbox TO app_user;
GRANT SELECT ON jobs.outbox,jobs.history TO app_user;
GRANT UPDATE(state,due,attempts,generation,failure) ON jobs.outbox TO app_user;
CREATE POLICY enqueue ON jobs.outbox FOR INSERT TO app_user WITH CHECK (
 crm.has_access(workspace_id,'editor') AND actor_id::text=current_setting('app.actor_id',true)
 AND request_id::text=current_setting('app.request_id',true));
CREATE POLICY inspect ON jobs.outbox FOR SELECT TO app_user USING (crm.has_access(workspace_id,'admin'));
CREATE POLICY inspect ON jobs.history FOR SELECT TO app_user USING (crm.has_access(workspace_id,'admin'));
CREATE POLICY replay ON jobs.outbox FOR UPDATE TO app_user
 USING (crm.has_access(workspace_id,'admin') AND state IN ('paused','dead'))
 WITH CHECK (crm.has_access(workspace_id,'admin') AND state='queued' AND attempts=0);

-- Only a due workspace identifier crosses the scheduler boundary.
GRANT SELECT(workspace_id,state,due) ON jobs.outbox TO queue_reader;
CREATE POLICY schedule ON jobs.outbox FOR SELECT TO queue_reader USING (state IN ('queued','running') AND due<=now());
CREATE FUNCTION jobs.next_workspace() RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT workspace_id FROM jobs.outbox WHERE state IN ('queued','running') AND due<=now() ORDER BY due,workspace_id LIMIT 1
$$;
ALTER FUNCTION jobs.next_workspace() OWNER TO queue_reader;
REVOKE ALL ON FUNCTION jobs.next_workspace() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION jobs.next_workspace() TO job_user;

GRANT SELECT,UPDATE(state,due,lease,attempts,failure) ON jobs.outbox TO job_user;
GRANT INSERT ON jobs.receipt TO job_user;
CREATE POLICY process ON jobs.outbox FOR ALL TO job_user USING (
 workspace_id=current_setting('app.tenant_id',true) AND current_setting('app.job_name',true)='local.audit.v1'
 AND nullif(current_setting('app.request_id',true),'') IS NOT NULL);
CREATE POLICY record ON jobs.receipt FOR INSERT TO job_user WITH CHECK (
 workspace_id=current_setting('app.tenant_id',true) AND consumer=current_setting('app.job_name',true)
 AND EXISTS(SELECT FROM jobs.outbox o WHERE o.workspace_id=receipt.workspace_id AND o.id=event_id AND o.state='running'
  AND o.lease::text=current_setting('app.lease',true) AND o.due>clock_timestamp() AND jobs.allowed(o.actor_id,o.workspace_id)));

-- Trigger-only roles can append transition history and stop affected work.
CREATE ROLE queue_guard NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS;
GRANT USAGE ON SCHEMA jobs,iam TO queue_guard;
GRANT INSERT ON jobs.history TO queue_guard;
CREATE POLICY transitions ON jobs.history FOR INSERT TO queue_guard WITH CHECK (true);
CREATE FUNCTION jobs.transition() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO jobs.history(workspace_id,event_id,state,failure,generation,attempt,request_id)
 VALUES(NEW.workspace_id,NEW.id,NEW.state,NEW.failure,NEW.generation,NEW.attempts,nullif(current_setting('app.request_id',true),'')::uuid);
 RETURN NEW;
END $$;
ALTER FUNCTION jobs.transition() OWNER TO queue_guard;
REVOKE ALL ON FUNCTION jobs.transition() FROM PUBLIC;
CREATE TRIGGER record_state AFTER INSERT OR UPDATE ON jobs.outbox FOR EACH ROW EXECUTE FUNCTION jobs.transition();

GRANT SELECT(actor_id,state,workspace_id),UPDATE(state,lease,failure) ON jobs.outbox TO queue_guard;
GRANT SELECT(id,user_id) ON iam.staff TO queue_guard;
GRANT SELECT(agency_id,workspace_id) ON iam.client TO queue_guard;
CREATE POLICY paused_jobs ON jobs.outbox FOR SELECT TO queue_guard USING(state='paused');
CREATE POLICY stop_jobs ON jobs.outbox FOR ALL TO queue_guard
 USING(state IN ('queued','running')) WITH CHECK(state='paused' AND lease IS NULL AND failure='access_changed');
CREATE FUNCTION jobs.suspend() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE who uuid; target text; agency text;
BEGIN
 IF TG_TABLE_NAME='account' THEN who:=OLD.id;
 ELSIF TG_TABLE_NAME='membership' THEN who:=OLD.user_id; target:=OLD.workspace_id;
 ELSIF TG_TABLE_NAME='assignment' THEN
   SELECT user_id INTO who FROM iam.staff WHERE id=OLD.staff_id;
   target:=OLD.workspace_id;
 ELSE who:=OLD.user_id; agency:=OLD.agency_id;
 END IF;
 UPDATE jobs.outbox SET state='paused',failure='access_changed',lease=NULL
   WHERE actor_id=who AND (target IS NULL OR workspace_id=target) AND (agency IS NULL OR workspace_id IN (SELECT c.workspace_id FROM iam.client c WHERE c.agency_id=agency)) AND state IN ('queued','running');
 RETURN NULL;
END $$;
ALTER FUNCTION jobs.suspend() OWNER TO queue_guard;
REVOKE ALL ON FUNCTION jobs.suspend() FROM PUBLIC;
CREATE TRIGGER suspend_jobs AFTER UPDATE OF disabled ON iam.account FOR EACH ROW WHEN(NEW.disabled AND NOT OLD.disabled) EXECUTE FUNCTION jobs.suspend();
CREATE TRIGGER suspend_jobs AFTER UPDATE OF revoked,role ON iam.membership FOR EACH ROW
 WHEN(OLD.role IN ('editor','admin') AND (NEW.revoked OR NEW.role='viewer')) EXECUTE FUNCTION jobs.suspend();
CREATE TRIGGER suspend_jobs AFTER DELETE ON iam.assignment FOR EACH ROW WHEN(OLD.role='editor') EXECUTE FUNCTION jobs.suspend();
CREATE TRIGGER suspend_jobs AFTER UPDATE OF revoked ON iam.staff FOR EACH ROW WHEN(NEW.revoked AND NOT OLD.revoked) EXECUTE FUNCTION jobs.suspend();
