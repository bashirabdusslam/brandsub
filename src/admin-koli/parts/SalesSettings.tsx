// Data purchase switch, data setup check and airtime limits, KoliData-style. Same RPCs, edge function, parsing
// and messages as ProviderDataPurchases, ProviderDataReadiness and ProviderAirtimeSettings; only the layout is new.
import { useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";
import { Icon } from "../icons";
import { Alerts, Chip, Field, FormCard, Note, Pill, Switch } from "../ui";

const msg = (c: unknown, f: string) => c && typeof c === "object" && "message" in c ? String((c as { message: unknown }).message) : f;
function Check({ ok, label, value }: { ok: boolean; label: string; value: string }) {
  return <div className="ka-checkrow"><span className={`ka-tick ${ok ? "is-ok" : "is-no"}`}><Icon name={ok ? "check" : "alert"} /></span><div><strong>{label}</strong><small>{value}</small></div></div>;
}

/* ---------- Data purchases switch ---------- */
type PSetup = { business_id: string; data_enabled: boolean; provider_code: "mkkdata" | "smeplug" | null; connection_ready: boolean; service_enabled: boolean; published: boolean; eligible_plans: number };
function parsePurchase(value: unknown, businessId: string): PSetup {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid purchase settings response.");
  const row = value as Record<string, unknown>;
  if (row.business_id !== businessId || typeof row.data_enabled !== "boolean" || ![null, "mkkdata", "smeplug"].includes(row.provider_code as string | null) ||
    typeof row.connection_ready !== "boolean" || typeof row.service_enabled !== "boolean" || typeof row.published !== "boolean" || typeof row.eligible_plans !== "number" ||
    !Number.isSafeInteger(row.eligible_plans) || row.eligible_plans < 0) throw new Error("Could not verify purchase settings.");
  return row as PSetup;
}
export function DataPurchasesCard({ businessId }: { businessId: string }) {
  const [setup, setSetup] = useState<PSetup | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refresh, setRefresh] = useState(0);
  const generation = useRef(0); const lock = useRef(false);
  useEffect(() => {
    const id = ++generation.current;
    setLoading(true); setSetup(null); setError(""); setNotice("");
    void (async () => {
      try { const r = await supabase.rpc("brandsub_owner_data_purchase_settings_get", { p_business_id: businessId }); if (r.error) throw r.error; const n = parsePurchase(r.data, businessId); if (id === generation.current) setSetup(n); }
      catch (c) { if (id === generation.current) setError(msg(c, "Unable to update purchases. Please try again.")); }
      finally { if (id === generation.current) setLoading(false); }
    })();
    return () => { generation.current++; };
  }, [businessId, refresh]);
  const ready = !!setup?.provider_code && setup.connection_ready && setup.service_enabled && setup.published && setup.eligible_plans > 0;
  async function change() {
    if (!setup || lock.current || loading) return;
    const enabled = !setup.data_enabled, supplier = setup.provider_code, id = generation.current;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const r = await supabase.rpc("brandsub_owner_data_purchase_settings_save", { p_business_id: businessId, p_data_enabled: enabled, p_expected_provider_code: supplier });
      if (r.error) throw r.error;
      const n = parsePurchase(r.data, businessId);
      if (r.data?.success !== true || n.data_enabled !== enabled) throw new Error("The server did not confirm this change.");
      if (id === generation.current) { setSetup(n); setNotice(enabled ? "Customer data purchases enabled." : "New data purchases paused. Existing orders keep their recorded status."); }
    } catch (c) { if (id === generation.current) setError(msg(c, "Unable to update purchases. Please try again.")); }
    finally { lock.current = false; if (id === generation.current) setBusy(false); }
  }
  async function testSmeplug() {
    if (lock.current || loading || setup?.provider_code !== "smeplug") return;
    const id = generation.current;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const { data: auth, error: authError } = await supabase.auth.getSession();
      if (authError || !auth.session) throw new Error("Please sign in again.");
      const r = await supabase.functions.invoke("brandsub-smeplug-test", { body: { business_id: businessId }, headers: { Authorization: `Bearer ${auth.session.access_token}` } });
      if (r.error) { let d = "SMEPlug connection could not be verified."; if (r.error.context instanceof Response) { try { const b = await r.error.context.json(); if (typeof b.message === "string") d = b.message; } catch { /* keep fallback */ } } throw new Error(d); }
      if (r.data?.success !== true || r.data.business_id !== businessId || r.data.provider_code !== "smeplug" || r.data.connected !== true) throw new Error("Could not confirm your supplier connection.");
      if (id === generation.current) setRefresh((v) => v + 1);
    } catch (c) { if (id === generation.current) setError(msg(c, "Unable to update purchases. Please try again.")); }
    finally { lock.current = false; if (id === generation.current) setBusy(false); }
  }
  const supplierLabel = setup?.provider_code === "mkkdata" ? "MKKdata" : setup?.provider_code === "smeplug" ? "SMEPlug" : "Not selected";
  return <FormCard icon="signal" tone="blue" title="Data sales" subtitle="Let customers buy confirmed plans with their wallet balance and PIN."
    aside={<button type="button" className="ka-icon-btn" aria-label="Refresh data sales setup" disabled={loading || busy} onClick={() => setRefresh((v) => v + 1)}><Icon name="refresh" /></button>}>
    {loading && <p className="ka-loading" role="status">Checking purchase settings…</p>}
    {setup && <>
      <div className="ka-statusline ka-gw-status">
        <Chip icon={setup.data_enabled ? "check" : "power"} tone={setup.data_enabled ? "green" : "slate"} />
        <div><strong>New data purchases are {setup.data_enabled ? "on" : "paused"}</strong><small>Supplier: {supplierLabel} · {setup.eligible_plans} eligible plan{setup.eligible_plans === 1 ? "" : "s"}</small></div>
        <Switch label="Customer data purchases" on={setup.data_enabled} disabled={busy || (!setup.data_enabled && !ready)} onChange={() => void change()} />
      </div>
      {!ready && <Note tone="amber" icon="alert"><b>Finish setup first:</b> {!setup.provider_code ? "choose a supplier; " : ""}{!setup.connection_ready ? "connect and test its API; " : ""}{!setup.service_enabled ? "turn on Buy Data in Branding; " : ""}{!setup.published ? "publish your store; " : ""}{setup.eligible_plans < 1 ? "show a confirmed plan with a valid supplier plan ID and price." : ""}</Note>}
      {setup.provider_code === "smeplug" && <div className="ka-actionrow" style={{ marginTop: 0, marginBottom: 12 }}><button type="button" className="ka-btn" disabled={busy} onClick={() => void testSmeplug()}><Icon name="plug" />Test SMEPlug connection</button></div>}
      <p className="ka-sub">Each new order is checked against your supplier, plan and balance. Unconfirmed supplier responses go to Pending sales; they are not resent or refunded automatically.</p>
    </>}
    <Alerts error={error} message={notice} />
  </FormCard>;
}

