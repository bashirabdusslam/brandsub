BEGIN;
CREATE TABLE IF NOT EXISTS public.brandsub_airtime_settings (
  business_id uuid PRIMARY KEY REFERENCES public.businesses(id) ON DELETE CASCADE,
  is_enabled boolean NOT NULL DEFAULT false,
  min_amount_kobo bigint NOT NULL DEFAULT 10000,
  max_amount_kobo bigint NOT NULL DEFAULT 500000,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brandsub_airtime_limits CHECK(min_amount_kobo>=100 AND max_amount_kobo<=10000000 AND min_amount_kobo<=max_amount_kobo AND min_amount_kobo%100=0 AND max_amount_kobo%100=0)
);
CREATE TABLE IF NOT EXISTS public.brandsub_airtime_purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE RESTRICT,
  customer_account_id uuid NOT NULL REFERENCES public.brandsub_customer_accounts(id) ON DELETE RESTRICT,
  wallet_id uuid NOT NULL REFERENCES public.brandsub_customer_wallets(id) ON DELETE RESTRICT,
  credential_id uuid NOT NULL REFERENCES public.brandsub_provider_credentials(id) ON DELETE RESTRICT,
  client_request_id uuid NOT NULL,
  provider_code text NOT NULL CHECK(provider_code='mkkdata'),
  network_code text NOT NULL CHECK(network_code IN ('mtn','airtel','glo','9mobile')),
  airtime_type text NOT NULL DEFAULT 'VTU' CHECK(airtime_type='VTU'),
  phone_number text NOT NULL CHECK(phone_number ~ '^0[789][0-9]{9}$'),
  amount_kobo bigint NOT NULL CHECK(amount_kobo BETWEEN 100 AND 10000000 AND amount_kobo%100=0),
  provider_cost_kobo bigint CHECK(provider_cost_kobo BETWEEN 0 AND amount_kobo),
  provider_request_reference text NOT NULL UNIQUE CHECK(provider_request_reference ~ '^bsair_[0-9a-f]{32}$'),
  status text NOT NULL DEFAULT 'created' CHECK(status IN ('created','queued','processing','successful','review')),
  debit_ledger_entry_id uuid UNIQUE REFERENCES public.brandsub_wallet_ledger(id) ON DELETE RESTRICT,
  processing_token uuid,
  processing_attempts integer NOT NULL DEFAULT 0 CHECK(processing_attempts BETWEEN 0 AND 1),
  processing_started_at timestamptz,
  last_result_code text,
  review_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE(customer_account_id,client_request_id),
  CHECK(status IN ('created','review') OR debit_ledger_entry_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS brandsub_airtime_customer_created ON public.brandsub_airtime_purchases(customer_account_id,created_at DESC);
ALTER TABLE public.brandsub_airtime_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brandsub_airtime_purchases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.brandsub_airtime_settings,public.brandsub_airtime_purchases FROM PUBLIC,anon,authenticated,service_role;

-- Private snapshot shared by the owner control and customer availability check.
CREATE OR REPLACE FUNCTION public.brandsub_airtime_setup_snapshot(p_business_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('business_id',p_business_id,
   'is_enabled',coalesce(s.is_enabled,false),
   'min_amount_kobo',coalesce(s.min_amount_kobo,10000)::text,
   'max_amount_kobo',coalesce(s.max_amount_kobo,500000)::text,
   'provider_code',r.provider_code,
   'connection_ready',EXISTS(SELECT 1 FROM public.brandsub_provider_credentials k WHERE k.business_id=p_business_id AND k.provider_code=r.provider_code AND k.connection_status='connected' AND k.key_version=1 AND length(k.encrypted_token)>0 AND length(k.encryption_iv)>0),
   'service_enabled',EXISTS(SELECT 1 FROM public.brandsub_business_services x WHERE x.business_id=p_business_id AND x.service_code='airtime' AND x.is_enabled=true),
   'published',EXISTS(SELECT 1 FROM public.brandsub_public_storefronts x WHERE x.business_id=p_business_id AND x.is_published=true))
 FROM (SELECT (SELECT x.provider_code FROM public.brandsub_business_provider_routes x WHERE x.business_id=p_business_id AND x.service_code='airtime') AS provider_code) r
 LEFT JOIN public.brandsub_airtime_settings s ON s.business_id=p_business_id;
$$;
REVOKE ALL ON FUNCTION public.brandsub_airtime_setup_snapshot(uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.brandsub_owner_airtime_settings_get(p_business_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM public.get_brandsub_owner_overview(p_business_id);
 RETURN public.brandsub_airtime_setup_snapshot(p_business_id);
END; $$;

CREATE OR REPLACE FUNCTION public.brandsub_owner_airtime_settings_save(p_business_id uuid,p_is_enabled boolean,p_min_naira integer,p_max_naira integer,p_expected_provider_code text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_setup jsonb;
BEGIN
 PERFORM public.get_brandsub_owner_overview(p_business_id);
 IF p_is_enabled IS NULL OR p_min_naira IS NULL OR p_max_naira IS NULL OR p_min_naira<1 OR p_max_naira>100000 OR p_min_naira>p_max_naira THEN
  RAISE EXCEPTION 'Choose whole-naira limits between 1 and 100000' USING ERRCODE='22023';
 END IF;
 PERFORM b.id FROM public.businesses b WHERE b.id=p_business_id FOR UPDATE;
 v_setup:=public.brandsub_airtime_setup_snapshot(p_business_id);
 IF p_is_enabled AND (p_expected_provider_code IS DISTINCT FROM 'mkkdata' OR v_setup->>'provider_code' IS DISTINCT FROM 'mkkdata'
   OR (v_setup->>'connection_ready')::boolean IS DISTINCT FROM true OR (v_setup->>'service_enabled')::boolean IS DISTINCT FROM true OR (v_setup->>'published')::boolean IS DISTINCT FROM true) THEN
  RAISE EXCEPTION 'Select MKKdata for Airtime, connect it, enable Airtime service and publish your store first' USING ERRCODE='22023';
 END IF;
 INSERT INTO public.brandsub_airtime_settings(business_id,is_enabled,min_amount_kobo,max_amount_kobo)
 VALUES(p_business_id,p_is_enabled,p_min_naira::bigint*100,p_max_naira::bigint*100)
 ON CONFLICT(business_id) DO UPDATE SET is_enabled=excluded.is_enabled,min_amount_kobo=excluded.min_amount_kobo,max_amount_kobo=excluded.max_amount_kobo,updated_at=clock_timestamp();
 RETURN public.brandsub_airtime_setup_snapshot(p_business_id)||jsonb_build_object('success',true);
END; $$;

CREATE OR REPLACE FUNCTION public.brandsub_customer_airtime_settings(p_business_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE v_setup jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.brandsub_customer_accounts c JOIN auth.users u ON u.id=c.user_id AND u.email_confirmed_at IS NOT NULL WHERE c.business_id=p_business_id AND c.user_id=auth.uid() AND c.account_status='active') THEN
  RAISE EXCEPTION 'Active verified customer required' USING ERRCODE='42501';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.businesses b WHERE b.id=p_business_id AND b.status='active' AND EXISTS(SELECT 1 FROM public.business_subscriptions s WHERE s.business_id=b.id AND s.status='active' AND s.starts_at<=now() AND s.expires_at>now())) THEN
  RAISE EXCEPTION 'Provider unavailable' USING ERRCODE='42501';
 END IF;
 v_setup:=public.brandsub_airtime_setup_snapshot(p_business_id);
 RETURN jsonb_build_object('business_id',p_business_id,
   'is_enabled',coalesce((v_setup->>'is_enabled')::boolean AND v_setup->>'provider_code'='mkkdata' AND (v_setup->>'connection_ready')::boolean AND (v_setup->>'service_enabled')::boolean AND (v_setup->>'published')::boolean,false),
   'min_amount_kobo',v_setup->>'min_amount_kobo','max_amount_kobo',v_setup->>'max_amount_kobo');
END; $$;

CREATE OR REPLACE FUNCTION public.brandsub_airtime_purchase_preflight(p_user_id uuid,p_business_id uuid,p_client_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE v_customer uuid; v_result jsonb;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Backend access required' USING ERRCODE='42501'; END IF;
 SELECT c.id INTO v_customer FROM public.brandsub_customer_accounts c JOIN auth.users u ON u.id=c.user_id AND u.email_confirmed_at IS NOT NULL WHERE c.business_id=p_business_id AND c.user_id=p_user_id AND c.account_status='active';
 IF v_customer IS NULL THEN RAISE EXCEPTION 'Active verified customer required' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM public.brandsub_airtime_purchases p WHERE p.customer_account_id=v_customer AND p.client_request_id=p_client_request_id) THEN RETURN jsonb_build_object('success',true,'existing',true); END IF;
 SELECT jsonb_build_object('success',true,'existing',false,'business_id',k.business_id,'provider_code',k.provider_code,'credential_id',k.id,'key_version',k.key_version,'encrypted_token',k.encrypted_token,'encryption_iv',k.encryption_iv)
 INTO v_result FROM public.brandsub_business_provider_routes r JOIN public.brandsub_provider_credentials k ON k.business_id=r.business_id AND k.provider_code=r.provider_code
 WHERE r.business_id=p_business_id AND r.service_code='airtime' AND r.provider_code='mkkdata' AND k.connection_status='connected' AND k.key_version=1;
 RETURN coalesce(v_result,jsonb_build_object('success',false,'existing',false));
END; $$;

CREATE OR REPLACE FUNCTION public.brandsub_airtime_purchase_begin(p_user_id uuid, p_business_id uuid, p_network_code text, p_phone_number text, p_pin text, p_client_request_id uuid, p_amount_kobo bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_customer uuid;
  v_wallet public.brandsub_customer_wallets%ROWTYPE;
  v_pin public.brandsub_customer_transaction_pins%ROWTYPE;
  v_setting public.brandsub_airtime_settings%ROWTYPE;
  v_existing public.brandsub_airtime_purchases%ROWTYPE;

  v_credential_id uuid;
  v_route text;
  v_enabled boolean;
  v_amount bigint;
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
     OR p_network_code IS NULL OR p_network_code NOT IN ('mtn','airtel','glo','9mobile')
     OR p_client_request_id IS NULL
     OR p_amount_kobo IS NULL
     OR p_amount_kobo < 100 OR p_amount_kobo > 10000000 OR p_amount_kobo % 100 <> 0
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
  FROM public.brandsub_airtime_purchases
  WHERE customer_account_id = v_customer
    AND client_request_id = p_client_request_id;

  IF FOUND THEN
    IF v_existing.business_id <> p_business_id
       OR v_existing.network_code <> p_network_code
       OR v_existing.phone_number <> p_phone_number
       OR v_existing.amount_kobo <> p_amount_kobo THEN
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

  SELECT * INTO v_setting FROM public.brandsub_airtime_settings
  WHERE business_id=p_business_id FOR SHARE;
  IF NOT FOUND OR v_setting.is_enabled IS DISTINCT FROM true THEN
    RETURN jsonb_build_object('success',false,'code','purchases_disabled','message','Airtime purchases are paused by your provider.');
  END IF;
  IF p_amount_kobo<v_setting.min_amount_kobo OR p_amount_kobo>v_setting.max_amount_kobo THEN
    RETURN jsonb_build_object('success',false,'code','amount_out_of_range','message','This amount is outside your provider airtime limits. Refresh and check the amount.');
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


  SELECT s.is_enabled INTO v_enabled FROM public.brandsub_business_services s
  WHERE s.business_id=p_business_id AND s.service_code='airtime' FOR SHARE;
  IF v_enabled IS DISTINCT FROM true THEN
    RETURN jsonb_build_object('success',false,'code','service_disabled','message','Airtime service is not enabled by your provider.');
  END IF;
  SELECT r.provider_code INTO v_route FROM public.brandsub_business_provider_routes r
  WHERE r.business_id=p_business_id AND r.service_code='airtime' FOR SHARE;
  IF v_route IS DISTINCT FROM 'mkkdata' THEN
    RETURN jsonb_build_object('success',false,'code','supplier_unavailable','message','Your provider needs to select MKKdata for Airtime.');
  END IF;
  SELECT k.id INTO v_credential_id FROM public.brandsub_provider_credentials k
  WHERE k.business_id=p_business_id AND k.provider_code='mkkdata' AND k.connection_status='connected'
    AND k.key_version=1 AND length(k.encrypted_token)>0 AND length(k.encryption_iv)>0 FOR SHARE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success',false,'code','supplier_unavailable','message','Your provider needs to reconnect MKKdata.');
  END IF;
  v_amount:=p_amount_kobo;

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

  v_reference := 'bsair_' || replace(v_purchase_id::text,'-','');
  INSERT INTO public.brandsub_airtime_purchases(id,business_id,customer_account_id,wallet_id,credential_id,client_request_id,provider_code,network_code,phone_number,amount_kobo,provider_request_reference,status)
  VALUES(v_purchase_id,p_business_id,v_customer,v_wallet.id,v_credential_id,p_client_request_id,'mkkdata',p_network_code,p_phone_number,v_amount,v_reference,'created');
  INSERT INTO public.brandsub_wallet_ledger(id,wallet_id,operation,wallet_delta_kobo,clearing_account,idempotency_key,source,external_reference)
  VALUES(v_debit_id,v_wallet.id,'purchase',-v_amount,'purchase_clearing','airtime-purchase:'||v_purchase_id::text,'brandsub_airtime',v_purchase_id::text);
  UPDATE public.brandsub_airtime_purchases SET status='queued',debit_ledger_entry_id=v_debit_id,updated_at=clock_timestamp() WHERE id=v_purchase_id;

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

CREATE OR REPLACE FUNCTION public.brandsub_airtime_purchase_claim(p_purchase_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_purchase public.brandsub_airtime_purchases%ROWTYPE;
  v_credential public.brandsub_provider_credentials%ROWTYPE;
  v_token uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_purchase_id IS NULL OR p_user_id IS NULL THEN
    RAISE EXCEPTION 'Invalid purchase request';
  END IF;

  SELECT p.*
  INTO v_purchase
  FROM public.brandsub_airtime_purchases p
  JOIN public.brandsub_customer_accounts a
    ON a.id = p.customer_account_id
   AND a.business_id = p.business_id
  WHERE p.id = p_purchase_id
    AND a.user_id = p_user_id
    AND a.account_status = 'active'
  FOR UPDATE OF p;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase unavailable'
      USING ERRCODE = '42501';
  END IF;

  -- Never automatically resend an already-started purchase.
  IF v_purchase.status <> 'queued' THEN
    RETURN jsonb_build_object(
      'success', true,
      'claimed', false,
      'purchase_id', v_purchase.id,
      'status', v_purchase.status
    );
  END IF;

  IF v_purchase.processing_attempts <> 0
     OR v_purchase.processing_token IS NOT NULL
     OR v_purchase.debit_ledger_entry_id IS NULL THEN
    RAISE EXCEPTION 'Purchase requires review';
  END IF;

  -- Confirm that the recorded debit belongs to this purchase.
  IF NOT EXISTS (
    SELECT 1
    FROM public.brandsub_wallet_ledger l
    JOIN public.brandsub_customer_wallets w
      ON w.id = l.wallet_id
    WHERE l.id = v_purchase.debit_ledger_entry_id
      AND l.wallet_id = v_purchase.wallet_id
      AND w.customer_account_id =
          v_purchase.customer_account_id
      AND w.currency = 'NGN'
      AND l.operation = 'purchase'
      AND l.wallet_delta_kobo = -v_purchase.amount_kobo
      AND l.clearing_account = 'purchase_clearing'
      AND l.source = 'brandsub_airtime'
      AND l.external_reference = v_purchase.id::text
      AND l.original_entry_id IS NULL
  ) THEN
    RAISE EXCEPTION 'Purchase debit does not match';
  END IF;

  SELECT c.*
  INTO v_credential
  FROM public.brandsub_provider_credentials c
  WHERE c.id = v_purchase.credential_id
    AND c.business_id = v_purchase.business_id
    AND c.provider_code = v_purchase.provider_code
    AND c.connection_status = 'connected'
  FOR SHARE;

  IF NOT FOUND
     OR v_credential.key_version <> 1
     OR v_purchase.provider_code IS NULL
     OR v_purchase.provider_code <> 'mkkdata' THEN
    RAISE EXCEPTION 'Supplier connection unavailable';
  END IF;

  v_token := gen_random_uuid();

  UPDATE public.brandsub_airtime_purchases
  SET status = 'processing',
      processing_token = v_token,
      processing_started_at = clock_timestamp(),
      processing_attempts = processing_attempts + 1,
      updated_at = now()
  WHERE id = v_purchase.id;

  -- Backend only: never return this context to the browser.
  RETURN jsonb_build_object(
    'success', true,
    'claimed', true,
    'purchase_id', v_purchase.id,
    'business_id', v_purchase.business_id,
    'processing_token', v_token,
    'provider_code', v_purchase.provider_code,
    'airtime_type', v_purchase.airtime_type,
    'network_code', v_purchase.network_code,
    'phone_number', v_purchase.phone_number,
    'provider_request_reference',
      v_purchase.provider_request_reference,
    'amount_kobo', v_purchase.amount_kobo::text,
    'provider_cost_kobo',
      v_purchase.provider_cost_kobo::text,
    'credential_id', v_credential.id,
    'encrypted_token', v_credential.encrypted_token,
    'encryption_iv', v_credential.encryption_iv,
    'key_version', v_credential.key_version
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_airtime_purchase_finish(p_purchase_id uuid, p_processing_token uuid, p_result text, p_result_code text, p_provider_cost_kobo bigint DEFAULT NULL)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_purchase public.brandsub_airtime_purchases%ROWTYPE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_purchase_id IS NULL
     OR p_processing_token IS NULL
     OR p_result IS NULL
     OR p_result NOT IN (
       'successful',
       'review'
     )
     OR p_result_code IS NULL
     OR p_result_code !~ '^[a-z0-9_]{1,80}$' THEN
    RAISE EXCEPTION 'Invalid purchase result'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_purchase
  FROM public.brandsub_airtime_purchases
  WHERE id = p_purchase_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase unavailable';
  END IF;

  IF v_purchase.processing_token
     IS DISTINCT FROM p_processing_token THEN
    RAISE EXCEPTION 'Invalid processing token'
      USING ERRCODE = '42501';
  END IF;

  -- A repeated finish request cannot change a recorded result.
  IF v_purchase.status <> 'processing' THEN
    RETURN jsonb_build_object(
      'success', true,
      'updated', false,
      'purchase_id', v_purchase.id,
      'status', v_purchase.status,
      'amount_kobo', v_purchase.amount_kobo::text
    );
  END IF;

  IF v_purchase.debit_ledger_entry_id IS NULL
 THEN
    RAISE EXCEPTION 'Invalid purchase ledger state';
  END IF;

  IF p_provider_cost_kobo IS NOT NULL AND (p_provider_cost_kobo<0 OR p_provider_cost_kobo>v_purchase.amount_kobo) THEN
    RAISE EXCEPTION 'Invalid supplier cost' USING ERRCODE='22023';
  END IF;

  UPDATE public.brandsub_airtime_purchases
  SET
    status = p_result,
    last_result_code = p_result_code,

    review_reason = CASE
      WHEN p_result = 'review'
      THEN p_result_code
      ELSE NULL
    END,

    completed_at = CASE
      WHEN p_result = 'successful'
      THEN clock_timestamp()
      ELSE NULL
    END,

    provider_cost_kobo = CASE WHEN p_result='successful' THEN p_provider_cost_kobo ELSE NULL END,

    updated_at = clock_timestamp()

  WHERE id = p_purchase_id;

  RETURN jsonb_build_object(
    'success', true,
    'updated', true,
    'purchase_id', p_purchase_id,
    'status', p_result,
    'amount_kobo', v_purchase.amount_kobo::text
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_customer_airtime_purchase_status(p_business_id uuid,p_client_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE v_customer uuid; v_purchase public.brandsub_airtime_purchases%ROWTYPE;
BEGIN
 SELECT c.id INTO v_customer FROM public.brandsub_customer_accounts c JOIN auth.users u ON u.id=c.user_id AND u.email_confirmed_at IS NOT NULL WHERE c.business_id=p_business_id AND c.user_id=auth.uid() AND c.account_status='active';
 IF v_customer IS NULL THEN RAISE EXCEPTION 'Active verified customer required' USING ERRCODE='42501'; END IF;
 SELECT * INTO v_purchase FROM public.brandsub_airtime_purchases WHERE customer_account_id=v_customer AND business_id=p_business_id AND client_request_id=p_client_request_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('success',true,'business_id',p_business_id,'client_request_id',p_client_request_id,'found',false); END IF;
 RETURN jsonb_build_object('success',true,'business_id',p_business_id,'client_request_id',p_client_request_id,'found',true,'purchase_id',v_purchase.id,'network_code',v_purchase.network_code,'phone_number',v_purchase.phone_number,'amount_kobo',v_purchase.amount_kobo::text,'status',v_purchase.status,'reference',v_purchase.provider_request_reference,'created_at',v_purchase.created_at,'completed_at',v_purchase.completed_at);
END; $$;

REVOKE ALL ON FUNCTION public.brandsub_owner_airtime_settings_get(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.brandsub_owner_airtime_settings_get(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.brandsub_owner_airtime_settings_save(uuid,boolean,integer,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.brandsub_owner_airtime_settings_save(uuid,boolean,integer,integer,text) TO authenticated;
REVOKE ALL ON FUNCTION public.brandsub_customer_airtime_settings(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.brandsub_customer_airtime_settings(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.brandsub_customer_airtime_purchase_status(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.brandsub_customer_airtime_purchase_status(uuid,uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.brandsub_airtime_purchase_preflight(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.brandsub_airtime_purchase_preflight(uuid,uuid,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.brandsub_airtime_purchase_begin(uuid,uuid,text,text,text,uuid,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.brandsub_airtime_purchase_begin(uuid,uuid,text,text,text,uuid,bigint) TO service_role;
REVOKE ALL ON FUNCTION public.brandsub_airtime_purchase_claim(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.brandsub_airtime_purchase_claim(uuid,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.brandsub_airtime_purchase_finish(uuid,uuid,text,text,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.brandsub_airtime_purchase_finish(uuid,uuid,text,text,bigint) TO service_role;
COMMIT;
