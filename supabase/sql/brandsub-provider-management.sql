BEGIN;
CREATE TABLE IF NOT EXISTS public.brandsub_customer_tiers(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), business_id uuid NOT NULL REFERENCES public.businesses(id),
 name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 60), UNIQUE(business_id,id));
CREATE UNIQUE INDEX IF NOT EXISTS brandsub_tier_name_unique ON public.brandsub_customer_tiers(business_id,lower(btrim(name)));
CREATE TABLE IF NOT EXISTS public.brandsub_customer_tier_members(
 customer_account_id uuid PRIMARY KEY REFERENCES public.brandsub_customer_accounts(id),
 business_id uuid NOT NULL REFERENCES public.businesses(id), tier_id uuid NOT NULL,
 FOREIGN KEY(business_id,tier_id) REFERENCES public.brandsub_customer_tiers(business_id,id));
CREATE TABLE IF NOT EXISTS public.brandsub_tier_data_prices(
 business_id uuid NOT NULL REFERENCES public.businesses(id),tier_id uuid NOT NULL,plan_id uuid NOT NULL REFERENCES public.brandsub_data_plans(id),
 selling_price numeric(16,2) NOT NULL CHECK(selling_price>0 AND selling_price::text NOT IN ('NaN','Infinity','-Infinity')),
 PRIMARY KEY(tier_id,plan_id), FOREIGN KEY(business_id,tier_id) REFERENCES public.brandsub_customer_tiers(business_id,id));
CREATE TABLE IF NOT EXISTS public.brandsub_owner_actions(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),business_id uuid NOT NULL REFERENCES public.businesses(id),
 actor_id uuid NOT NULL REFERENCES auth.users(id),request_id uuid NOT NULL,
 customer_account_id uuid REFERENCES public.brandsub_customer_accounts(id),
 action text NOT NULL,details jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(business_id,request_id));
CREATE TABLE IF NOT EXISTS public.brandsub_purchase_resolutions(
 business_id uuid NOT NULL REFERENCES public.businesses(id),service text NOT NULL CHECK(service IN ('data','airtime')),
 purchase_id uuid NOT NULL,outcome text NOT NULL CHECK(outcome IN ('successful','refunded')),
 action_id uuid NOT NULL UNIQUE REFERENCES public.brandsub_owner_actions(id),PRIMARY KEY(service,purchase_id));
ALTER TABLE public.brandsub_airtime_purchases ADD COLUMN IF NOT EXISTS refund_ledger_entry_id uuid UNIQUE REFERENCES public.brandsub_wallet_ledger(id);
ALTER TABLE public.brandsub_airtime_purchases DROP CONSTRAINT IF EXISTS brandsub_airtime_purchases_status_check;
ALTER TABLE public.brandsub_airtime_purchases ADD CONSTRAINT brandsub_airtime_purchases_status_check CHECK(status IN ('created','queued','processing','successful','review','refunded'));
ALTER TABLE public.brandsub_airtime_purchases DROP CONSTRAINT IF EXISTS brandsub_airtime_refund_shape;
ALTER TABLE public.brandsub_airtime_purchases ADD CONSTRAINT brandsub_airtime_refund_shape CHECK((status='refunded' AND refund_ledger_entry_id IS NOT NULL AND debit_ledger_entry_id IS NOT NULL AND refund_ledger_entry_id<>debit_ledger_entry_id) OR (status<>'refunded' AND refund_ledger_entry_id IS NULL));
CREATE OR REPLACE FUNCTION public.brandsub_reject_owner_audit_changes() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$BEGIN RAISE EXCEPTION 'Audit records cannot be changed' USING ERRCODE='42501';END;$$;
DROP TRIGGER IF EXISTS brandsub_owner_actions_immutable ON public.brandsub_owner_actions;
CREATE TRIGGER brandsub_owner_actions_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON public.brandsub_owner_actions FOR EACH STATEMENT EXECUTE FUNCTION public.brandsub_reject_owner_audit_changes();
DROP TRIGGER IF EXISTS brandsub_resolutions_immutable ON public.brandsub_purchase_resolutions;
CREATE TRIGGER brandsub_resolutions_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON public.brandsub_purchase_resolutions FOR EACH STATEMENT EXECUTE FUNCTION public.brandsub_reject_owner_audit_changes();
ALTER TABLE public.brandsub_customer_tiers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.brandsub_customer_tiers FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE public.brandsub_customer_tier_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.brandsub_customer_tier_members FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE public.brandsub_tier_data_prices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.brandsub_tier_data_prices FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE public.brandsub_owner_actions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.brandsub_owner_actions FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE public.brandsub_purchase_resolutions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.brandsub_purchase_resolutions FROM PUBLIC,anon,authenticated,service_role;

-- Effective price is private: customer identity comes from authenticated catalog / service executor.
CREATE OR REPLACE FUNCTION public.brandsub_effective_data_price(p_business_id uuid,p_customer_id uuid,p_plan_id uuid,p_default numeric)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce((SELECT x.selling_price FROM public.brandsub_customer_tier_members m
 JOIN public.brandsub_tier_data_prices x ON x.business_id=m.business_id AND x.tier_id=m.tier_id AND x.plan_id=p_plan_id
 WHERE m.business_id=p_business_id AND m.customer_account_id=p_customer_id),p_default);
