// Customer app theme picker, KoliData-style card. Same RPCs and checks as ProviderAppThemeSettings.
import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { supabase } from "../../lib/supabase";
import { APP_THEME_CODES, parseAppTheme } from "../../appThemeTypes";
import type { AppThemeCode } from "../../appThemeTypes";
import { Icon } from "../icons";
import { Alerts, FormCard, Pill } from "../ui";

const THEME_INFO: Record<AppThemeCode, { name: string; summary: string }> = {
  brandsub: { name: "BrandSub", summary: "Classic layout with a solid wallet card" },
  lunosub: { name: "LunoSub", summary: "Dark layout, white wallet card and service tiles" },
  kasuwa: { name: "Kasuwa", summary: "Bright layout, gradient wallet card and icon grid" },
};

function art(code: AppThemeCode, p: string, s: string): { box: CSSProperties; wallet: CSSProperties; tile: CSSProperties } {
  if (code === "lunosub") return { box: { background: s }, wallet: { background: "#fff" }, tile: { background: "rgba(255,255,255,.16)" } };
  if (code === "kasuwa") return { box: { background: "#fff7ed" }, wallet: { background: `linear-gradient(135deg, ${p}, #f59e0b)` }, tile: { background: `color-mix(in srgb, ${p} 20%, #fff)` } };
  return { box: { background: "#f1f5f9" }, wallet: { background: p }, tile: { background: `color-mix(in srgb, ${p} 18%, #fff)` } };
}

export default function ThemeCard({ businessId, primaryColor, secondaryColor }: { businessId: string; primaryColor: string; secondaryColor: string }) {
  const [selected, setSelected] = useState<AppThemeCode>("brandsub");
  const [saved, setSaved] = useState<AppThemeCode>("brandsub");
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  const lock = useRef(false);
  const generation = useRef(0);
  useEffect(() => {
    const id = ++generation.current;
    setReady(false); setLoading(true); setError(""); setNotice("");
    void (async () => {
      try {
        const { data, error: rpcError } = await supabase.rpc("brandsub_owner_app_theme_get", { p_business_id: businessId });
        if (rpcError) throw new Error("Unable to load app theme. Install the theme SQL and check your business subscription.");
        const theme = parseAppTheme(data, businessId);
        if (generation.current !== id) return;
        setSelected(theme); setSaved(theme); setReady(true);
      } catch (cause) { if (generation.current === id) setError(cause instanceof Error ? cause.message : "Unable to load app theme."); }
      finally { if (generation.current === id) setLoading(false); }
    })();
    return () => { generation.current++; };
  }, [businessId, retry]);
  async function save() {
    if (!ready || lock.current || selected === saved) return;
    lock.current = true; setSaving(true); setError(""); setNotice("");
    const id = generation.current;
    try {
      const { data, error: rpcError } = await supabase.rpc("brandsub_owner_app_theme_save", { p_business_id: businessId, p_theme_code: selected });
      if (rpcError) throw new Error("The app theme could not be saved. Check your connection and active subscription, then retry.");
      const confirmed = parseAppTheme(data, businessId);
      if (data.success !== true || confirmed !== selected) throw new Error("The saved theme could not be confirmed. Reload before retrying.");
      if (generation.current !== id) return;
      setSaved(confirmed); setNotice("App theme saved. Customers will see it when they refresh or reopen the app.");
    } catch (cause) { if (generation.current === id) setError(cause instanceof Error ? cause.message : "Unable to save app theme."); }
    finally { lock.current = false; if (generation.current === id) setSaving(false); }
  }
  const p = /^#[0-9a-f]{6}$/i.test(primaryColor) ? primaryColor : "#170061";
  const s = /^#[0-9a-f]{6}$/i.test(secondaryColor) ? secondaryColor : "#0f172a";
  return <FormCard icon="phone" tone="violet" title="Customer app theme" subtitle="Every theme uses your app name, logo and brand colours."
    aside={!loading ? <button type="button" className="ka-icon-btn" aria-label="Reload app theme" disabled={saving} onClick={() => setRetry((v) => v + 1)}><Icon name="refresh" /></button> : undefined}>
    {loading && <p className="ka-loading" role="status">Loading app theme…</p>}
    {ready && <>
      <div className="ka-theme-grid" role="group" aria-label="Customer app theme">{APP_THEME_CODES.map((code) => { const a = art(code, p, s); return <button type="button" key={code} aria-pressed={selected === code} className={`ka-theme${selected === code ? " is-on" : ""}`} disabled={saving} onClick={() => { setSelected(code); setNotice(""); setError(""); }}>
        <span className="ka-theme-art" style={a.box} aria-hidden="true"><i style={a.wallet} /><em><span style={a.tile} /><span style={a.tile} /><span style={a.tile} /><span style={a.tile} /></em></span>
        <strong>{THEME_INFO[code].name}{saved === code ? <Pill tone="green">Live</Pill> : selected === code ? <Pill tone="indigo">Selected</Pill> : null}</strong>
        <small>{THEME_INFO[code].summary}</small>
      </button>; })}</div>
      <div className="ka-actionrow"><span className="ka-sub" style={{ margin: 0, flex: "1 1 200px" }}>Previews are examples only.</span><button type="button" className="ka-btn is-primary ka-push" disabled={saving || selected === saved} onClick={() => void save()}><Icon name="check" />{saving ? "Saving…" : "Save theme"}</button></div>
    </>}
    {(error || notice) && <div style={{ marginTop: 14 }}><Alerts error={error} message={notice} /></div>}
  </FormCard>;
}
