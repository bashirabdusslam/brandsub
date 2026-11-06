BEGIN;
CREATE SCHEMA IF NOT EXISTS brandsub_login_security;
REVOKE ALL ON SCHEMA brandsub_login_security FROM PUBLIC, anon, authenticated, service_role;
CREATE TABLE IF NOT EXISTS brandsub_login_security.limits (
 bucket_key text PRIMARY KEY CHECK (bucket_key ~ '^[0-9a-f]{64}$'),
 failures integer NOT NULL DEFAULT 0 CHECK (failures BETWEEN 0 AND 5),
 locked_until timestamptz,
 lease_id uuid,
 lease_until timestamptz,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE brandsub_login_security.limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE brandsub_login_security.limits FROM PUBLIC, anon, authenticated, service_role;

-- A short lease serializes password checks for the same account, including aliases.
CREATE OR REPLACE FUNCTION public.brandsub_customer_login_begin_v2(p_bucket_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r brandsub_login_security.limits%ROWTYPE; t timestamptz; lease uuid;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN
  RAISE EXCEPTION 'Backend access required' USING ERRCODE='42501';
 END IF;
 IF p_bucket_key IS NULL OR p_bucket_key !~ '^[0-9a-f]{64}$' THEN
  RAISE EXCEPTION 'Invalid login request';
 END IF;
 INSERT INTO brandsub_login_security.limits(bucket_key) VALUES(p_bucket_key) ON CONFLICT DO NOTHING;
 SELECT * INTO r FROM brandsub_login_security.limits WHERE bucket_key=p_bucket_key FOR UPDATE;
 t := clock_timestamp();
 IF r.locked_until > t THEN
  RETURN jsonb_build_object('allowed',false,'reason','locked','retry_after_seconds',greatest(1,ceil(extract(epoch FROM r.locked_until-t))::integer));
 END IF;
 IF r.locked_until IS NOT NULL THEN
  UPDATE brandsub_login_security.limits SET failures=0,locked_until=NULL,lease_id=NULL,lease_until=NULL WHERE bucket_key=p_bucket_key;
  r.failures:=0;r.lease_id:=NULL;r.lease_until:=NULL;
 END IF;
 IF r.lease_id IS NOT NULL AND r.lease_until > t THEN
  RETURN jsonb_build_object('allowed',false,'reason','busy','retry_after_seconds',2);
 END IF;
 lease:=pg_catalog.gen_random_uuid();
 UPDATE brandsub_login_security.limits SET lease_id=lease,lease_until=t+interval '90 seconds',updated_at=t WHERE bucket_key=p_bucket_key;
 RETURN jsonb_build_object('allowed',true,'lease_id',lease);
END;$$;

-- Only the authenticated backend reports verified credential outcomes.
CREATE OR REPLACE FUNCTION public.brandsub_customer_login_finish_v2(p_bucket_key text,p_lease_id uuid,p_outcome text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r brandsub_login_security.limits%ROWTYPE; t timestamptz; next_failures integer; until_time timestamptz;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN
  RAISE EXCEPTION 'Backend access required' USING ERRCODE='42501';
 END IF;
 IF p_bucket_key IS NULL OR p_bucket_key !~ '^[0-9a-f]{64}$' OR p_lease_id IS NULL OR p_outcome IS NULL OR p_outcome NOT IN ('success','invalid_credentials','neutral') THEN
  RAISE EXCEPTION 'Invalid login result';
 END IF;
 SELECT * INTO r FROM brandsub_login_security.limits WHERE bucket_key=p_bucket_key FOR UPDATE;
 t:=clock_timestamp();
 IF NOT FOUND OR r.lease_id IS DISTINCT FROM p_lease_id OR r.lease_until IS NULL OR r.lease_until <= t THEN
  RETURN jsonb_build_object('accepted',false);
 END IF;
 next_failures:=CASE WHEN p_outcome='success' THEN 0 WHEN p_outcome='invalid_credentials' THEN least(5,r.failures+1) ELSE r.failures END;
 until_time:=CASE WHEN next_failures>=5 THEN t+interval '10 minutes' ELSE NULL END;
 UPDATE brandsub_login_security.limits SET failures=next_failures,locked_until=until_time,lease_id=NULL,lease_until=NULL,updated_at=t WHERE bucket_key=p_bucket_key;
 RETURN jsonb_build_object('accepted',true,'locked',until_time IS NOT NULL,'retry_after_seconds',CASE WHEN until_time IS NOT NULL THEN 600 ELSE 0 END);
END;$$;
REVOKE ALL ON FUNCTION public.brandsub_customer_login_begin_v2(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.brandsub_customer_login_finish_v2(text,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.brandsub_customer_login_begin_v2(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.brandsub_customer_login_finish_v2(text,uuid,text) TO service_role;
-- Preserve the original gate and identity/provider RPCs for rollback compatibility.
NOTIFY pgrst, 'reload schema';
COMMIT;