$$;
REVOKE ALL ON FUNCTION public.brandsub_effective_data_price(uuid,uuid,uuid,numeric) FROM PUBLIC,anon,authenticated,service_role;
-- Serialize price changes against new data debits. Purchases already lock the customer row.
CREATE OR REPLACE FUNCTION public.brandsub_owner_manage(p_business_id uuid,p_request_id uuid,p_action text,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_old public.brandsub_owner_actions%ROWTYPE;v_customer public.brandsub_customer_accounts%ROWTYPE;
 v_wallet public.brandsub_customer_wallets%ROWTYPE;v_customer_id uuid;v_tier uuid;v_plan public.brandsub_data_plans%ROWTYPE;
 v_action uuid:=gen_random_uuid();v_ledger uuid:=gen_random_uuid();v_amount bigint;v_price numeric;v_detail jsonb;
 v_purchase uuid;v_service text;v_status text;v_attempts integer;v_debit uuid;v_order_wallet uuid;v_original public.brandsub_wallet_ledger%ROWTYPE;v_outcome text;
BEGIN
 PERFORM public.get_brandsub_owner_overview(p_business_id);
 IF p_request_id IS NULL OR p_action IS NULL OR p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' THEN RAISE EXCEPTION 'Invalid management request' USING ERRCODE='22023';END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_business_id::text||':'||p_request_id::text,0));
 SELECT * INTO v_old FROM public.brandsub_owner_actions WHERE business_id=p_business_id AND request_id=p_request_id;
 IF FOUND THEN
  IF v_old.action IS DISTINCT FROM p_action OR v_old.details->'request' IS DISTINCT FROM p_payload OR v_old.actor_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Request reference conflict' USING ERRCODE='22023';END IF;
  RETURN jsonb_build_object('success',true,'action_id',v_old.id,'already_exists',true);
 END IF;
 IF p_action IN ('credit','status','assign_tier','resolve') THEN
  v_customer_id:=(p_payload->>'customer_id')::uuid;
  SELECT * INTO v_customer FROM public.brandsub_customer_accounts WHERE id=v_customer_id AND business_id=p_business_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Customer unavailable' USING ERRCODE='42501';END IF;
 END IF;
 IF p_action='credit' THEN
  IF coalesce(p_payload->>'amount_kobo','')!~'^[1-9][0-9]{0,10}$' THEN RAISE EXCEPTION 'Invalid credit amount' USING ERRCODE='22023';END IF;
  v_amount:=(p_payload->>'amount_kobo')::bigint;
  IF v_amount>10000000000 OR coalesce(length(btrim(p_payload->>'reason')),0) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'Enter a reason and amount up to NGN 100000000' USING ERRCODE='22023';END IF;
  SELECT * INTO v_wallet FROM public.brandsub_customer_wallets WHERE customer_account_id=v_customer.id AND currency='NGN' AND status='active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Active NGN wallet required' USING ERRCODE='22023';END IF;
  INSERT INTO public.brandsub_wallet_ledger(id,wallet_id,operation,wallet_delta_kobo,clearing_account,idempotency_key,source,external_reference)
  VALUES(v_ledger,v_wallet.id,'funding',v_amount,'payment_clearing','owner-credit:'||v_action,'brandsub_owner_credit',v_action::text);
  v_detail:=jsonb_build_object('ledger_id',v_ledger,'amount_kobo',v_amount::text);
 ELSIF p_action='status' THEN
  IF p_payload->>'status' IS NULL OR p_payload->>'status' NOT IN ('active','blocked') OR coalesce(length(btrim(p_payload->>'reason')),0) NOT BETWEEN 5 AND 500 THEN RAISE EXCEPTION 'Choose status and give a reason' USING ERRCODE='22023';END IF;
  UPDATE public.brandsub_customer_accounts SET account_status=p_payload->>'status',updated_at=clock_timestamp() WHERE id=v_customer.id;
  v_detail:=jsonb_build_object('before',v_customer.account_status,'after',p_payload->>'status');
 ELSIF p_action='create_tier' THEN
  IF coalesce(length(btrim(p_payload->>'name')),0) NOT BETWEEN 1 AND 60 THEN RAISE EXCEPTION 'Enter a tier name' USING ERRCODE='22023';END IF;
  INSERT INTO public.brandsub_customer_tiers(business_id,name) VALUES(p_business_id,btrim(p_payload->>'name')) RETURNING id INTO v_tier;
  v_detail:=jsonb_build_object('tier_id',v_tier);
 ELSIF p_action='assign_tier' THEN
  v_tier:=nullif(p_payload->>'tier_id','')::uuid;
  IF v_tier IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.brandsub_customer_tiers WHERE id=v_tier AND business_id=p_business_id) THEN RAISE EXCEPTION 'Tier unavailable' USING ERRCODE='42501';END IF;
  SELECT jsonb_build_object('previous_tier_id',tier_id) INTO v_detail FROM public.brandsub_customer_tier_members WHERE customer_account_id=v_customer.id;
  DELETE FROM public.brandsub_customer_tier_members WHERE customer_account_id=v_customer.id;
  IF v_tier IS NOT NULL THEN INSERT INTO public.brandsub_customer_tier_members(customer_account_id,business_id,tier_id) VALUES(v_customer.id,p_business_id,v_tier);END IF;
  v_detail:=coalesce(v_detail,'{}'::jsonb)||jsonb_build_object('tier_id',v_tier);
 ELSIF p_action='tier_price' THEN
  v_tier:=(p_payload->>'tier_id')::uuid;
  -- Lock affected customers in stable order before plan; matches purchase customer -> plan ordering.
  PERFORM c.id FROM public.brandsub_customer_accounts c WHERE c.business_id=p_business_id ORDER BY c.id FOR UPDATE;
  IF NOT EXISTS(SELECT 1 FROM public.brandsub_customer_tiers WHERE id=v_tier AND business_id=p_business_id) THEN RAISE EXCEPTION 'Tier unavailable' USING ERRCODE='42501';END IF;
  SELECT * INTO v_plan FROM public.brandsub_data_plans WHERE id=(p_payload->>'plan_id')::uuid AND business_id=p_business_id FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Plan unavailable' USING ERRCODE='42501';END IF;
  IF nullif(p_payload->>'selling_price','') IS NULL THEN DELETE FROM public.brandsub_tier_data_prices WHERE tier_id=v_tier AND plan_id=v_plan.id;
  ELSE
   IF (p_payload->>'selling_price')!~'^[0-9]{1,14}(\.[0-9]{1,2})?$' THEN RAISE EXCEPTION 'Invalid tier price' USING ERRCODE='22023';END IF;
   v_price:=(p_payload->>'selling_price')::numeric;
   IF v_price<=0 OR v_plan.provider_price IS NULL OR v_plan.provider_price::text IN ('NaN','Infinity','-Infinity') OR v_plan.provider_price<=0 OR v_price<v_plan.provider_price OR v_price>90000000000000 THEN RAISE EXCEPTION 'Tier price must cover valid supplier cost' USING ERRCODE='22023';END IF;
   INSERT INTO public.brandsub_tier_data_prices(business_id,tier_id,plan_id,selling_price) VALUES(p_business_id,v_tier,v_plan.id,v_price)
   ON CONFLICT(tier_id,plan_id) DO UPDATE SET selling_price=excluded.selling_price;
  END IF;
  v_detail:=jsonb_build_object('tier_id',v_tier,'plan_id',v_plan.id,'selling_price',v_price);
 ELSIF p_action='resolve' THEN
  v_service:=p_payload->>'service';v_purchase:=(p_payload->>'purchase_id')::uuid;v_outcome:=p_payload->>'outcome';
  IF v_service IS NULL OR v_service NOT IN ('data','airtime') OR v_outcome IS NULL OR v_outcome NOT IN ('successful','refunded')
    OR coalesce(length(btrim(p_payload->>'evidence')),0) NOT BETWEEN 10 AND 1000 OR p_payload->>'verified' IS DISTINCT FROM 'true' THEN
   RAISE EXCEPTION 'Confirm supplier outcome and enter its evidence/reference' USING ERRCODE='22023';END IF;
  SELECT * INTO v_wallet FROM public.brandsub_customer_wallets WHERE customer_account_id=v_customer.id AND currency='NGN' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Wallet unavailable' USING ERRCODE='22023';END IF;
  IF v_service='data' THEN
   SELECT status,debit_ledger_entry_id,wallet_id,amount_kobo,processing_attempts INTO v_status,v_debit,v_order_wallet,v_amount,v_attempts FROM public.brandsub_data_purchases WHERE id=v_purchase AND business_id=p_business_id AND customer_account_id=v_customer.id FOR UPDATE;
  ELSE
   SELECT status,debit_ledger_entry_id,wallet_id,amount_kobo,processing_attempts INTO v_status,v_debit,v_order_wallet,v_amount,v_attempts FROM public.brandsub_airtime_purchases WHERE id=v_purchase AND business_id=p_business_id AND customer_account_id=v_customer.id FOR UPDATE;
  END IF;
  IF v_status IS NULL OR NOT (v_status IN ('review','pending') OR (v_status='queued' AND v_attempts=0 AND v_outcome='refunded')) OR v_debit IS NULL OR v_order_wallet IS DISTINCT FROM v_wallet.id THEN
   RAISE EXCEPTION 'Resolve reviewed/pending orders, or cancel an unsubmitted queued order with a refund. Processing orders must finish first.' USING ERRCODE='22023';END IF;
  SELECT * INTO v_original FROM public.brandsub_wallet_ledger WHERE id=v_debit;
  IF NOT FOUND OR v_original.wallet_id IS DISTINCT FROM v_wallet.id OR v_original.operation IS DISTINCT FROM 'purchase' OR v_original.wallet_delta_kobo IS DISTINCT FROM -v_amount OR v_original.source IS DISTINCT FROM 'brandsub_'||v_service OR v_original.external_reference IS DISTINCT FROM v_purchase::text THEN RAISE EXCEPTION 'Purchase debit mismatch' USING ERRCODE='22023';END IF;
  IF v_outcome='refunded' THEN
   IF EXISTS(SELECT 1 FROM public.brandsub_wallet_ledger WHERE original_entry_id=v_debit AND operation='refund') THEN RAISE EXCEPTION 'This debit already has a refund; investigate the existing record' USING ERRCODE='22023';END IF;
   INSERT INTO public.brandsub_wallet_ledger(id,wallet_id,operation,wallet_delta_kobo,clearing_account,idempotency_key,source,external_reference,original_entry_id)
   VALUES(v_ledger,v_wallet.id,'refund',v_amount,'purchase_clearing','owner-refund:'||v_purchase,'brandsub_owner_refund',v_purchase::text,v_debit);
  ELSE v_ledger:=NULL;END IF;
  IF v_service='data' THEN
   UPDATE public.brandsub_data_purchases SET status=v_outcome,refund_ledger_entry_id=v_ledger,last_result_code='owner_verified_'||v_outcome,completed_at=clock_timestamp(),updated_at=clock_timestamp() WHERE id=v_purchase;
  ELSE
   UPDATE public.brandsub_airtime_purchases SET status=v_outcome,refund_ledger_entry_id=v_ledger,last_result_code='owner_verified_'||v_outcome,completed_at=clock_timestamp(),updated_at=clock_timestamp() WHERE id=v_purchase;
  END IF;
  v_detail:=jsonb_build_object('before',v_status,'after',v_outcome,'ledger_id',v_ledger);
 ELSE RAISE EXCEPTION 'Unknown management action' USING ERRCODE='22023';END IF;
 INSERT INTO public.brandsub_owner_actions(id,business_id,actor_id,request_id,customer_account_id,action,details)
 VALUES(v_action,p_business_id,auth.uid(),p_request_id,v_customer_id,p_action,jsonb_build_object('request',p_payload,'result',v_detail));
 IF p_action='resolve' THEN INSERT INTO public.brandsub_purchase_resolutions(business_id,service,purchase_id,outcome,action_id) VALUES(p_business_id,v_service,v_purchase,v_outcome,v_action);END IF;
 RETURN jsonb_build_object('success',true,'action_id',v_action,'already_exists',false);
