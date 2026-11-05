BEGIN;
CREATE SCHEMA IF NOT EXISTS brandsub_notify;
REVOKE ALL ON SCHEMA brandsub_notify FROM PUBLIC, anon, authenticated;
CREATE TABLE IF NOT EXISTS brandsub_notify.messages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL REFERENCES public.businesses(id),
 sender_id uuid NOT NULL REFERENCES auth.users(id), request_id uuid NOT NULL,
 title text NOT NULL CHECK (length(title) BETWEEN 1 AND 100), body text NOT NULL CHECK(length(body) BETWEEN 1 AND 1000),
 target_id uuid REFERENCES public.brandsub_customer_accounts(id), created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(business_id,request_id)
);
CREATE TABLE IF NOT EXISTS brandsub_notify.receipts (
 message_id uuid NOT NULL REFERENCES brandsub_notify.messages(id) ON DELETE CASCADE,
 customer_id uuid NOT NULL REFERENCES public.brandsub_customer_accounts(id) ON DELETE CASCADE,
 read_at timestamptz, PRIMARY KEY(message_id,customer_id)
);
CREATE INDEX IF NOT EXISTS notification_customer_idx ON brandsub_notify.receipts(customer_id,message_id);
CREATE TABLE IF NOT EXISTS brandsub_notify.devices (
 installation_id uuid PRIMARY KEY, token text NOT NULL UNIQUE CHECK(length(token) BETWEEN 20 AND 4096),
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 customer_id uuid NOT NULL REFERENCES public.brandsub_customer_accounts(id) ON DELETE CASCADE,
 business_id uuid NOT NULL REFERENCES public.businesses(id), session_id uuid NOT NULL,
 generation uuid NOT NULL DEFAULT gen_random_uuid(), enabled boolean NOT NULL DEFAULT true, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS brandsub_notify.jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), message_id uuid NOT NULL REFERENCES brandsub_notify.messages(id),
 installation_id uuid NOT NULL REFERENCES brandsub_notify.devices(installation_id) ON DELETE CASCADE,
 device_generation uuid NOT NULL, state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','leased','sent','retry','failed','skipped')),
 attempts integer NOT NULL DEFAULT 0, due_at timestamptz NOT NULL DEFAULT now(), lease_id uuid, lease_until timestamptz,
 result_code text, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(message_id,installation_id)
);
CREATE INDEX IF NOT EXISTS notification_queue_idx ON brandsub_notify.jobs(due_at) WHERE state IN ('pending','retry','leased');
ALTER TABLE brandsub_notify.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE brandsub_notify.receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE brandsub_notify.devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE brandsub_notify.jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA brandsub_notify FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION brandsub_notify.owner_check(p_business uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=auth.uid() AND u.email_confirmed_at IS NOT NULL) THEN
  RAISE EXCEPTION 'Confirmed owner login required' USING ERRCODE='42501'; END IF;
 PERFORM public.get_brandsub_owner_overview(p_business);
