-- Read-only. This does not activate, subscribe or register anyone.
SELECT b.id AS business_id,b.business_name,b.business_slug,b.status,
 EXISTS (SELECT 1 FROM public.business_subscriptions s WHERE s.business_id=b.id
  AND s.status='active' AND s.starts_at<=now() AND s.expires_at>now()) AS subscription_valid
FROM public.businesses b
WHERE b.id='915236a2-6c24-4b78-acbd-1353557ee357'::uuid;

WITH providers AS (SELECT coalesce(public.brandsub_list_public_providers()::jsonb,'[]'::jsonb) AS items)
SELECT EXISTS(SELECT 1 FROM providers,jsonb_array_elements(items) provider
 WHERE provider->>'business_id'='915236a2-6c24-4b78-acbd-1353557ee357'
 AND provider->>'business_slug'='brandsub') AS official_store_visible;
