SELECT
 to_regprocedure('public.brandsub_notification_send(uuid,uuid,text,text,uuid)') IS NOT NULL AS provider_messaging_ready,
 to_regprocedure('public.brandsub_notification_inbox(uuid,integer)') IS NOT NULL AS customer_inbox_ready,
 to_regprocedure('public.brandsub_notification_device(uuid,uuid,text,boolean)') IS NOT NULL AS device_registration_ready,
 to_regprocedure('public.brandsub_push_claim()') IS NOT NULL AS worker_queue_ready;
-- After running Setup-BrandSubPushSecrets.ps1 and its private clipboard SQL:
-- SELECT jobname, schedule, active FROM cron.job WHERE jobname='brandsub-push-worker';