END $$;
CREATE OR REPLACE FUNCTION brandsub_notify.customer_check(p_business uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_id uuid;
BEGIN
 SELECT c.id INTO v_id FROM public.brandsub_customer_accounts c JOIN public.businesses b ON b.id=c.business_id
 WHERE c.user_id=auth.uid() AND c.business_id=p_business AND c.account_status='active' AND b.status='active';
 IF v_id IS NULL THEN RAISE EXCEPTION 'Active customer account required' USING ERRCODE='42501'; END IF;
 RETURN v_id;
END $$;
CREATE OR REPLACE FUNCTION brandsub_notify.backend_check() RETURNS void LANGUAGE plpgsql SET search_path='' AS $$
BEGIN IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Backend only' USING ERRCODE='42501'; END IF; END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA brandsub_notify FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.brandsub_notification_targets(p_business_id uuid,p_search text DEFAULT '') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_result jsonb;
BEGIN
 PERFORM brandsub_notify.owner_check(p_business_id);
 SELECT coalesce(jsonb_agg(to_jsonb(t)),'[]') INTO v_result FROM (
  SELECT id,display_name FROM public.brandsub_customer_accounts
  WHERE business_id=p_business_id AND account_status='active'
   AND (coalesce(p_search,'')='' OR display_name ILIKE '%'||left(p_search,80)||'%') ORDER BY display_name,id LIMIT 50
 ) t; RETURN v_result;
END $$;
CREATE OR REPLACE FUNCTION public.brandsub_notification_send(p_business_id uuid,p_request_id uuid,p_title text,p_body text,p_customer_id uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_message brandsub_notify.messages%ROWTYPE; v_count integer; v_push integer;
BEGIN
 PERFORM brandsub_notify.owner_check(p_business_id);
 IF p_request_id IS NULL OR length(btrim(coalesce(p_title,''))) NOT BETWEEN 1 AND 100 OR length(btrim(coalesce(p_body,''))) NOT BETWEEN 1 AND 1000 THEN
  RAISE EXCEPTION 'Enter a title (1-100) and message (1-1000 characters)' USING ERRCODE='22023'; END IF;
 -- Serialize sends per business: enforce rate limit and prevent concurrent duplicate fan-out.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_business_id::text,741));
 SELECT * INTO v_message FROM brandsub_notify.messages WHERE business_id=p_business_id AND request_id=p_request_id;
 IF FOUND THEN
  IF v_message.sender_id<>auth.uid() OR v_message.title<>btrim(p_title) OR v_message.body<>btrim(p_body) OR v_message.target_id IS DISTINCT FROM p_customer_id THEN
   RAISE EXCEPTION 'Request ID already belongs to a different message' USING ERRCODE='22023'; END IF;
 ELSE
  IF EXISTS(SELECT 1 FROM brandsub_notify.messages WHERE business_id=p_business_id AND created_at>now()-interval '30 seconds') THEN
   RAISE EXCEPTION 'Wait 30 seconds before sending another message' USING ERRCODE='22023'; END IF;
  IF p_customer_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.brandsub_customer_accounts WHERE id=p_customer_id AND business_id=p_business_id AND account_status='active') THEN
   RAISE EXCEPTION 'Customer does not belong to this business or is blocked' USING ERRCODE='42501'; END IF;
  SELECT count(*) INTO v_count FROM public.brandsub_customer_accounts WHERE business_id=p_business_id AND account_status='active' AND (p_customer_id IS NULL OR id=p_customer_id);
  IF v_count=0 OR v_count>20000 THEN RAISE EXCEPTION 'Audience must contain 1-20000 active customers' USING ERRCODE='22023'; END IF;
  INSERT INTO brandsub_notify.messages(business_id,sender_id,request_id,title,body,target_id)
   VALUES(p_business_id,auth.uid(),p_request_id,btrim(p_title),btrim(p_body),p_customer_id) RETURNING * INTO v_message;
  INSERT INTO brandsub_notify.receipts(message_id,customer_id)
   SELECT v_message.id,id FROM public.brandsub_customer_accounts WHERE business_id=p_business_id AND account_status='active' AND (p_customer_id IS NULL OR id=p_customer_id);
  INSERT INTO brandsub_notify.jobs(message_id,installation_id,device_generation)
   SELECT v_message.id,d.installation_id,d.generation FROM brandsub_notify.devices d
   JOIN brandsub_notify.receipts r ON r.message_id=v_message.id AND r.customer_id=d.customer_id
   JOIN auth.sessions s ON s.id=d.session_id AND s.user_id=d.user_id
   WHERE d.business_id=p_business_id AND d.enabled AND d.updated_at>now()-interval '90 days';
 END IF;
 SELECT count(*) INTO v_count FROM brandsub_notify.receipts WHERE message_id=v_message.id;
 SELECT count(*) INTO v_push FROM brandsub_notify.jobs WHERE message_id=v_message.id;
 RETURN jsonb_build_object('success',true,'message_id',v_message.id,'recipients',v_count,'push_devices',v_push);
