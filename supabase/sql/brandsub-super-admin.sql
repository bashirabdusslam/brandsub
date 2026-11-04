BEGIN;
-- Existing active businesses keep their current access. New businesses require
-- a completed application, explicit approval and a verified live payment.
CREATE TABLE IF NOT EXISTS public.brandsub_provider_applications(
 business_id uuid PRIMARY KEY REFERENCES public.businesses(id),
 review_status text NOT NULL DEFAULT 'pending_review' CHECK(review_status IN ('pending_review','approved','rejected')),
 moderation_status text NOT NULL DEFAULT 'normal' CHECK(moderation_status IN ('normal','suspended','blocked')),
 contact_name text, contact_phone text, contact_email text, business_address text, description text,
 terms_version text, completed_at timestamptz, reviewed_at timestamptz, reviewed_by uuid REFERENCES auth.users(id),
 review_reason text, moderation_reason text, legacy_approved boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
INSERT INTO public.brandsub_provider_applications(business_id,review_status,moderation_status,legacy_approved)
 SELECT id,CASE WHEN status IN ('active','suspended','disabled') THEN 'approved' ELSE 'pending_review' END,
 CASE status WHEN 'suspended' THEN 'suspended' WHEN 'disabled' THEN 'blocked' ELSE 'normal' END,
 status IN ('active','suspended','disabled') FROM public.businesses ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS public.brandsub_platform_checkouts(
 payment_id uuid PRIMARY KEY REFERENCES public.business_payments(id),
 mode text NOT NULL DEFAULT 'live' CHECK(mode='live'),payer_email text NOT NULL,
 init_state text NOT NULL DEFAULT 'new' CHECK(init_state IN ('new','claimed','ready','review')),
 claim_token uuid, claimed_at timestamptz, provider_transaction_id text UNIQUE,
 verified_live_at timestamptz,applied_at timestamptz,created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS public.brandsub_platform_audit(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),actor_id uuid REFERENCES auth.users(id),business_id uuid REFERENCES public.businesses(id),
 request_id uuid,action text NOT NULL,reason text NOT NULL,details jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(actor_id,request_id));
CREATE TABLE IF NOT EXISTS public.brandsub_application_requests(
 owner_id uuid NOT NULL REFERENCES auth.users(id),request_id uuid NOT NULL,request jsonb NOT NULL,business_id uuid NOT NULL REFERENCES public.businesses(id),
 created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(owner_id,request_id));
ALTER TABLE public.brandsub_provider_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brandsub_platform_checkouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brandsub_platform_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brandsub_application_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.brandsub_provider_applications,public.brandsub_platform_checkouts,public.brandsub_platform_audit,public.brandsub_application_requests FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.brandsub_platform_audit_immutable() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$BEGIN RAISE EXCEPTION 'Audit records are immutable' USING ERRCODE='42501';END;$$;
DROP TRIGGER IF EXISTS brandsub_platform_audit_immutable ON public.brandsub_platform_audit;
CREATE TRIGGER brandsub_platform_audit_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON public.brandsub_platform_audit FOR EACH STATEMENT EXECUTE FUNCTION public.brandsub_platform_audit_immutable();
CREATE OR REPLACE FUNCTION public.brandsub_require_super_admin() RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$BEGIN
 IF auth.uid() IS NULL OR NOT public.is_brandsub_super_admin() THEN RAISE EXCEPTION 'Super Admin access required' USING ERRCODE='42501';END IF;
END;$$;
REVOKE ALL ON FUNCTION public.brandsub_require_super_admin() FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.brandsub_provider_application_seed() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$BEGIN
 INSERT INTO public.brandsub_provider_applications(business_id) VALUES(NEW.id) ON CONFLICT DO NOTHING;RETURN NEW;
END;$$;
DROP TRIGGER IF EXISTS brandsub_provider_application_seed ON public.businesses;
CREATE TRIGGER brandsub_provider_application_seed AFTER INSERT ON public.businesses FOR EACH ROW EXECUTE FUNCTION public.brandsub_provider_application_seed();
CREATE OR REPLACE FUNCTION public.brandsub_provider_status_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.brandsub_provider_applications%ROWTYPE;
BEGIN
 SELECT * INTO a FROM public.brandsub_provider_applications WHERE business_id=NEW.id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Provider application is required' USING ERRCODE='42501';END IF;
 IF a.moderation_status='blocked' THEN NEW.status:='disabled';
 ELSIF a.moderation_status='suspended' THEN NEW.status:='suspended';
 ELSIF NEW.status='active' AND (a.review_status<>'approved' OR (NOT a.legacy_approved AND NOT EXISTS(
   SELECT 1 FROM public.brandsub_platform_checkouts c JOIN public.business_payments p ON p.id=c.payment_id
   WHERE p.business_id=NEW.id AND p.status='verified' AND c.verified_live_at IS NOT NULL AND c.applied_at IS NOT NULL))) THEN
   RAISE EXCEPTION 'Admin approval and verified live payment are required' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END;$$;
DROP TRIGGER IF EXISTS brandsub_provider_status_guard ON public.businesses;
CREATE TRIGGER brandsub_provider_status_guard BEFORE UPDATE OF status ON public.businesses FOR EACH ROW EXECUTE FUNCTION public.brandsub_provider_status_guard();
-- Old clients cannot bypass the new application fields through the old endpoint.
CREATE OR REPLACE FUNCTION public.create_pending_business(p_business_name text,p_business_slug text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$BEGIN
 RAISE EXCEPTION 'Please use the updated provider registration form' USING ERRCODE='22023';END;$$;
CREATE OR REPLACE FUNCTION public.brandsub_provider_application_submit(p_request_id uuid,p_business_id uuid,p_details jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE u uuid:=auth.uid();b uuid;v public.businesses%ROWTYPE;old public.brandsub_application_requests%ROWTYPE;request jsonb;
 n text:=btrim(p_details->>'business_name');s text:=lower(btrim(p_details->>'business_slug'));a public.brandsub_provider_applications%ROWTYPE;
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=u AND email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'Verified email required' USING ERRCODE='42501';END IF;
 IF p_request_id IS NULL OR jsonb_typeof(p_details) IS DISTINCT FROM 'object' OR octet_length(p_details::text)>8192 OR coalesce(length(n),0) NOT BETWEEN 3 AND 80
 OR s IS NULL OR s!~'^[a-z0-9]+(-[a-z0-9]+)*$' OR length(s) NOT BETWEEN 3 AND 40
 OR coalesce(length(btrim(p_details->>'contact_name')),0) NOT BETWEEN 2 AND 100
 OR coalesce(p_details->>'contact_phone','')!~'^\+?[0-9]{10,15}$'
 OR coalesce(p_details->>'contact_email','')!~'^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' OR length(p_details->>'contact_email')>254
 OR coalesce(length(btrim(p_details->>'business_address')),0) NOT BETWEEN 5 AND 500
 OR coalesce(length(btrim(p_details->>'description')),0) NOT BETWEEN 10 AND 1000
 OR p_details->>'terms_accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Complete all application fields and accept the terms' USING ERRCODE='22023';END IF;
 request:=jsonb_build_object('business_id',p_business_id,'details',p_details);
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('provider-application:'||u::text,0));
 SELECT * INTO old FROM public.brandsub_application_requests WHERE owner_id=u AND request_id=p_request_id;
 IF FOUND THEN IF old.request IS DISTINCT FROM request THEN RAISE EXCEPTION 'Request reference conflict' USING ERRCODE='22023';END IF;RETURN jsonb_build_object('success',true,'business_id',old.business_id,'already_processed',true);END IF;
 IF p_business_id IS NULL THEN
  IF EXISTS(SELECT 1 FROM public.businesses WHERE owner_id=u AND status='pending') THEN RAISE EXCEPTION 'Complete your pending business first' USING ERRCODE='22023';END IF;
  INSERT INTO public.businesses(business_name,business_slug,owner_id,status) VALUES(n,s,u,'pending') RETURNING id INTO b;
  INSERT INTO public.business_members(business_id,user_id,role) VALUES(b,u,'owner');
 ELSE
  SELECT * INTO v FROM public.businesses WHERE id=p_business_id AND owner_id=u FOR UPDATE;
  IF NOT FOUND OR v.status<>'pending' OR v.business_name IS DISTINCT FROM n OR v.business_slug IS DISTINCT FROM s THEN RAISE EXCEPTION 'Business application is unavailable' USING ERRCODE='42501';END IF;b:=v.id;
 END IF;
 SELECT * INTO a FROM public.brandsub_provider_applications WHERE business_id=b FOR UPDATE;
 IF a.review_status='approved' OR a.moderation_status<>'normal' THEN RAISE EXCEPTION 'This application cannot be edited' USING ERRCODE='42501';END IF;
 UPDATE public.brandsub_provider_applications SET review_status='pending_review',contact_name=btrim(p_details->>'contact_name'),contact_phone=p_details->>'contact_phone',
 contact_email=lower(btrim(p_details->>'contact_email')),business_address=btrim(p_details->>'business_address'),description=btrim(p_details->>'description'),
 terms_version='provider-declaration-v1',completed_at=now(),reviewed_at=NULL,reviewed_by=NULL,review_reason=NULL,updated_at=now() WHERE business_id=b;
 INSERT INTO public.brandsub_application_requests(owner_id,request_id,request,business_id) VALUES(u,p_request_id,request,b);
 INSERT INTO public.brandsub_platform_audit(actor_id,business_id,action,reason,details) VALUES(u,b,'application_submit','Provider application submitted',jsonb_build_object('terms_version','provider-declaration-v1'));
 RETURN jsonb_build_object('success',true,'business_id',b,'already_processed',false);
END;$$;

CREATE OR REPLACE FUNCTION public.brandsub_platform_apply_payment(p_payment_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p public.business_payments%ROWTYPE;c public.brandsub_platform_checkouts%ROWTYPE;a public.brandsub_provider_applications%ROWTYPE;e timestamptz;sub public.business_subscriptions%ROWTYPE;
BEGIN
 SELECT * INTO p FROM public.business_payments WHERE id=p_payment_id;
 SELECT * INTO c FROM public.brandsub_platform_checkouts WHERE payment_id=p_payment_id;
 SELECT * INTO a FROM public.brandsub_provider_applications WHERE business_id=p.business_id;
 IF p.status IS DISTINCT FROM 'verified' OR c.verified_live_at IS NULL THEN RAISE EXCEPTION 'Verified live payment required' USING ERRCODE='42501';END IF;
 IF a.review_status<>'approved' OR a.moderation_status<>'normal' THEN RETURN jsonb_build_object('status','held','expires_at',NULL);END IF;
 SELECT * INTO sub FROM public.business_subscriptions WHERE payment_reference=p.payment_reference;
 IF FOUND THEN RETURN jsonb_build_object('status',CASE WHEN sub.status='active' AND sub.expires_at>now() THEN 'active' ELSE 'expired' END,'expires_at',sub.expires_at,'already_processed',true);END IF;
 SELECT greatest(now(),coalesce(max(expires_at),now())) INTO e FROM public.business_subscriptions WHERE business_id=p.business_id AND status='active';
 e:=e+make_interval(months=>p.duration_months);
 -- Carry unused validity into the new subscription while keeping only one active row.
 UPDATE public.business_subscriptions SET status=CASE WHEN expires_at<=now() THEN 'expired' ELSE 'cancelled' END,updated_at=now()
 WHERE business_id=p.business_id AND status='active';
 INSERT INTO public.business_subscriptions(business_id,plan_id,billing_type,amount_kobo,status,payment_reference,starts_at,expires_at)
 VALUES(p.business_id,p.plan_id,p.payment_type,p.amount_kobo,'active',p.payment_reference,now(),e);
 INSERT INTO public.brandsub_platform_audit(business_id,action,reason,details) VALUES(p.business_id,'subscription_applied','Verified live payment applied',jsonb_build_object('payment_id',p.id,'expires_at',e));
 UPDATE public.brandsub_platform_checkouts SET applied_at=now() WHERE payment_id=p.id;
 UPDATE public.businesses SET status='active',updated_at=now() WHERE id=p.business_id;
 RETURN jsonb_build_object('status','active','expires_at',e,'already_processed',false);
END;$$;
REVOKE ALL ON FUNCTION public.brandsub_platform_apply_payment(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.brandsub_admin_action(p_request_id uuid,p_action text,p_business_id uuid,p_payload jsonb,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE old public.brandsub_platform_audit%ROWTYPE;b public.businesses%ROWTYPE;a public.brandsub_provider_applications%ROWTYPE;plan public.subscription_plans%ROWTYPE;request jsonb;result jsonb;pay record;target text;before_application jsonb;
BEGIN
 PERFORM public.brandsub_require_super_admin();
 IF p_request_id IS NULL OR coalesce(length(btrim(p_reason)),0) NOT BETWEEN 5 AND 500 OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'A reason and request reference are required' USING ERRCODE='22023';END IF;
 request:=jsonb_build_object('business_id',p_business_id,'payload',p_payload,'reason',btrim(p_reason));
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text||':'||p_request_id::text,0));
 SELECT * INTO old FROM public.brandsub_platform_audit WHERE actor_id=auth.uid() AND request_id=p_request_id;
 IF FOUND THEN IF old.action IS DISTINCT FROM p_action OR old.details->'request' IS DISTINCT FROM request THEN RAISE EXCEPTION 'Request reference conflict' USING ERRCODE='22023';END IF;RETURN old.details->'result';END IF;
 IF p_action='plan_save' THEN
  SELECT * INTO plan FROM public.subscription_plans WHERE id=(p_payload->>'plan_id')::uuid FOR UPDATE;
  IF NOT FOUND OR coalesce(p_payload->>'registration_price_kobo','')!~'^[1-9][0-9]{0,11}$' OR coalesce(p_payload->>'renewal_price_kobo','')!~'^[1-9][0-9]{0,11}$'
  OR coalesce(p_payload->>'duration_months','')!~'^[0-9]{1,3}$' OR (p_payload->>'duration_months')::integer NOT BETWEEN 1 AND 120
  OR jsonb_typeof(p_payload->'is_active') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Invalid plan prices or duration' USING ERRCODE='22023';END IF;
  UPDATE public.subscription_plans SET registration_price_kobo=(p_payload->>'registration_price_kobo')::bigint,renewal_price_kobo=(p_payload->>'renewal_price_kobo')::bigint,
  duration_months=(p_payload->>'duration_months')::integer,is_active=(p_payload->>'is_active')::boolean,updated_at=now() WHERE id=plan.id;
  result:=jsonb_build_object('success',true,'plan_id',plan.id);
 ELSE
  SELECT * INTO b FROM public.businesses WHERE id=p_business_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Business unavailable' USING ERRCODE='22023';END IF;
  SELECT * INTO a FROM public.brandsub_provider_applications WHERE business_id=b.id FOR UPDATE;
  before_application:=to_jsonb(a);
  IF p_action='approve' THEN
   IF a.completed_at IS NULL AND NOT a.legacy_approved THEN RAISE EXCEPTION 'Provider must complete the application first' USING ERRCODE='22023';END IF;
   IF a.review_status<>'pending_review' THEN RAISE EXCEPTION 'Application is not awaiting review' USING ERRCODE='22023';END IF;
   UPDATE public.brandsub_provider_applications SET review_status='approved',reviewed_at=now(),reviewed_by=auth.uid(),review_reason=btrim(p_reason),updated_at=now() WHERE business_id=b.id;
  ELSIF p_action='reject' THEN
   IF a.review_status<>'pending_review' THEN RAISE EXCEPTION 'Application is not awaiting review' USING ERRCODE='22023';END IF;
   UPDATE public.brandsub_provider_applications SET review_status='rejected',reviewed_at=now(),reviewed_by=auth.uid(),review_reason=btrim(p_reason),updated_at=now() WHERE business_id=b.id;
  ELSIF p_action IN ('suspend','block','unblock') THEN
   UPDATE public.brandsub_provider_applications SET moderation_status=CASE p_action WHEN 'suspend' THEN 'suspended' WHEN 'block' THEN 'blocked' ELSE 'normal' END,
   moderation_reason=btrim(p_reason),updated_at=now() WHERE business_id=b.id;
  ELSE RAISE EXCEPTION 'Unknown admin action' USING ERRCODE='22023';END IF;
  FOR pay IN SELECT p.id FROM public.business_payments p JOIN public.brandsub_platform_checkouts c ON c.payment_id=p.id
   WHERE p.business_id=b.id AND p.status='verified' AND c.verified_live_at IS NOT NULL AND c.applied_at IS NULL ORDER BY p.created_at,p.id
  LOOP PERFORM public.brandsub_platform_apply_payment(pay.id);END LOOP;
  SELECT * INTO a FROM public.brandsub_provider_applications WHERE business_id=b.id;
  target:=CASE WHEN a.moderation_status='blocked' THEN 'disabled' WHEN a.moderation_status='suspended' THEN 'suspended'
    WHEN a.review_status='approved' AND (a.legacy_approved OR EXISTS(SELECT 1 FROM public.brandsub_platform_checkouts c JOIN public.business_payments p ON p.id=c.payment_id WHERE p.business_id=b.id AND c.applied_at IS NOT NULL)) AND EXISTS(SELECT 1 FROM public.business_subscriptions WHERE business_id=b.id AND status='active' AND starts_at<=now() AND expires_at>now()) THEN 'active' ELSE 'pending' END;
  UPDATE public.businesses SET status=target,updated_at=now() WHERE id=b.id;
  result:=jsonb_build_object('success',true,'business_id',b.id,'status',target);
 END IF;
 INSERT INTO public.brandsub_platform_audit(actor_id,business_id,request_id,action,reason,details)
 VALUES(auth.uid(),p_business_id,p_request_id,p_action,btrim(p_reason),jsonb_build_object('request',request,'result',result,'previous_business',to_jsonb(b),'previous_application',before_application,'previous_plan',to_jsonb(plan)));
 RETURN result;
END;$$;

CREATE OR REPLACE FUNCTION public.brandsub_owner_billing_context(p_business_id uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE b public.businesses%ROWTYPE;a public.brandsub_provider_applications%ROWTYPE;e timestamptz;
BEGIN
 SELECT * INTO b FROM public.businesses WHERE id=p_business_id AND owner_id=auth.uid();
 IF auth.uid() IS NULL OR NOT FOUND THEN RAISE EXCEPTION 'Business ownership required' USING ERRCODE='42501';END IF;
 SELECT * INTO a FROM public.brandsub_provider_applications WHERE business_id=b.id;
 SELECT max(expires_at) INTO e FROM public.business_subscriptions WHERE business_id=b.id AND status='active' AND starts_at<=now() AND expires_at>now();
 RETURN jsonb_build_object('business_id',b.id,'status',b.status,'application',to_jsonb(a),'expires_at',e,
 'payment_type',CASE WHEN b.status='active' OR EXISTS(SELECT 1 FROM public.business_payments WHERE business_id=b.id AND payment_type='registration' AND status='verified') THEN 'renewal' ELSE 'registration' END,
 'plans',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'code',code,'registration_price_kobo',registration_price_kobo::text,'renewal_price_kobo',renewal_price_kobo::text,'duration_months',duration_months) ORDER BY created_at),'[]') FROM public.subscription_plans WHERE is_active),
 'payments',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') FROM (SELECT p.id,p.payment_type,p.payment_reference,p.amount_kobo::text,p.status,p.authorization_url,c.mode,c.init_state,c.applied_at,c.verified_live_at FROM public.business_payments p LEFT JOIN public.brandsub_platform_checkouts c ON c.payment_id=p.id WHERE p.business_id=b.id ORDER BY p.created_at DESC,p.id DESC LIMIT 10)x));
END;$$;

CREATE OR REPLACE FUNCTION public.brandsub_platform_prepare_checkout(p_business_id uuid,p_user_id uuid,p_plan_id uuid,p_payment_type text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b public.businesses%ROWTYPE;a public.brandsub_provider_applications%ROWTYPE;plan public.subscription_plans%ROWTYPE;p public.business_payments%ROWTYPE;c public.brandsub_platform_checkouts%ROWTYPE;email text;kind text;amount bigint;
BEGIN
 PERFORM public.brandsub_backend_auth_check();
 SELECT * INTO b FROM public.businesses WHERE id=p_business_id FOR UPDATE;
 IF NOT FOUND OR b.owner_id IS DISTINCT FROM p_user_id THEN RAISE EXCEPTION 'Business ownership required' USING ERRCODE='42501';END IF;
 SELECT * INTO a FROM public.brandsub_provider_applications WHERE business_id=b.id;
 IF a.review_status<>'approved' OR a.moderation_status<>'normal' OR b.status IN ('suspended','disabled') THEN RAISE EXCEPTION 'Admin approval required; suspended or blocked businesses cannot pay' USING ERRCODE='42501';END IF;
 SELECT lower(u.email) INTO email FROM auth.users u WHERE u.id=p_user_id AND u.email_confirmed_at IS NOT NULL;
 IF email IS NULL THEN RAISE EXCEPTION 'Verified email required' USING ERRCODE='42501';END IF;
 kind:=CASE WHEN b.status='active' OR EXISTS(SELECT 1 FROM public.business_payments WHERE business_id=b.id AND payment_type='registration' AND status='verified') THEN 'renewal' ELSE 'registration' END;
 IF p_payment_type IS DISTINCT FROM kind THEN RAISE EXCEPTION 'Refresh billing setup before paying' USING ERRCODE='22023';END IF;
 SELECT * INTO p FROM public.business_payments WHERE business_id=b.id AND status='pending' ORDER BY created_at,id LIMIT 1 FOR UPDATE;
 IF FOUND THEN
  SELECT * INTO c FROM public.brandsub_platform_checkouts WHERE payment_id=p.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'A legacy checkout needs review before starting a live payment' USING ERRCODE='22023';END IF;
 ELSE
  SELECT * INTO plan FROM public.subscription_plans WHERE id=p_plan_id AND is_active FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Plan unavailable' USING ERRCODE='22023';END IF;
  amount:=CASE kind WHEN 'registration' THEN plan.registration_price_kobo ELSE plan.renewal_price_kobo END;
  IF amount<=0 OR amount>999999999999 THEN RAISE EXCEPTION 'Plan price unavailable' USING ERRCODE='22023';END IF;
  INSERT INTO public.business_payments(business_id,user_id,plan_id,payment_type,gateway,payment_reference,amount_kobo,currency,duration_months,status)
  VALUES(b.id,p_user_id,plan.id,kind,'paystack','bs'||CASE kind WHEN 'registration' THEN 'reglive-' ELSE 'renewlive-' END||replace(gen_random_uuid()::text,'-',''),amount,'NGN',plan.duration_months,'pending') RETURNING * INTO p;
  INSERT INTO public.brandsub_platform_checkouts(payment_id,payer_email) VALUES(p.id,email) RETURNING * INTO c;
 END IF;
 RETURN jsonb_build_object('payment_id',p.id,'reference',p.payment_reference,'amount_kobo',p.amount_kobo::text,'currency',p.currency,'payment_type',p.payment_type,'payer_email',c.payer_email,'authorization_url',p.authorization_url,'init_state',c.init_state);
END;$$;
CREATE OR REPLACE FUNCTION public.brandsub_platform_claim_checkout(p_payment_id uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$DECLARE token uuid:=gen_random_uuid();b uuid;BEGIN
 PERFORM public.brandsub_backend_auth_check();
 SELECT business_id INTO b FROM public.business_payments WHERE id=p_payment_id;
 PERFORM id FROM public.businesses WHERE id=b FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM public.brandsub_provider_applications WHERE business_id=b AND review_status='approved' AND moderation_status='normal') THEN RAISE EXCEPTION 'Business approval required' USING ERRCODE='42501';END IF;
 UPDATE public.brandsub_platform_checkouts SET init_state='claimed',claim_token=token,claimed_at=now() WHERE payment_id=p_payment_id AND init_state='new';
 IF NOT FOUND THEN RETURN NULL;END IF;RETURN token;
END;$$;
CREATE OR REPLACE FUNCTION public.brandsub_platform_save_checkout(p_payment_id uuid,p_claim_token uuid,p_url text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$BEGIN
 PERFORM public.brandsub_backend_auth_check();
 IF p_url IS NOT NULL AND p_url!~'^https://(checkout[.]paystack[.]com|standard[.]paystack[.]co)/[^[:space:]]+$' THEN RAISE EXCEPTION 'Invalid checkout URL' USING ERRCODE='22023';END IF;
 UPDATE public.brandsub_platform_checkouts SET init_state=CASE WHEN p_url IS NULL THEN 'review' ELSE 'ready' END WHERE payment_id=p_payment_id AND claim_token=p_claim_token AND init_state='claimed';
 IF NOT FOUND THEN RETURN false;END IF;
 IF p_url IS NOT NULL THEN UPDATE public.business_payments SET authorization_url=p_url,checkout_initialized_at=now(),updated_at=now() WHERE id=p_payment_id AND status='pending';END IF;
 RETURN true;
END;$$;
CREATE OR REPLACE FUNCTION public.brandsub_platform_payment_context(p_payment_id uuid,p_reference text,p_user_id uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE p public.business_payments%ROWTYPE;c public.brandsub_platform_checkouts%ROWTYPE;
BEGIN
 PERFORM public.brandsub_backend_auth_check();
 SELECT * INTO p FROM public.business_payments WHERE (p_payment_id IS NOT NULL AND id=p_payment_id) OR (p_payment_id IS NULL AND payment_reference=p_reference AND gateway='paystack');
 IF NOT FOUND THEN RETURN NULL;END IF;
 IF p_user_id IS NOT NULL AND (p.user_id<>p_user_id OR NOT EXISTS(SELECT 1 FROM public.businesses WHERE id=p.business_id AND owner_id=p_user_id)) THEN RETURN NULL;END IF;
 SELECT * INTO c FROM public.brandsub_platform_checkouts WHERE payment_id=p.id;
 RETURN jsonb_build_object('payment_id',p.id,'business_id',p.business_id,'reference',p.payment_reference,'amount_kobo',p.amount_kobo::text,'currency',p.currency,'status',p.status,'mode',c.mode,'payer_email',c.payer_email);
END;$$;
CREATE OR REPLACE FUNCTION public.brandsub_platform_finalize_payment(p_payment_id uuid,p_reference text,p_amount_kobo bigint,p_currency text,p_domain text,p_provider_transaction_id text,p_payer_email text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p public.business_payments%ROWTYPE;c public.brandsub_platform_checkouts%ROWTYPE;b uuid;activation jsonb;
BEGIN
 PERFORM public.brandsub_backend_auth_check();
 SELECT business_id INTO b FROM public.business_payments WHERE id=p_payment_id;
 PERFORM id FROM public.businesses WHERE id=b FOR UPDATE;
 SELECT * INTO p FROM public.business_payments WHERE id=p_payment_id FOR UPDATE;
 SELECT * INTO c FROM public.brandsub_platform_checkouts WHERE payment_id=p_payment_id FOR UPDATE;
 IF NOT FOUND OR p_domain IS DISTINCT FROM 'live' OR p.gateway<>'paystack' OR p.status NOT IN ('pending','verified') OR p.payment_reference IS DISTINCT FROM p_reference
 OR p.amount_kobo IS DISTINCT FROM p_amount_kobo OR p_currency IS DISTINCT FROM 'NGN' OR p.currency<>'NGN' OR lower(btrim(p_payer_email)) IS DISTINCT FROM c.payer_email
 OR coalesce(p_provider_transaction_id,'')!~'^[1-9][0-9]{0,29}$' THEN RAISE EXCEPTION 'Payment verification mismatch' USING ERRCODE='22023';END IF;
 IF c.provider_transaction_id IS NOT NULL AND c.provider_transaction_id IS DISTINCT FROM p_provider_transaction_id THEN RAISE EXCEPTION 'Provider transaction conflict' USING ERRCODE='22023';END IF;
 IF c.verified_live_at IS NULL THEN
  UPDATE public.brandsub_platform_checkouts SET provider_transaction_id=p_provider_transaction_id,verified_live_at=now() WHERE payment_id=p.id;
  UPDATE public.business_payments SET status='verified',verified_at=coalesce(verified_at,now()),updated_at=now() WHERE id=p.id;
  INSERT INTO public.brandsub_platform_audit(business_id,action,reason,details) VALUES(b,'payment_verified','Paystack live payment verified',jsonb_build_object('payment_id',p.id,'reference',p.payment_reference,'amount_kobo',p.amount_kobo::text));
 END IF;
 activation:=public.brandsub_platform_apply_payment(p.id);
 RETURN jsonb_build_object('success',true,'payment_status','verified','business_id',b,'subscription_status',activation->>'status','expires_at',activation->'expires_at','already_processed',c.verified_live_at IS NOT NULL);
END;$$;
CREATE OR REPLACE FUNCTION public.brandsub_admin_snapshot() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$BEGIN
 PERFORM public.brandsub_require_super_admin();
 RETURN jsonb_build_object('businesses',(SELECT count(*) FROM public.businesses),
 'pending_review',(SELECT count(*) FROM public.brandsub_provider_applications WHERE review_status='pending_review'),
 'suspended',(SELECT count(*) FROM public.brandsub_provider_applications WHERE moderation_status='suspended'),
 'blocked',(SELECT count(*) FROM public.brandsub_provider_applications WHERE moderation_status='blocked'),
 'live_revenue_kobo',(SELECT coalesce(sum(p.amount_kobo),0)::text FROM public.business_payments p JOIN public.brandsub_platform_checkouts c ON c.payment_id=p.id WHERE c.verified_live_at IS NOT NULL),
 'plans',(SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.created_at),'[]') FROM public.subscription_plans p));
END;$$;
CREATE OR REPLACE FUNCTION public.brandsub_admin_providers(p_search text DEFAULT '',p_filter text DEFAULT '',p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$DECLARE rows jsonb;BEGIN
 PERFORM public.brandsub_require_super_admin();
 IF p_search IS NULL OR length(p_search)>100 OR p_filter IS NULL OR p_filter NOT IN ('','pending_review','approved','rejected','suspended','blocked') OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 1000000 THEN RAISE EXCEPTION 'Invalid filter' USING ERRCODE='22023';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO rows FROM(
 SELECT b.id,b.business_name,b.business_slug,b.status,b.created_at,u.email owner_email,to_jsonb(a) application,
 (SELECT max(expires_at) FROM public.business_subscriptions WHERE business_id=b.id AND status='active') expires_at
 FROM public.businesses b JOIN public.brandsub_provider_applications a ON a.business_id=b.id JOIN auth.users u ON u.id=b.owner_id
 WHERE (p_search='' OR strpos(lower(b.business_name||' '||b.business_slug||' '||coalesce(u.email,'')),lower(p_search))>0)
 AND (p_filter='' OR a.review_status=p_filter OR a.moderation_status=p_filter)
 ORDER BY b.created_at DESC,b.id LIMIT 50 OFFSET p_offset)x;
 RETURN rows;
END;$$;
CREATE OR REPLACE FUNCTION public.brandsub_admin_transactions(p_kind text,p_business_id uuid DEFAULT NULL,p_status text DEFAULT '',p_offset integer DEFAULT 0,p_from timestamptz DEFAULT NULL,p_to timestamptz DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$DECLARE rows jsonb;BEGIN
 PERFORM public.brandsub_require_super_admin();
 IF p_kind NOT IN ('billing','orders','ledger','audit') OR p_kind IS NULL OR p_status IS NULL OR length(p_status)>40 OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 1000000 OR (p_from IS NOT NULL AND p_to IS NOT NULL AND p_from>=p_to) THEN RAISE EXCEPTION 'Invalid filter' USING ERRCODE='22023';END IF;
 IF p_kind='billing' THEN
  SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO rows FROM(
  SELECT p.id,p.business_id,b.business_name,p.payment_type service,p.status,p.payment_reference reference,p.amount_kobo::text,p.created_at,c.mode,c.init_state,c.applied_at
  FROM public.business_payments p JOIN public.businesses b ON b.id=p.business_id LEFT JOIN public.brandsub_platform_checkouts c ON c.payment_id=p.id
  WHERE (p_business_id IS NULL OR p.business_id=p_business_id) AND (p_status='' OR p.status=p_status)
  AND (p_from IS NULL OR p.created_at>=p_from) AND (p_to IS NULL OR p.created_at<p_to) ORDER BY p.created_at DESC,p.id LIMIT 50 OFFSET p_offset)x;
 ELSIF p_kind='orders' THEN
  SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO rows FROM(
  SELECT o.id,o.business_id,b.business_name,c.username,c.display_name,o.service,o.status,o.provider_request_reference reference,o.amount_kobo::text,o.phone_number,o.review_reason,o.created_at
  FROM public.brandsub_management_orders o JOIN public.businesses b ON b.id=o.business_id JOIN public.brandsub_customer_accounts c ON c.id=o.customer_account_id AND c.business_id=o.business_id
  WHERE (p_business_id IS NULL OR o.business_id=p_business_id) AND (p_status='' OR (p_status='pending' AND o.status IN ('created','queued','processing','pending','review')) OR o.status=p_status)
  AND (p_from IS NULL OR o.created_at>=p_from) AND (p_to IS NULL OR o.created_at<p_to) ORDER BY o.created_at DESC,o.id LIMIT 50 OFFSET p_offset)x;
 ELSIF p_kind='ledger' THEN
  SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO rows FROM(
  SELECT l.id,c.business_id,b.business_name,c.username,c.display_name,l.operation service,'posted'::text status,l.external_reference reference,l.wallet_delta_kobo::text amount_kobo,l.source,l.created_at
  FROM public.brandsub_wallet_ledger l JOIN public.brandsub_customer_wallets w ON w.id=l.wallet_id JOIN public.brandsub_customer_accounts c ON c.id=w.customer_account_id JOIN public.businesses b ON b.id=c.business_id
  WHERE (p_business_id IS NULL OR c.business_id=p_business_id) AND (p_from IS NULL OR l.created_at>=p_from) AND (p_to IS NULL OR l.created_at<p_to) ORDER BY l.created_at DESC,l.id LIMIT 50 OFFSET p_offset)x;
 ELSE
  SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO rows FROM(
  SELECT a.id,a.business_id,b.business_name,a.actor_id,a.action,a.reason,a.details,a.created_at
  FROM public.brandsub_platform_audit a LEFT JOIN public.businesses b ON b.id=a.business_id
  WHERE (p_business_id IS NULL OR a.business_id=p_business_id) AND (p_from IS NULL OR a.created_at>=p_from) AND (p_to IS NULL OR a.created_at<p_to) ORDER BY a.created_at DESC,a.id LIMIT 50 OFFSET p_offset)x;
 END IF;RETURN rows;
END;$$;
CREATE OR REPLACE FUNCTION public.brandsub_provider_insert_guard() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$BEGIN NEW.status:='pending';RETURN NEW;END;$$;
DROP TRIGGER IF EXISTS brandsub_provider_insert_guard ON public.businesses;
CREATE TRIGGER brandsub_provider_insert_guard BEFORE INSERT ON public.businesses FOR EACH ROW EXECUTE FUNCTION public.brandsub_provider_insert_guard();
-- Disable new test-mode checkout creation from stale clients during rollout.
CREATE OR REPLACE FUNCTION public.prepare_registration_payment(p_business_id uuid,p_user_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$BEGIN
 PERFORM public.brandsub_backend_auth_check();
 RAISE EXCEPTION 'Refresh the provider portal to use approved Paystack Live billing' USING ERRCODE='22023';
END;$$;
-- Old registration finalizers must never be callable directly from a browser.
DO $$DECLARE f record;BEGIN
 FOR f IN SELECT p.oid::regprocedure signature FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.prokind='f' AND (
    p.proname IN ('prepare_registration_payment','finalize_verified_registration')
    OR replace(pg_catalog.pg_get_functiondef(p.oid),'"','') ~* '(insert[[:space:]]+into|update|delete[[:space:]]+from)[[:space:]]+(public[.])?(business_payments|business_subscriptions)([[:space:](]|$)'
  )
 LOOP EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated',f.signature);END LOOP;
 FOR f IN SELECT p.oid::regprocedure signature,p.proname FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
  WHERE n.nspname='public' AND p.proname IN ('brandsub_provider_application_submit','brandsub_admin_action','brandsub_admin_snapshot','brandsub_admin_providers','brandsub_admin_transactions','brandsub_owner_billing_context',
  'brandsub_platform_prepare_checkout','brandsub_platform_claim_checkout','brandsub_platform_save_checkout','brandsub_platform_payment_context','brandsub_platform_finalize_payment')
 LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated,service_role',f.signature);
  IF f.proname IN ('brandsub_platform_prepare_checkout','brandsub_platform_claim_checkout','brandsub_platform_save_checkout','brandsub_platform_payment_context','brandsub_platform_finalize_payment') THEN
   EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role',f.signature);
  ELSE EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated',f.signature);END IF;
 END LOOP;
END;$$;
REVOKE ALL ON FUNCTION public.brandsub_platform_audit_immutable(),public.brandsub_provider_application_seed(),public.brandsub_provider_status_guard(),public.brandsub_provider_insert_guard() FROM PUBLIC,anon,authenticated,service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