/* ---------- Data setup check ---------- */
type Summary = { supplier: string | null; connected: boolean; enabled: boolean; visible: number; other: number; unconfirmed: number };
type Row = Record<string, unknown>;
function rows(v: unknown): Row[] { if (!Array.isArray(v) || !v.every((r) => r && typeof r === "object" && !Array.isArray(r))) throw new Error("Invalid setup status response."); return v; }
const confirmed = (p: Row) => !!p.provider_verified_at || (p.catalog_source === "manual" && !!p.manual_confirmed_at);
export function DataSetupCard({ businessId }: { businessId: string }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const generation = useRef(0);
  useEffect(() => {
    const id = ++generation.current;
    setLoading(true); setError(""); setSummary(null);
    void (async () => {
      try {
        const args = { p_business_id: businessId };
        const res = await Promise.all([supabase.rpc("get_brandsub_provider_routes", args), supabase.rpc("get_brandsub_provider_connections", args), supabase.rpc("get_brandsub_business_services", args), supabase.rpc("get_brandsub_owner_data_plans", args)]);
        for (const r of res) if (r.error) throw r.error;
        const [routes, connections, services, plans] = res.map((r) => rows(r.data));
        const raw = routes.find((r) => r.service_code === "data")?.provider_code;
        const supplier = raw === "mkkdata" || raw === "smeplug" ? raw : null;
        const connected = connections.some((r) => r.provider_code === supplier && r.has_credentials === true && r.connection_status === "connected");
        const enabled = services.some((r) => r.service_code === "data" && r.is_enabled === true);
        const visible = !supplier || !connected || !enabled ? 0 : plans.filter((p) => p.provider_code === supplier && p.is_enabled === true && confirmed(p) &&
          ["mtn", "airtel", "glo", "9mobile"].includes(String(p.network_code)) &&
          (supplier === "mkkdata" ? /^[1-9][0-9]{0,14}$/.test(String(p.provider_plan_id)) : /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(String(p.provider_plan_id))) &&
          Number.isFinite(Number(p.selling_price)) && Number.isFinite(Number(p.provider_price)) && Number(p.provider_price) > 0 && Number(p.selling_price) >= Number(p.provider_price) &&
          Number(p.selling_price) <= 90000000000000 && Math.abs(Number(p.selling_price) * 100 - Math.round(Number(p.selling_price) * 100)) < 0.000001 &&
          Math.abs(Number(p.provider_price) * 100 - Math.round(Number(p.provider_price) * 100)) < 0.000001).length;
        const next = { supplier, connected, enabled, visible, other: plans.filter((p) => p.is_enabled === true && p.provider_code !== supplier).length, unconfirmed: plans.filter((p) => p.provider_code === supplier && !confirmed(p)).length };
        if (id === generation.current) setSummary(next);
      } catch (c) { if (id === generation.current) setError(msg(c, "Unable to check data setup.")); }
      finally { if (id === generation.current) setLoading(false); }
    })();
    return () => { generation.current++; };
  }, [businessId, refresh]);
  return <FormCard icon="check" tone="green" title="Data setup check" subtitle="Your Buy Data route and its plans must use the same supplier."
    aside={<button type="button" className="ka-btn is-sm" disabled={loading} onClick={() => setRefresh((v) => v + 1)}><Icon name="refresh" />Check</button>}>
    {loading && <p className="ka-loading" role="status">Checking your services, supplier and plans…</p>}
    <Alerts error={error} />
    {summary && <>
      <div className="ka-checks">
        <Check ok={!!summary.supplier} label="Buy Data supplier" value={summary.supplier === "mkkdata" ? "MKKdata" : summary.supplier === "smeplug" ? "SMEPlug" : "Choose one in API Connection"} />
        <Check ok={summary.connected} label="Supplier connection" value={summary.connected ? "Connected" : "Connect and test it in API Connection"} />
        <Check ok={summary.enabled} label="Buy Data service" value={summary.enabled ? "Turned on" : "Turn it on in Branding → Services"} />
        <Check ok={summary.visible > 0} label="Plans customers can buy" value={`${summary.visible} eligible`} />
      </div>
      {summary.unconfirmed > 0 && <Note tone="amber" icon="alert">{summary.unconfirmed} plan(s) need provider verification or manual cost confirmation before you can show them.</Note>}
      {summary.other > 0 && <Note tone="amber" icon="info">{summary.other} shown plan(s) belong to a different supplier and will not appear in Buy Data.</Note>}
    </>}
  </FormCard>;
}