END;$$;

CREATE OR REPLACE FUNCTION public.brandsub_owner_customers(p_business_id uuid,p_search text DEFAULT '',p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE v_rows jsonb;
BEGIN
 PERFORM public.get_brandsub_owner_overview(p_business_id);
 IF p_offset IS NULL OR p_offset<0 OR p_offset>1000000 OR p_search IS NULL OR length(p_search)>100 THEN RAISE EXCEPTION 'Invalid filter' USING ERRCODE='22023';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO v_rows FROM(
  SELECT c.id,c.display_name,c.username,c.phone_number,c.account_status,m.tier_id,
   coalesce((SELECT sum(l.wallet_delta_kobo) FROM public.brandsub_customer_wallets w JOIN public.brandsub_wallet_ledger l ON l.wallet_id=w.id WHERE w.customer_account_id=c.id),0)::text AS balance_kobo
  FROM public.brandsub_customer_accounts c LEFT JOIN public.brandsub_customer_tier_members m ON m.customer_account_id=c.id AND m.business_id=p_business_id
  WHERE c.business_id=p_business_id AND (p_search='' OR strpos(lower(coalesce(c.display_name,'')||' '||coalesce(c.username,'')||' '||coalesce(c.phone_number,'')),lower(p_search))>0)
  ORDER BY c.created_at DESC,c.id LIMIT 50 OFFSET p_offset)x;
 RETURN jsonb_build_object('customers',v_rows,'tiers',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name) ORDER BY name),'[]') FROM public.brandsub_customer_tiers WHERE business_id=p_business_id),
 'prices',(SELECT coalesce(jsonb_agg(jsonb_build_object('tier_id',tier_id,'plan_id',plan_id,'selling_price',selling_price::text)),'[]') FROM public.brandsub_tier_data_prices WHERE business_id=p_business_id));
