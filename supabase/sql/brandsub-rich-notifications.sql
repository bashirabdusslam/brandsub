BEGIN;
ALTER TABLE brandsub_notify.messages ADD COLUMN IF NOT EXISTS image_path text;
ALTER TABLE brandsub_notify.messages ADD COLUMN IF NOT EXISTS push_preview boolean NOT NULL DEFAULT false;
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('brandsub-notification-media','brandsub-notification-media',true,921600,ARRAY['image/png','image/jpeg','image/webp'])
ON CONFLICT(id) DO UPDATE SET public=true,file_size_limit=921600,allowed_mime_types=ARRAY['image/png','image/jpeg','image/webp'];
CREATE OR REPLACE FUNCTION public.brandsub_notification_media_owner(p_name text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_business uuid;
BEGIN
 IF auth.uid() IS NULL OR p_name IS NULL OR p_name !~ '^[a-f0-9-]{36}/[a-f0-9-]{36}\.(png|jpg|webp)$' THEN RETURN false; END IF;
 BEGIN v_business:=split_part(p_name,'/',1)::uuid; EXCEPTION WHEN invalid_text_representation THEN RETURN false; END;
 PERFORM brandsub_notify.owner_check(v_business);
 RETURN true;
EXCEPTION WHEN insufficient_privilege THEN RETURN false;
END $$;
REVOKE ALL ON FUNCTION public.brandsub_notification_media_owner(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.brandsub_notification_media_owner(text) TO anon,authenticated;
DROP POLICY IF EXISTS brandsub_notification_media_insert ON storage.objects;
CREATE POLICY brandsub_notification_media_insert ON storage.objects FOR INSERT TO authenticated
 WITH CHECK(bucket_id='brandsub-notification-media' AND public.brandsub_notification_media_owner(name));
DROP POLICY IF EXISTS brandsub_notification_media_select ON storage.objects;
CREATE POLICY brandsub_notification_media_select ON storage.objects FOR SELECT TO authenticated
 USING(bucket_id='brandsub-notification-media' AND public.brandsub_notification_media_owner(name));
-- Restrictive guards also protect this bucket if another app has a broad permissive policy.
DROP POLICY IF EXISTS brandsub_notification_media_insert_guard ON storage.objects;
CREATE POLICY brandsub_notification_media_insert_guard ON storage.objects AS RESTRICTIVE FOR INSERT TO anon,authenticated
 WITH CHECK(bucket_id<>'brandsub-notification-media' OR public.brandsub_notification_media_owner(name));
DROP POLICY IF EXISTS brandsub_notification_media_update_guard ON storage.objects;
CREATE POLICY brandsub_notification_media_update_guard ON storage.objects AS RESTRICTIVE FOR UPDATE TO anon,authenticated
 USING(bucket_id<>'brandsub-notification-media') WITH CHECK(bucket_id<>'brandsub-notification-media');
DROP POLICY IF EXISTS brandsub_notification_media_delete_guard ON storage.objects;
CREATE POLICY brandsub_notification_media_delete_guard ON storage.objects AS RESTRICTIVE FOR DELETE TO anon,authenticated
 USING(bucket_id<>'brandsub-notification-media');
-- Published assets are immutable through browser roles.

CREATE OR REPLACE FUNCTION public.brandsub_notification_send_rich(p_business_id uuid,p_request_id uuid,p_title text,p_body text,p_customer_id uuid DEFAULT NULL,p_image_path text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_message brandsub_notify.messages%ROWTYPE; v_count integer; v_push integer;
BEGIN
 PERFORM brandsub_notify.owner_check(p_business_id);
 IF p_request_id IS NULL OR length(btrim(coalesce(p_title,''))) NOT BETWEEN 1 AND 100 OR length(btrim(coalesce(p_body,''))) NOT BETWEEN 1 AND 1000 THEN
  RAISE EXCEPTION 'Enter a title (1-100) and message (1-1000 characters)' USING ERRCODE='22023'; END IF;
 IF p_image_path IS NOT NULL AND (length(p_image_path)>120 OR split_part(p_image_path,'/',1)<>p_business_id::text OR NOT public.brandsub_notification_media_owner(p_image_path) OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='brandsub-notification-media' AND name=p_image_path)) THEN
  RAISE EXCEPTION 'Upload a valid image belonging to this business first' USING ERRCODE='22023'; END IF;
 -- Serialize sends per business: enforce rate limit and prevent concurrent duplicate fan-out.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_business_id::text,741));
 SELECT * INTO v_message FROM brandsub_notify.messages WHERE business_id=p_business_id AND request_id=p_request_id;
 IF FOUND THEN
  IF v_message.sender_id<>auth.uid() OR v_message.title<>btrim(p_title) OR v_message.body<>btrim(p_body) OR v_message.target_id IS DISTINCT FROM p_customer_id OR v_message.image_path IS DISTINCT FROM p_image_path OR NOT v_message.push_preview THEN
   RAISE EXCEPTION 'Request ID already belongs to a different message' USING ERRCODE='22023'; END IF;
 ELSE
  IF EXISTS(SELECT 1 FROM brandsub_notify.messages WHERE business_id=p_business_id AND created_at>now()-interval '30 seconds') THEN
   RAISE EXCEPTION 'Wait 30 seconds before sending another message' USING ERRCODE='22023'; END IF;
  IF p_customer_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.brandsub_customer_accounts WHERE id=p_customer_id AND business_id=p_business_id AND account_status='active') THEN
   RAISE EXCEPTION 'Customer does not belong to this business or is blocked' USING ERRCODE='42501'; END IF;
  SELECT count(*) INTO v_count FROM public.brandsub_customer_accounts WHERE business_id=p_business_id AND account_status='active' AND (p_customer_id IS NULL OR id=p_customer_id);
  IF v_count=0 OR v_count>20000 THEN RAISE EXCEPTION 'Audience must contain 1-20000 active customers' USING ERRCODE='22023'; END IF;
  INSERT INTO brandsub_notify.messages(business_id,sender_id,request_id,title,body,target_id,image_path,push_preview)
   VALUES(p_business_id,auth.uid(),p_request_id,btrim(p_title),btrim(p_body),p_customer_id,p_image_path,true) RETURNING * INTO v_message;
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
 SELECT m.id,m.title,m.body,m.image_path,m.created_at,(SELECT count(*) FROM brandsub_notify.receipts r WHERE r.message_id=m.id) AS recipients,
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
  SELECT m.id,m.title,m.body,m.image_path,m.created_at,r.read_at FROM brandsub_notify.receipts r JOIN brandsub_notify.messages m ON m.id=r.message_id
  WHERE r.customer_id=v_customer AND m.business_id=p_business_id ORDER BY m.created_at DESC,m.id DESC LIMIT 30 OFFSET p_offset
 ) t; RETURN jsonb_build_object('items',v_rows,'unread',v_unread);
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
 'token',d.token,'business_id',d.business_id,'business_name',b.business_name,'title',m.title,'body',m.body,'image_path',m.image_path,'push_preview',m.push_preview)),'[]') INTO v_rows
 FROM claimed j JOIN brandsub_notify.messages m ON m.id=j.message_id JOIN brandsub_notify.devices d ON d.installation_id=j.installation_id JOIN public.businesses b ON b.id=d.business_id;
 RETURN v_rows;
END $$;
REVOKE ALL ON FUNCTION public.brandsub_notification_send_rich(uuid,uuid,text,text,uuid,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.brandsub_notification_send_rich(uuid,uuid,text,text,uuid,text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