/* ---------- Airtime limits ---------- */
type ASetup = { business_id: string; is_enabled: boolean; min_amount_kobo: string; max_amount_kobo: string; provider_code: string | null; connection_ready: boolean; service_enabled: boolean; published: boolean };
function parseAirtime(value: unknown, businessId: string): ASetup {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid airtime setup response.");
  const row = value as Record<string, unknown>;
  const amount = (v: unknown) => typeof v === "string" && /^[1-9][0-9]{0,7}$/.test(v) && BigInt(v) >= 100n && BigInt(v) <= 10000000n && BigInt(v) % 100n === 0n;
  if (row.business_id !== businessId || typeof row.is_enabled !== "boolean" || !amount(row.min_amount_kobo) || !amount(row.max_amount_kobo) || BigInt(String(row.min_amount_kobo)) > BigInt(String(row.max_amount_kobo)) ||
    !(row.provider_code === null || typeof row.provider_code === "string") || typeof row.connection_ready !== "boolean" || typeof row.service_enabled !== "boolean" || typeof row.published !== "boolean") throw new Error("Could not verify airtime settings.");
  return row as ASetup;
}
export function AirtimeCard({ businessId }: { businessId: string }) {
  const [setup, setSetup] = useState<ASetup | null>(null), [enabled, setEnabled] = useState(false), [minimum, setMinimum] = useState("100"), [maximum, setMaximum] = useState("5000");
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState(""), [retry, setRetry] = useState(0);
  const generation = useRef(0), lock = useRef(false);
  function apply(r: ASetup) { setSetup(r); setEnabled(r.is_enabled); setMinimum(String(Number(r.min_amount_kobo) / 100)); setMaximum(String(Number(r.max_amount_kobo) / 100)); }
  useEffect(() => {
    const id = ++generation.current; setLoading(true); setSetup(null); setError(""); setNotice("");
    void (async () => { try { const r = await supabase.rpc("brandsub_owner_airtime_settings_get", { p_business_id: businessId }); if (r.error) throw r.error; const n = parseAirtime(r.data, businessId); if (id === generation.current) apply(n); } catch (c) { if (id === generation.current) setError(msg(c, "Unable to save airtime settings.")); } finally { if (id === generation.current) setLoading(false); } })();
    return () => { generation.current++; };
  }, [businessId, retry]);
  const ready = setup?.provider_code === "mkkdata" && setup.connection_ready && setup.service_enabled && setup.published;
  const dirty = !!setup && (enabled !== setup.is_enabled || minimum !== String(Number(setup.min_amount_kobo) / 100) || maximum !== String(Number(setup.max_amount_kobo) / 100));
  async function save() {
    if (!setup || loading || lock.current) return;
    if (!/^[1-9][0-9]{0,5}$/.test(minimum) || !/^[1-9][0-9]{0,5}$/.test(maximum) || Number(maximum) > 100000 || Number(minimum) > Number(maximum)) { setError("Enter whole-naira limits between 1 and 100000, with minimum no higher than maximum."); return; }
    const id = generation.current, eEnabled = enabled, eMin = Number(minimum), eMax = Number(maximum);
    lock.current = true; setSaving(true); setError(""); setNotice("");
    try {
      const r = await supabase.rpc("brandsub_owner_airtime_settings_save", { p_business_id: businessId, p_is_enabled: eEnabled, p_min_naira: eMin, p_max_naira: eMax, p_expected_provider_code: setup.provider_code });
      if (r.error) throw r.error;
      const row = parseAirtime(r.data, businessId);
      if (r.data?.success !== true || row.is_enabled !== eEnabled || Number(row.min_amount_kobo) !== eMin * 100 || Number(row.max_amount_kobo) !== eMax * 100) throw new Error("The server did not confirm your airtime settings.");
      if (id === generation.current) { apply(row); setNotice(row.is_enabled ? "Airtime purchases enabled." : "New airtime purchases paused."); }
    } catch (c) { if (id === generation.current) setError(msg(c, "Unable to save airtime settings.")); } finally { lock.current = false; if (id === generation.current) setSaving(false); }
  }
  return <FormCard icon="phone" tone="amber" title="Airtime sales & limits" subtitle="MKKdata airtime. ₦100 airtime costs the customer ₦100 from their wallet."
    aside={<button type="button" className="ka-icon-btn" aria-label="Refresh airtime setup" disabled={loading || saving} onClick={() => setRetry((v) => v + 1)}><Icon name="refresh" /></button>}>
    {loading && <p className="ka-loading" role="status">Loading airtime setup…</p>}
    {setup && <>
      <div className="ka-statusline ka-gw-status">
        <Chip icon={enabled ? "check" : "power"} tone={enabled ? "green" : "slate"} />
        <div><strong>Customer airtime purchases</strong><small>Supplier: {setup.provider_code === "mkkdata" ? "MKKdata" : setup.provider_code ? "Choose MKKdata in API Connection" : "Not selected"} · currently {setup.is_enabled ? "on" : "paused"}</small></div>
        <Switch label="Enable customer airtime purchases" on={enabled} disabled={saving || (!ready && !enabled)} onChange={setEnabled} />
      </div>
      {!ready && <Note tone="amber" icon="alert"><b>Finish setup:</b> {setup.provider_code !== "mkkdata" ? "select MKKdata for Airtime in API Connection; " : ""}{!setup.connection_ready ? "connect your supplier; " : ""}{!setup.service_enabled ? "turn on Airtime in Branding; " : ""}{!setup.published ? "publish your store." : ""}</Note>}
      <div className="ka-fields2">
        <Field label="Minimum airtime (₦)"><input className="ka-input" type="number" min="1" max="100000" step="1" inputMode="numeric" value={minimum} disabled={saving} onChange={(e) => setMinimum(e.target.value)} /></Field>
        <Field label="Maximum airtime (₦)"><input className="ka-input" type="number" min="1" max="100000" step="1" inputMode="numeric" value={maximum} disabled={saving} onChange={(e) => setMaximum(e.target.value)} /></Field>
      </div>
      <p className="ka-sub">Keep your MKKdata wallet funded. An uncertain result is held for review; retrying the same order never sends a second recharge.</p>
      <Alerts error={error} message={notice} />
      <div className="ka-actionrow">{dirty && <Pill tone="amber">Unsaved changes</Pill>}<button type="button" className="ka-btn is-primary ka-push" disabled={saving || !dirty || (enabled && !ready)} onClick={() => void save()}><Icon name="check" />{saving ? "Saving…" : "Save airtime settings"}</button></div>
    </>}
    {!setup && <Alerts error={error} />}
  </FormCard>;
}