END;$$;

-- Private purchase projection: delivery status is distinct from a posted wallet debit.
CREATE OR REPLACE VIEW public.brandsub_management_orders WITH(security_invoker=true) AS
 SELECT 'data'::text service,id,business_id,customer_account_id,client_request_id,provider_request_reference,provider_code,phone_number,plan_name description,amount_kobo,status,review_reason,created_at FROM public.brandsub_data_purchases
 UNION ALL SELECT 'airtime',id,business_id,customer_account_id,client_request_id,provider_request_reference,provider_code,phone_number,network_code||' VTU',amount_kobo,status,review_reason,created_at FROM public.brandsub_airtime_purchases;
REVOKE ALL ON public.brandsub_management_orders FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.brandsub_owner_transactions(p_business_id uuid,p_status text DEFAULT '',p_customer_id uuid DEFAULT NULL,p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE v_orders jsonb;v_ledger jsonb;v_audit jsonb;
BEGIN
 PERFORM public.get_brandsub_owner_overview(p_business_id);
 IF p_offset IS NULL OR p_offset<0 OR p_offset>1000000 OR p_status IS NULL OR p_status NOT IN ('','pending','successful','refunded') THEN RAISE EXCEPTION 'Invalid filter' USING ERRCODE='22023';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO v_orders FROM(
  SELECT o.*,c.username,c.display_name FROM public.brandsub_management_orders o JOIN public.brandsub_customer_accounts c ON c.id=o.customer_account_id AND c.business_id=p_business_id
  WHERE o.business_id=p_business_id AND (p_customer_id IS NULL OR o.customer_account_id=p_customer_id)
   AND (p_status='' OR (p_status='pending' AND o.status IN ('created','queued','processing','pending','review')) OR o.status=p_status)
  ORDER BY o.created_at DESC,o.id LIMIT 50 OFFSET p_offset)x;
 SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO v_ledger FROM(
  SELECT l.id,c.id customer_account_id,c.username,l.operation,l.wallet_delta_kobo::text amount_kobo,l.source,l.external_reference,l.created_at
  FROM public.brandsub_wallet_ledger l JOIN public.brandsub_customer_wallets w ON w.id=l.wallet_id JOIN public.brandsub_customer_accounts c ON c.id=w.customer_account_id
  WHERE c.business_id=p_business_id AND (p_customer_id IS NULL OR c.id=p_customer_id) ORDER BY l.created_at DESC,l.id LIMIT 50 OFFSET p_offset)x;
 SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO v_audit FROM(
  SELECT id,actor_id,customer_account_id,action,details,created_at FROM public.brandsub_owner_actions WHERE business_id=p_business_id AND (p_customer_id IS NULL OR customer_account_id=p_customer_id) ORDER BY created_at DESC,id LIMIT 50 OFFSET p_offset)x;
 RETURN jsonb_build_object('orders',v_orders,'ledger',v_ledger,'audit',v_audit);
END;$$;
CREATE OR REPLACE FUNCTION public.brandsub_customer_purchase_history(p_business_id uuid,p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE v_customer uuid;v_result jsonb;
BEGIN
 SELECT c.id INTO v_customer FROM public.brandsub_customer_accounts c JOIN auth.users u ON u.id=c.user_id AND u.email_confirmed_at IS NOT NULL WHERE c.business_id=p_business_id AND c.user_id=auth.uid() AND c.account_status='active';
 IF v_customer IS NULL THEN RAISE EXCEPTION 'Active verified customer required' USING ERRCODE='42501';END IF;
 IF p_offset IS NULL OR p_offset<0 OR p_offset>1000000 THEN RAISE EXCEPTION 'Invalid page' USING ERRCODE='22023';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO v_result FROM(
 SELECT service,id,client_request_id,phone_number,description,amount_kobo::text amount_kobo,status,created_at FROM public.brandsub_management_orders
 WHERE business_id=p_business_id AND customer_account_id=v_customer ORDER BY created_at DESC,id LIMIT 50 OFFSET p_offset)x;
 RETURN jsonb_build_object('orders',v_result);
END;$$;

CREATE OR REPLACE FUNCTION public.brandsub_customer_catalog(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_services jsonb;
  v_customer uuid;
  v_plans jsonb;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.brandsub_customer_accounts c
    JOIN auth.users u ON u.id = c.user_id
    WHERE c.business_id = p_business_id AND c.user_id = v_user
      AND c.account_status = 'active' AND u.email_confirmed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Active customer account required' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = p_business_id AND b.status = 'active'
      AND EXISTS (SELECT 1 FROM public.brandsub_public_storefronts s
        WHERE s.business_id = b.id AND s.is_published = true)
      AND EXISTS (SELECT 1 FROM public.business_subscriptions s
        WHERE s.business_id = b.id AND s.status = 'active'
          AND s.starts_at <= now() AND s.expires_at > now())
  ) THEN
    RAISE EXCEPTION 'Provider is unavailable' USING ERRCODE = '42501';
  END IF;

  SELECT id INTO v_customer FROM public.brandsub_customer_accounts WHERE business_id=p_business_id AND user_id=v_user AND account_status='active';

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'service_code', v.code, 'is_enabled', EXISTS (
      SELECT 1 FROM public.brandsub_business_services s
      WHERE s.business_id = p_business_id AND s.service_code = v.code
        AND s.is_enabled = true
    )) ORDER BY v.position), '[]'::jsonb)
  INTO v_services
  FROM (VALUES ('data',1),('airtime',2),('cable',3),('electricity',4)) v(code,position);

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'network_code', p.network_code,
    'plan_name', p.plan_name,
    'plan_type', p.plan_type,
    'validity', p.validity,
    'selling_price', public.brandsub_effective_data_price(p_business_id,v_customer,p.id,p.selling_price)::text
  ) ORDER BY p.network_code, public.brandsub_effective_data_price(p_business_id,v_customer,p.id,p.selling_price), p.plan_name, p.id), '[]'::jsonb)
  INTO v_plans
  FROM public.brandsub_data_plans p
  WHERE p.business_id = p_business_id AND p.is_enabled = true
    AND p.provider_code IN ('mkkdata','smeplug')
    AND p.network_code IN ('mtn','airtel','glo','9mobile')
    AND ((p.provider_code='mkkdata' AND p.provider_plan_id ~ '^[1-9][0-9]{0,14}$')
      OR (p.provider_code='smeplug' AND p.provider_plan_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$'))
    AND public.brandsub_effective_data_price(p_business_id,v_customer,p.id,p.selling_price)<=90000000000000 AND p.provider_price<=90000000000000
    AND public.brandsub_effective_data_price(p_business_id,v_customer,p.id,p.selling_price)*100=trunc(public.brandsub_effective_data_price(p_business_id,v_customer,p.id,p.selling_price)*100) AND p.provider_price*100=trunc(p.provider_price*100)
    AND public.brandsub_effective_data_price(p_business_id,v_customer,p.id,p.selling_price) > 0
    AND public.brandsub_effective_data_price(p_business_id,v_customer,p.id,p.selling_price)::text NOT IN ('NaN','Infinity','-Infinity')
    AND (p.provider_verified_at IS NOT NULL OR
      (p.catalog_source = 'manual' AND p.manual_confirmed_at IS NOT NULL))
    AND p.provider_price > 0 AND public.brandsub_effective_data_price(p_business_id,v_customer,p.id,p.selling_price) >= p.provider_price
    AND p.provider_price::text NOT IN ('NaN','Infinity','-Infinity')
    AND EXISTS (SELECT 1 FROM public.brandsub_business_provider_routes r
      WHERE r.business_id = p_business_id AND r.service_code = 'data'
        AND r.provider_code = p.provider_code)
    AND EXISTS (SELECT 1 FROM public.brandsub_provider_credentials k
      WHERE k.business_id = p_business_id AND k.provider_code = p.provider_code
        AND k.connection_status = 'connected' AND k.key_version=1
        AND length(k.encrypted_token)>0 AND length(k.encryption_iv)>0)
    AND EXISTS (SELECT 1 FROM public.brandsub_business_services s
      WHERE s.business_id = p_business_id AND s.service_code = 'data'
        AND s.is_enabled = true);

  RETURN jsonb_build_object('business_id',p_business_id,'services',v_services,'plans',v_plans);
END;
$function$;

REVOKE ALL ON FUNCTION public.brandsub_customer_catalog(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.brandsub_customer_catalog(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.brandsub_data_purchase_begin(p_user_id uuid, p_business_id uuid, p_plan_id uuid, p_phone_number text, p_pin text, p_client_request_id uuid, p_expected_amount_kobo bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_customer uuid;
  v_wallet public.brandsub_customer_wallets%ROWTYPE;
  v_pin public.brandsub_customer_transaction_pins%ROWTYPE;
  v_plan public.brandsub_data_plans%ROWTYPE;
  v_existing public.brandsub_data_purchases%ROWTYPE;

  v_credential_id uuid;
  v_route text;
  v_enabled boolean;
  v_amount bigint;
  v_cost bigint;
  v_balance numeric;
  v_attempts integer;
  v_now timestamptz;

  v_purchase_id uuid := gen_random_uuid();
  v_debit_id uuid := gen_random_uuid();
  v_reference text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL
     OR p_business_id IS NULL
     OR p_plan_id IS NULL
     OR p_client_request_id IS NULL
     OR p_expected_amount_kobo IS NULL
     OR p_expected_amount_kobo <= 0
     OR p_phone_number IS NULL
     OR p_phone_number !~ '^0[789][0-9]{9}$'
     OR p_pin IS NULL
     OR p_pin !~ '^[0-9]{4}$' THEN
    RAISE EXCEPTION 'Invalid purchase request'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = p_user_id
      AND u.email_confirmed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Verified customer required'
      USING ERRCODE = '42501';
  END IF;

  -- Serializes requests for this customer, including duplicate retries.
  SELECT a.id
  INTO v_customer
  FROM public.brandsub_customer_accounts a
  WHERE a.user_id = p_user_id
    AND a.business_id = p_business_id
    AND a.account_status = 'active'
  FOR UPDATE;

  IF v_customer IS NULL THEN
    RAISE EXCEPTION 'Customer account unavailable'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.brandsub_data_purchases
  WHERE customer_account_id = v_customer
    AND client_request_id = p_client_request_id;

  IF FOUND THEN
    IF v_existing.business_id <> p_business_id
       OR v_existing.plan_id <> p_plan_id
       OR v_existing.phone_number <> p_phone_number
       OR v_existing.amount_kobo <> p_expected_amount_kobo THEN
      RETURN jsonb_build_object(
        'success', false,
        'code', 'request_conflict',
        'message', 'This request ID belongs to a different purchase.'
      );
    END IF;

    RETURN jsonb_build_object(
      'success', true,
      'already_exists', true,
      'purchase_id', v_existing.id,
      'status', v_existing.status,
      'amount_kobo', v_existing.amount_kobo::text
    );
  END IF;

  SELECT s.data_enabled
  INTO v_enabled
  FROM public.brandsub_purchase_settings s
  WHERE s.business_id = p_business_id
  FOR SHARE;

  IF v_enabled IS DISTINCT FROM true THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'purchases_disabled',
      'message', 'Data purchases are not enabled yet.'
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = p_business_id
      AND b.status = 'active'
      AND EXISTS (
        SELECT 1
        FROM public.brandsub_public_storefronts s
        WHERE s.business_id = b.id
          AND s.is_published = true
      )
      AND EXISTS (
        SELECT 1
        FROM public.business_subscriptions s
        WHERE s.business_id = b.id
          AND s.status = 'active'
          AND s.starts_at <= now()
          AND s.expires_at > now()
      )
  ) THEN
    RAISE EXCEPTION 'Provider is unavailable'
      USING ERRCODE = '42501';
  END IF;

  SELECT s.is_enabled INTO v_enabled
  FROM public.brandsub_business_services s
  WHERE s.business_id=p_business_id AND s.service_code='data' FOR SHARE;
  IF v_enabled IS DISTINCT FROM true THEN
    RETURN jsonb_build_object('success',false,'code','service_disabled',
      'message','Your provider has disabled Buy Data.');
  END IF;

  SELECT *
  INTO v_plan
  FROM public.brandsub_data_plans
  WHERE id = p_plan_id
    AND business_id = p_business_id
    AND is_enabled = true
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data plan unavailable';
  END IF;

  IF v_plan.provider_code IS NULL OR v_plan.provider_code <> 'mkkdata' THEN
    RETURN jsonb_build_object('success',false,'code','supplier_unavailable',
      'message','This data supplier is not available. Contact your provider.');
  END IF;
  IF v_plan.network_code NOT IN ('mtn','airtel','glo','9mobile')
     OR v_plan.network_code IS NULL OR v_plan.provider_plan_id IS NULL
     OR (v_plan.provider_code='mkkdata' AND v_plan.provider_plan_id !~ '^[1-9][0-9]{0,14}$')
     OR (v_plan.provider_code='smeplug' AND v_plan.provider_plan_id !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$') THEN
    RETURN jsonb_build_object('success',false,'code','plan_unavailable',
      'message','The supplier plan details require correction. Contact your provider.');
  END IF;

  SELECT r.provider_code
  INTO STRICT v_route
  FROM public.brandsub_business_provider_routes r
  WHERE r.business_id = p_business_id
    AND r.service_code = 'data'
  FOR SHARE;

  IF v_route <> v_plan.provider_code THEN
    RAISE EXCEPTION 'Data plan does not match the configured supplier';
  END IF;

  SELECT c.id
  INTO STRICT v_credential_id
  FROM public.brandsub_provider_credentials c
  WHERE c.business_id = p_business_id
    AND c.provider_code = v_plan.provider_code
    AND c.connection_status = 'connected'
    AND c.key_version = 1
    AND length(c.encrypted_token) > 0
    AND length(c.encryption_iv) > 0
  FOR SHARE;

  IF v_plan.provider_verified_at IS NULL
     AND (v_plan.catalog_source IS DISTINCT FROM 'manual' OR v_plan.manual_confirmed_at IS NULL) THEN
    RAISE EXCEPTION 'Confirm this data plan before enabling purchases';
  END IF;

  v_plan.selling_price := public.brandsub_effective_data_price(p_business_id,v_customer,v_plan.id,v_plan.selling_price);
  IF v_plan.selling_price IS NULL
     OR v_plan.provider_price IS NULL
     OR v_plan.selling_price::text IN ('NaN', 'Infinity', '-Infinity')
     OR v_plan.provider_price::text IN ('NaN', 'Infinity', '-Infinity')
     OR v_plan.selling_price <= 0
     OR v_plan.provider_price <= 0
     OR v_plan.selling_price < v_plan.provider_price
     OR v_plan.selling_price > 90000000000000
     OR v_plan.provider_price > 90000000000000
     OR v_plan.selling_price * 100
        <> trunc(v_plan.selling_price * 100)
     OR v_plan.provider_price * 100
        <> trunc(v_plan.provider_price * 100) THEN
    RAISE EXCEPTION 'Invalid plan pricing';
  END IF;

  v_amount := (v_plan.selling_price * 100)::bigint;
  v_cost := (v_plan.provider_price * 100)::bigint;

  -- The client confirms the displayed price but cannot choose the debit.
  IF p_expected_amount_kobo <> v_amount THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'price_changed',
      'message', 'The price changed. Refresh the plan before purchasing.',
      'amount_kobo', v_amount::text
    );
  END IF;

  SELECT *
  INTO v_pin
  FROM public.brandsub_customer_transaction_pins
  WHERE customer_account_id = v_customer
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'pin_required',
      'message', 'Create your transaction PIN first.'
    );
  END IF;

  v_now := clock_timestamp();

  IF v_pin.locked_until > v_now THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'pin_locked',
      'message', 'Too many incorrect PIN attempts. Try again later.',
      'locked_until', v_pin.locked_until
    );
  END IF;

  IF extensions.crypt(p_pin, v_pin.pin_hash)
     IS DISTINCT FROM v_pin.pin_hash THEN

    v_attempts := CASE
      WHEN v_pin.locked_until IS NOT NULL
        AND v_pin.locked_until <= v_now
      THEN 0
      ELSE v_pin.failed_attempts
    END + 1;

    UPDATE public.brandsub_customer_transaction_pins
    SET failed_attempts = v_attempts,
        locked_until = CASE
          WHEN v_attempts >= 5
          THEN v_now + interval '15 minutes'
          ELSE NULL
        END,
        updated_at = v_now
    WHERE customer_account_id = v_customer;

    -- Returning preserves the failed-attempt counter.
    RETURN jsonb_build_object(
      'success', false,
      'code', CASE
        WHEN v_attempts >= 5 THEN 'pin_locked'
        ELSE 'incorrect_pin'
      END,
      'message', 'Incorrect transaction PIN.',
      'attempts_remaining', greatest(0, 5 - v_attempts)
    );
  END IF;

  SELECT *
  INTO v_wallet
  FROM public.brandsub_customer_wallets
  WHERE customer_account_id = v_customer
    AND currency = 'NGN'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wallet unavailable';
  END IF;

  IF v_wallet.status <> 'active' THEN
    RAISE EXCEPTION 'Wallet is not available for purchases';
  END IF;

  SELECT coalesce(sum(wallet_delta_kobo), 0)
  INTO v_balance
  FROM public.brandsub_wallet_ledger
  WHERE wallet_id = v_wallet.id;

  IF v_balance < v_amount THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'insufficient_balance',
      'message', 'Insufficient wallet balance.'
    );
  END IF;

  v_reference :=
    'bsdata_' || replace(v_purchase_id::text, '-', '');

  INSERT INTO public.brandsub_data_purchases (
    id,
    business_id,
    customer_account_id,
    wallet_id,
    plan_id,
    credential_id,
    client_request_id,
    provider_code,
    provider_plan_id,
    network_code,
    plan_name,
    phone_number,
    amount_kobo,
    provider_cost_kobo,
    provider_request_reference,
    status
  )
  VALUES (
    v_purchase_id,
    p_business_id,
    v_customer,
    v_wallet.id,
    v_plan.id,
    v_credential_id,
    p_client_request_id,
    v_plan.provider_code,
    v_plan.provider_plan_id,
    v_plan.network_code,
    v_plan.plan_name,
    p_phone_number,
    v_amount,
    v_cost,
    v_reference,
    'created'
  );

  INSERT INTO public.brandsub_wallet_ledger (
    id,
    wallet_id,
    operation,
    wallet_delta_kobo,
    clearing_account,
    idempotency_key,
    source,
    external_reference
  )
  VALUES (
    v_debit_id,
    v_wallet.id,
    'purchase',
    -v_amount,
    'purchase_clearing',
    'data-purchase:' || v_purchase_id::text,
    'brandsub_data',
    v_purchase_id::text
  );

  UPDATE public.brandsub_data_purchases
  SET status = 'queued',
      debit_ledger_entry_id = v_debit_id,
      next_check_at = now(),
      updated_at = now()
  WHERE id = v_purchase_id;

  UPDATE public.brandsub_customer_transaction_pins
  SET failed_attempts = 0,
      locked_until = NULL,
      updated_at = now()
  WHERE customer_account_id = v_customer;

  RETURN jsonb_build_object(
    'success', true,
    'already_exists', false,
    'purchase_id', v_purchase_id,
    'status', 'queued',
    'amount_kobo', v_amount::text
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.brandsub_data_purchase_begin(uuid,uuid,uuid,text,text,uuid,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.brandsub_data_purchase_begin(uuid,uuid,uuid,text,text,uuid,bigint) TO service_role;
CREATE OR REPLACE FUNCTION public.brandsub_data_purchase_begin_v2(p_user_id uuid, p_business_id uuid, p_plan_id uuid, p_phone_number text, p_pin text, p_client_request_id uuid, p_expected_amount_kobo bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_customer uuid;
  v_wallet public.brandsub_customer_wallets%ROWTYPE;
  v_pin public.brandsub_customer_transaction_pins%ROWTYPE;
  v_plan public.brandsub_data_plans%ROWTYPE;
  v_existing public.brandsub_data_purchases%ROWTYPE;

  v_credential_id uuid;
  v_route text;
  v_enabled boolean;
  v_amount bigint;
  v_cost bigint;
  v_balance numeric;
  v_attempts integer;
  v_now timestamptz;

  v_purchase_id uuid := gen_random_uuid();
  v_debit_id uuid := gen_random_uuid();
  v_reference text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL
     OR p_business_id IS NULL
     OR p_plan_id IS NULL
     OR p_client_request_id IS NULL
     OR p_expected_amount_kobo IS NULL
     OR p_expected_amount_kobo <= 0
     OR p_phone_number IS NULL
     OR p_phone_number !~ '^0[789][0-9]{9}$'
     OR p_pin IS NULL
     OR p_pin !~ '^[0-9]{4}$' THEN
    RAISE EXCEPTION 'Invalid purchase request'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = p_user_id
      AND u.email_confirmed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Verified customer required'
      USING ERRCODE = '42501';
  END IF;

  -- Serializes requests for this customer, including duplicate retries.
  SELECT a.id
  INTO v_customer
  FROM public.brandsub_customer_accounts a
  WHERE a.user_id = p_user_id
    AND a.business_id = p_business_id
    AND a.account_status = 'active'
  FOR UPDATE;

  IF v_customer IS NULL THEN
    RAISE EXCEPTION 'Customer account unavailable'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.brandsub_data_purchases
  WHERE customer_account_id = v_customer
    AND client_request_id = p_client_request_id;

  IF FOUND THEN
    IF v_existing.business_id <> p_business_id
       OR v_existing.plan_id <> p_plan_id
       OR v_existing.phone_number <> p_phone_number
       OR v_existing.amount_kobo <> p_expected_amount_kobo THEN
      RETURN jsonb_build_object(
        'success', false,
        'code', 'request_conflict',
        'message', 'This request ID belongs to a different purchase.'
      );
    END IF;

    RETURN jsonb_build_object(
      'success', true,
      'already_exists', true,
      'purchase_id', v_existing.id,
      'status', v_existing.status,
      'amount_kobo', v_existing.amount_kobo::text
    );
  END IF;

  SELECT s.data_enabled
  INTO v_enabled
  FROM public.brandsub_purchase_settings s
  WHERE s.business_id = p_business_id
  FOR SHARE;

  IF v_enabled IS DISTINCT FROM true THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'purchases_disabled',
      'message', 'Data purchases are not enabled yet.'
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = p_business_id
      AND b.status = 'active'
      AND EXISTS (
        SELECT 1
        FROM public.brandsub_public_storefronts s
        WHERE s.business_id = b.id
          AND s.is_published = true
      )
      AND EXISTS (
        SELECT 1
        FROM public.business_subscriptions s
        WHERE s.business_id = b.id
          AND s.status = 'active'
          AND s.starts_at <= now()
          AND s.expires_at > now()
      )
  ) THEN
    RAISE EXCEPTION 'Provider is unavailable'
      USING ERRCODE = '42501';
  END IF;

  SELECT s.is_enabled INTO v_enabled
  FROM public.brandsub_business_services s
  WHERE s.business_id=p_business_id AND s.service_code='data' FOR SHARE;
  IF v_enabled IS DISTINCT FROM true THEN
    RETURN jsonb_build_object('success',false,'code','service_disabled',
      'message','Your provider has disabled Buy Data.');
  END IF;

  SELECT *
  INTO v_plan
  FROM public.brandsub_data_plans
  WHERE id = p_plan_id
    AND business_id = p_business_id
    AND is_enabled = true
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data plan unavailable';
  END IF;

  IF v_plan.provider_code IS NULL OR v_plan.provider_code NOT IN ('mkkdata','smeplug') THEN
    RETURN jsonb_build_object('success',false,'code','supplier_unavailable',
      'message','This data supplier is not available. Contact your provider.');
  END IF;
  IF v_plan.network_code NOT IN ('mtn','airtel','glo','9mobile')
     OR v_plan.network_code IS NULL OR v_plan.provider_plan_id IS NULL
     OR (v_plan.provider_code='mkkdata' AND v_plan.provider_plan_id !~ '^[1-9][0-9]{0,14}$')
     OR (v_plan.provider_code='smeplug' AND v_plan.provider_plan_id !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$') THEN
    RETURN jsonb_build_object('success',false,'code','plan_unavailable',
      'message','The supplier plan details require correction. Contact your provider.');
  END IF;

  SELECT r.provider_code
  INTO STRICT v_route
  FROM public.brandsub_business_provider_routes r
  WHERE r.business_id = p_business_id
    AND r.service_code = 'data'
  FOR SHARE;

  IF v_route <> v_plan.provider_code THEN
    RAISE EXCEPTION 'Data plan does not match the configured supplier';
  END IF;

  SELECT c.id
  INTO STRICT v_credential_id
  FROM public.brandsub_provider_credentials c
  WHERE c.business_id = p_business_id
    AND c.provider_code = v_plan.provider_code
    AND c.connection_status = 'connected'
    AND c.key_version = 1
    AND length(c.encrypted_token) > 0
    AND length(c.encryption_iv) > 0
  FOR SHARE;

  IF v_plan.provider_verified_at IS NULL
     AND (v_plan.catalog_source IS DISTINCT FROM 'manual' OR v_plan.manual_confirmed_at IS NULL) THEN
    RAISE EXCEPTION 'Confirm this data plan before enabling purchases';
  END IF;

  v_plan.selling_price := public.brandsub_effective_data_price(p_business_id,v_customer,v_plan.id,v_plan.selling_price);
  IF v_plan.selling_price IS NULL
     OR v_plan.provider_price IS NULL
     OR v_plan.selling_price::text IN ('NaN', 'Infinity', '-Infinity')
     OR v_plan.provider_price::text IN ('NaN', 'Infinity', '-Infinity')
     OR v_plan.selling_price <= 0
     OR v_plan.provider_price <= 0
     OR v_plan.selling_price < v_plan.provider_price
     OR v_plan.selling_price > 90000000000000
     OR v_plan.provider_price > 90000000000000
     OR v_plan.selling_price * 100
        <> trunc(v_plan.selling_price * 100)
     OR v_plan.provider_price * 100
        <> trunc(v_plan.provider_price * 100) THEN
    RAISE EXCEPTION 'Invalid plan pricing';
  END IF;

  v_amount := (v_plan.selling_price * 100)::bigint;
  v_cost := (v_plan.provider_price * 100)::bigint;

  -- The client confirms the displayed price but cannot choose the debit.
  IF p_expected_amount_kobo <> v_amount THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'price_changed',
      'message', 'The price changed. Refresh the plan before purchasing.',
      'amount_kobo', v_amount::text
    );
  END IF;

  SELECT *
  INTO v_pin
  FROM public.brandsub_customer_transaction_pins
  WHERE customer_account_id = v_customer
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'pin_required',
      'message', 'Create your transaction PIN first.'
    );
  END IF;

  v_now := clock_timestamp();

  IF v_pin.locked_until > v_now THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'pin_locked',
      'message', 'Too many incorrect PIN attempts. Try again later.',
      'locked_until', v_pin.locked_until
    );
  END IF;

  IF extensions.crypt(p_pin, v_pin.pin_hash)
     IS DISTINCT FROM v_pin.pin_hash THEN

    v_attempts := CASE
      WHEN v_pin.locked_until IS NOT NULL
        AND v_pin.locked_until <= v_now
      THEN 0
      ELSE v_pin.failed_attempts
    END + 1;

    UPDATE public.brandsub_customer_transaction_pins
    SET failed_attempts = v_attempts,
        locked_until = CASE
          WHEN v_attempts >= 5
          THEN v_now + interval '15 minutes'
          ELSE NULL
        END,
        updated_at = v_now
    WHERE customer_account_id = v_customer;

    -- Returning preserves the failed-attempt counter.
    RETURN jsonb_build_object(
      'success', false,
      'code', CASE
        WHEN v_attempts >= 5 THEN 'pin_locked'
        ELSE 'incorrect_pin'
      END,
      'message', 'Incorrect transaction PIN.',
      'attempts_remaining', greatest(0, 5 - v_attempts)
    );
  END IF;

  SELECT *
  INTO v_wallet
  FROM public.brandsub_customer_wallets
  WHERE customer_account_id = v_customer
    AND currency = 'NGN'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wallet unavailable';
  END IF;

  IF v_wallet.status <> 'active' THEN
    RAISE EXCEPTION 'Wallet is not available for purchases';
  END IF;

  SELECT coalesce(sum(wallet_delta_kobo), 0)
  INTO v_balance
  FROM public.brandsub_wallet_ledger
  WHERE wallet_id = v_wallet.id;

  IF v_balance < v_amount THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'insufficient_balance',
      'message', 'Insufficient wallet balance.'
    );
  END IF;

  v_reference :=
    'bsdata_' || replace(v_purchase_id::text, '-', '');

  INSERT INTO public.brandsub_data_purchases (
    id,
    business_id,
    customer_account_id,
    wallet_id,
    plan_id,
    credential_id,
    client_request_id,
    provider_code,
    provider_plan_id,
    network_code,
    plan_name,
    phone_number,
    amount_kobo,
    provider_cost_kobo,
    provider_request_reference,
    status
  )
  VALUES (
    v_purchase_id,
    p_business_id,
    v_customer,
    v_wallet.id,
    v_plan.id,
    v_credential_id,
    p_client_request_id,
    v_plan.provider_code,
    v_plan.provider_plan_id,
    v_plan.network_code,
    v_plan.plan_name,
    p_phone_number,
    v_amount,
    v_cost,
    v_reference,
    'created'
  );

  INSERT INTO public.brandsub_wallet_ledger (
    id,
    wallet_id,
    operation,
    wallet_delta_kobo,
    clearing_account,
    idempotency_key,
    source,
    external_reference
  )
  VALUES (
    v_debit_id,
    v_wallet.id,
    'purchase',
    -v_amount,
    'purchase_clearing',
    'data-purchase:' || v_purchase_id::text,
    'brandsub_data',
    v_purchase_id::text
  );

  UPDATE public.brandsub_data_purchases
  SET status = 'queued',
      debit_ledger_entry_id = v_debit_id,
      next_check_at = now(),
      updated_at = now()
  WHERE id = v_purchase_id;

  UPDATE public.brandsub_customer_transaction_pins
  SET failed_attempts = 0,
      locked_until = NULL,
      updated_at = now()
  WHERE customer_account_id = v_customer;

  RETURN jsonb_build_object(
    'success', true,
    'already_exists', false,
    'purchase_id', v_purchase_id,
    'status', 'queued',
    'amount_kobo', v_amount::text
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.brandsub_data_purchase_begin_v2(uuid,uuid,uuid,text,text,uuid,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.brandsub_data_purchase_begin_v2(uuid,uuid,uuid,text,text,uuid,bigint) TO service_role;
REVOKE ALL ON FUNCTION public.brandsub_owner_manage(uuid,uuid,text,jsonb) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.brandsub_owner_manage(uuid,uuid,text,jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.brandsub_owner_customers(uuid,text,integer) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.brandsub_owner_customers(uuid,text,integer) TO authenticated;
REVOKE ALL ON FUNCTION public.brandsub_owner_transactions(uuid,text,uuid,integer) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.brandsub_owner_transactions(uuid,text,uuid,integer) TO authenticated;
REVOKE ALL ON FUNCTION public.brandsub_customer_purchase_history(uuid,integer) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.brandsub_customer_purchase_history(uuid,integer) TO authenticated;
COMMIT;
