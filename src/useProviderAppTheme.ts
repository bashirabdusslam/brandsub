import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseAppTheme } from "./appThemeTypes";
import type { AppThemeCode } from "./appThemeTypes";
export function useProviderAppTheme(db: SupabaseClient, businessId: string | undefined) {
  const [state, setState] = useState<{businessId: string | undefined; theme: AppThemeCode; loading: boolean; error: string}>({businessId: undefined, theme: "brandsub", loading: false, error: ""});
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    if (!businessId) {
      setState({businessId, theme: "brandsub", loading: false, error: ""});
      return;
    }
    setState({businessId, theme: "brandsub", loading: true, error: ""});
    const timer = window.setTimeout(() => controller.abort(), 10000);
    void (async () => {
      try {
        const { data, error } = await db.rpc("brandsub_public_app_theme", {p_business_id: businessId}).abortSignal(controller.signal);
        if (error) throw error;
        const theme = parseAppTheme(data, businessId);
        if (!cancelled) setState({businessId, theme, loading: false, error: ""});
      } catch {
        if (!cancelled) setState({businessId, theme: "brandsub", loading: false, error: "Your provider’s saved theme could not load. Showing the standard layout."});
      } finally { window.clearTimeout(timer); }
    })();
    return () => { cancelled = true; controller.abort(); window.clearTimeout(timer); };
  }, [db, businessId]);
  return {
    theme: state.businessId === businessId ? state.theme : "brandsub" as AppThemeCode,
    ready: !businessId || (state.businessId === businessId && !state.loading),
    error: state.businessId === businessId ? state.error : "",
  };
}
