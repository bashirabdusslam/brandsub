-- Adds the 'kasuwa' customer app theme (UI phase 1).
-- NOT YET APPLIED. Review, then run once in the Supabase SQL editor.
--
-- What it changes:
--   1. brandsub_business_app_themes.theme_code CHECK constraint: allows 'kasuwa'
--      in addition to 'brandsub' and 'lunosub'.
--   2. public.brandsub_owner_app_theme_save(uuid, text): the only function that
--      validates theme_code. Body copied verbatim from supabase/schema.sql with
--      only the allowed list changed. CREATE OR REPLACE keeps its existing grants
--      (postgres, service_role, authenticated).
--
-- Not changed (they only read the stored value and need no edit):
--   public.brandsub_owner_app_theme_get(uuid), public.brandsub_public_app_theme(uuid).
--
-- Rollback: first move any business on 'kasuwa' back, e.g.
--   update public.brandsub_business_app_themes set theme_code = 'brandsub' where theme_code = 'kasuwa';
-- then restore the constraint and function from supabase/schema.sql.

begin;

alter table public.brandsub_business_app_themes
  drop constraint if exists brandsub_business_app_themes_theme_code_check;

alter table public.brandsub_business_app_themes
  add constraint brandsub_business_app_themes_theme_code_check
  check (theme_code = any (array['brandsub'::text, 'lunosub'::text, 'kasuwa'::text]));

CREATE OR REPLACE FUNCTION public.brandsub_owner_app_theme_save(p_business_id uuid, p_theme_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_access jsonb;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  v_access := public.get_brandsub_owner_overview(p_business_id);
  if (v_access ->> 'business_id') is distinct from p_business_id::text then
    raise exception 'Business access denied' using errcode = '42501';
  end if;
  if p_theme_code is null or p_theme_code not in ('brandsub', 'lunosub', 'kasuwa') then
    raise exception 'Choose a valid app theme' using errcode = '22023';
  end if;
  insert into public.brandsub_business_app_themes (business_id, theme_code)
  values (p_business_id, p_theme_code)
  on conflict (business_id) do update set theme_code = excluded.theme_code, updated_at = now();
  return jsonb_build_object('success', true, 'business_id', p_business_id, 'theme_code', p_theme_code);
end;
$function$;

commit;