END $$;
CREATE OR REPLACE FUNCTION public.brandsub_notification_sent(p_business_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_result jsonb;
BEGIN
 PERFORM brandsub_notify.owner_check(p_business_id);
 SELECT coalesce(jsonb_agg(to_jsonb(t)),'[]') INTO v_result FROM (
 SELECT m.id,m.title,m.body,m.created_at,(SELECT count(*) FROM brandsub_notify.receipts r WHERE r.message_id=m.id) AS recipients,
 (SELECT count(*) FROM brandsub_notify.jobs j WHERE j.message_id=m.id AND j.state='sent') AS push_accepted,
 (SELECT count(*) FROM brandsub_notify.jobs j WHERE j.message_id=m.id AND j.state IN ('pending','retry','leased')) AS push_pending,
 (SELECT count(*) FROM brandsub_notify.jobs j WHERE j.message_id=m.id AND j.state IN ('failed','skipped')) AS push_unavailable
 FROM brandsub_notify.messages m WHERE m.business_id=p_business_id ORDER BY m.created_at DESC,m.id DESC LIMIT 30
 ) t; RETURN v_result;
END $$;
CREATE OR REPLACE FUNCTION public.brandsub_notification_inbox(p_business_id uuid,p_offset integer DEFAULT 0) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_customer uuid; v_rows jsonb; v_unread integer;
BEGIN
 v_customer:=brandsub_notify.customer_check(p_business_id);
 IF p_offset IS NULL OR p_offset<0 OR p_offset>100000 THEN RAISE EXCEPTION 'Invalid offset' USING ERRCODE='22023'; END IF;
 SELECT count(*) INTO v_unread FROM brandsub_notify.receipts WHERE customer_id=v_customer AND read_at IS NULL;
 SELECT coalesce(jsonb_agg(to_jsonb(t)),'[]') INTO v_rows FROM (
  SELECT m.id,m.title,m.body,m.created_at,r.read_at FROM brandsub_notify.receipts r JOIN brandsub_notify.messages m ON m.id=r.message_id
  WHERE r.customer_id=v_customer AND m.business_id=p_business_id ORDER BY m.created_at DESC,m.id DESC LIMIT 30 OFFSET p_offset
 ) t; RETURN jsonb_build_object('items',v_rows,'unread',v_unread);
END $$;
CREATE OR REPLACE FUNCTION public.brandsub_notification_read(p_business_id uuid,p_message_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_customer uuid;
BEGIN
 v_customer:=brandsub_notify.customer_check(p_business_id);
 UPDATE brandsub_notify.receipts r SET read_at=coalesce(r.read_at,now()) FROM brandsub_notify.messages m
 WHERE r.message_id=p_message_id AND r.customer_id=v_customer AND m.id=r.message_id AND m.business_id=p_business_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Message not found' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('success',true);
END $$;
CREATE OR REPLACE FUNCTION public.brandsub_notification_device(p_business_id uuid,p_installation_id uuid,p_token text DEFAULT NULL,p_enabled boolean DEFAULT true) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_customer uuid; v_session uuid;
BEGIN
 IF auth.uid() IS NULL OR p_installation_id IS NULL OR p_enabled IS NULL THEN RAISE EXCEPTION 'Login and installation ID required' USING ERRCODE='42501'; END IF;
 IF NOT p_enabled THEN
  UPDATE brandsub_notify.devices SET enabled=false,generation=gen_random_uuid(),updated_at=now() WHERE installation_id=p_installation_id AND user_id=auth.uid() AND business_id=p_business_id;
  RETURN jsonb_build_object('success',true);
 END IF;
 v_customer:=brandsub_notify.customer_check(p_business_id);
 v_session:=(auth.jwt()->>'session_id')::uuid;
 IF v_session IS NULL OR NOT EXISTS(SELECT 1 FROM auth.sessions WHERE id=v_session AND user_id=auth.uid()) THEN RAISE EXCEPTION 'Active session required' USING ERRCODE='42501'; END IF;
 IF length(coalesce(p_token,'')) NOT BETWEEN 20 AND 4096 OR p_token ~ '[[:space:]]' THEN RAISE EXCEPTION 'Invalid device token' USING ERRCODE='22023'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_token,742));
 DELETE FROM brandsub_notify.devices WHERE token=p_token AND installation_id<>p_installation_id;
 INSERT INTO brandsub_notify.devices(installation_id,token,user_id,customer_id,business_id,session_id)
 VALUES(p_installation_id,p_token,auth.uid(),v_customer,p_business_id,v_session)
 ON CONFLICT(installation_id) DO UPDATE SET token=excluded.token,user_id=excluded.user_id,customer_id=excluded.customer_id,
 business_id=excluded.business_id,session_id=excluded.session_id,enabled=true,
 generation=CASE WHEN brandsub_notify.devices.token=excluded.token AND brandsub_notify.devices.user_id=excluded.user_id AND brandsub_notify.devices.customer_id=excluded.customer_id AND brandsub_notify.devices.session_id=excluded.session_id AND brandsub_notify.devices.enabled THEN brandsub_notify.devices.generation ELSE gen_random_uuid() END,updated_at=now();
 RETURN jsonb_build_object('success',true);
