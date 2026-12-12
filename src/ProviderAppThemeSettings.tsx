import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { supabase } from "./lib/supabase";
import { APP_THEME_CODES, parseAppTheme } from "./appThemeTypes";
import type { AppThemeCode } from "./appThemeTypes";
import "./ProviderAppThemes.css";

const THEME_INFO: Record<AppThemeCode, {name: string; summary: string; promo: string}> = {
  brandsub: {name: "BrandSub", summary: "Classic layout with a solid wallet card", promo: "Pay bills with ease"},
  lunosub: {name: "LunoSub", summary: "Dark layout, white wallet card and service tiles", promo: "Get the Best Data Deals"},
  kasuwa: {name: "Kasuwa", summary: "Bright layout, gradient wallet card and icon grid", promo: "Cheap data for every network"},
};
export default function ProviderAppThemeSettings({businessId, businessName, primaryColor, secondaryColor}: {
  businessId: string; businessName: string; primaryColor: string; secondaryColor: string;
}) {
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
        const {data, error: rpcError} = await supabase.rpc("brandsub_owner_app_theme_get", {p_business_id:businessId});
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
      const {data, error: rpcError} = await supabase.rpc("brandsub_owner_app_theme_save", {p_business_id:businessId, p_theme_code:selected});
      if (rpcError) throw new Error("The app theme could not be saved. Check your connection and active subscription, then retry.");
      const confirmed = parseAppTheme(data, businessId);
      if (data.success !== true || confirmed !== selected) throw new Error("The saved theme could not be confirmed. Reload before retrying.");
      if (generation.current !== id) return;
      setSaved(confirmed); setNotice("App theme saved. Customers will see it when they refresh or reopen the app.");
    } catch (cause) { if (generation.current === id) setError(cause instanceof Error ? cause.message : "Unable to save app theme."); }
    finally { lock.current = false; if (generation.current === id) setSaving(false); }
  }
  const style = {"--theme-preview-primary":/^#[0-9a-f]{6}$/i.test(primaryColor) ? primaryColor : "#170061", "--theme-preview-secondary":/^#[0-9a-f]{6}$/i.test(secondaryColor) ? secondaryColor : "#0f172a"} as CSSProperties;
  return <section className="bo-panel bo-app-theme" style={style}>
    <h2>Customer App Theme</h2><p className="bo-description">Choose how your customer app looks. Every theme uses your business name, logo and brand colours.</p>
    {loading && <p role="status">Loading app theme…</p>}
    {ready && <>
      <div className="bo-theme-options" role="group" aria-label="Customer app theme">{APP_THEME_CODES.map(code=><button type="button" key={code} aria-pressed={selected === code} className={`bo-theme-option ${selected === code ? "is-selected" : ""}`} disabled={saving} onClick={()=>{setSelected(code);setNotice("");setError("");}}>
        <span className={`bo-theme-preview bo-theme-preview-${code}`} aria-hidden="true"><span className="bo-preview-brand">{businessName}</span><span className="bo-preview-wallet"><small>Wallet Balance</small><strong>₦0.00</strong><span>＋ Fund Wallet</span></span><span className="bo-preview-actions"><i/><i/><i/><i/></span><span className="bo-preview-promo">{THEME_INFO[code].promo}</span><span className="bo-preview-nav">Home　 ·　 Wallet　 ·　 Profile</span></span>
        <span className="bo-theme-caption"><strong>{THEME_INFO[code].name}</strong><span>{selected === code ? "Selected" : "Select theme"}</span></span><small>{THEME_INFO[code].summary}{saved === code ? " · Live now" : ""}</small>
      </button>)}</div>
      <p className="bo-description">Preview balances are examples. Wallets, payments and customer accounts use the same existing services.</p>
      <button type="button" className="bo-branding-save" disabled={saving || selected === saved} onClick={()=>void save()}>{saving ? "Saving…" : "Save App Theme"}</button>
    </>}
    {error && <p className="bo-error" role="alert">{error}</p>}{notice && <p className="bo-branding-success" role="status">{notice}</p>}
    {!loading && <button type="button" className="bo-refresh" disabled={saving} onClick={()=>setRetry(value=>value+1)}>Reload App Theme</button>}
  </section>;
}