END $$;
CREATE OR REPLACE FUNCTION public.brandsub_push_claim() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_rows jsonb;
BEGIN
 PERFORM brandsub_notify.backend_check();
 -- Expired or no longer authorized devices must not receive a queued message.
 UPDATE brandsub_notify.jobs j SET state='skipped',result_code='recipient_unavailable',lease_id=NULL,lease_until=NULL
 WHERE j.state IN ('pending','retry','leased') AND (j.state<>'leased' OR j.lease_until<now()) AND (
 j.created_at<now()-interval '7 days' OR j.attempts>=5 OR NOT EXISTS(
 SELECT 1 FROM brandsub_notify.devices d JOIN public.brandsub_customer_accounts c ON c.id=d.customer_id
 JOIN public.businesses b ON b.id=d.business_id JOIN auth.sessions s ON s.id=d.session_id AND s.user_id=d.user_id
 JOIN brandsub_notify.receipts r ON r.message_id=j.message_id AND r.customer_id=c.id
 JOIN brandsub_notify.messages m ON m.id=j.message_id AND m.business_id=d.business_id
 WHERE d.installation_id=j.installation_id AND d.generation=j.device_generation AND d.enabled AND d.updated_at>now()-interval '90 days'
 AND c.user_id=d.user_id AND c.business_id=d.business_id AND c.account_status='active' AND b.status='active'
 AND EXISTS(SELECT 1 FROM public.business_subscriptions sub WHERE sub.business_id=b.id AND sub.status='active' AND sub.starts_at<=now() AND sub.expires_at>now())));
 WITH selected AS (
  SELECT id FROM brandsub_notify.jobs WHERE ((state IN ('pending','retry') AND due_at<=now()) OR (state='leased' AND lease_until<now()))
  ORDER BY due_at,id LIMIT 50 FOR UPDATE SKIP LOCKED
 ), claimed AS (
  UPDATE brandsub_notify.jobs j SET state='leased',attempts=attempts+1,lease_id=gen_random_uuid(),lease_until=now()+interval '2 minutes'
  FROM selected s WHERE s.id=j.id RETURNING j.*
 ) SELECT coalesce(jsonb_agg(jsonb_build_object('job_id',j.id,'lease_id',j.lease_id,'message_id',j.message_id,
 'token',d.token,'business_id',d.business_id,'business_name',b.business_name)),'[]') INTO v_rows
 FROM claimed j JOIN brandsub_notify.devices d ON d.installation_id=j.installation_id JOIN public.businesses b ON b.id=d.business_id;
 RETURN v_rows;
END $$;
CREATE OR REPLACE FUNCTION public.brandsub_push_finish(p_job_id uuid,p_lease_id uuid,p_result text,p_code text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_job brandsub_notify.jobs%ROWTYPE;
BEGIN
 PERFORM brandsub_notify.backend_check();
 IF p_result NOT IN ('sent','retry','failed','unregistered') OR p_result IS NULL OR p_code !~ '^[a-z0-9_]{1,60}$' OR p_code IS NULL THEN RAISE EXCEPTION 'Invalid result'; END IF;
 SELECT * INTO v_job FROM brandsub_notify.jobs WHERE id=p_job_id AND state='leased' AND lease_id=p_lease_id FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE brandsub_notify.jobs SET state=CASE WHEN p_result='unregistered' THEN 'failed' WHEN p_result='retry' AND attempts>=5 THEN 'failed' ELSE p_result END,
 result_code=p_code,lease_id=NULL,lease_until=NULL,due_at=now()+make_interval(secs=>least(3600,30*(2^v_job.attempts)::integer)) WHERE id=p_job_id;
 IF p_result='unregistered' THEN UPDATE brandsub_notify.devices SET enabled=false WHERE installation_id=v_job.installation_id AND generation=v_job.device_generation; END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.brandsub_notification_targets(uuid,text),public.brandsub_notification_send(uuid,uuid,text,text,uuid),public.brandsub_notification_sent(uuid),public.brandsub_notification_inbox(uuid,integer),public.brandsub_notification_read(uuid,uuid),public.brandsub_notification_device(uuid,uuid,text,boolean),public.brandsub_push_claim(),public.brandsub_push_finish(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.brandsub_notification_targets(uuid,text),public.brandsub_notification_send(uuid,uuid,text,text,uuid),public.brandsub_notification_sent(uuid),public.brandsub_notification_inbox(uuid,integer),public.brandsub_notification_read(uuid,uuid),public.brandsub_notification_device(uuid,uuid,text,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.brandsub_push_claim(),public.brandsub_push_finish(uuid,uuid,text,text) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
