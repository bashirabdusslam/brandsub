// Supplier connection + service routes, KoliData-style. Same RPCs, edge functions, checks and messages as
// BusinessProviders + BusinessConnectionTest; split per supplier tab, new layout only.
import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { supabase } from "../../lib/supabase";
import { Icon } from "../icons";
import { Alerts, Chip, Field, FormCard, Note, Pill, SecretInput } from "../ui";

type ServiceCode = "data" | "airtime" | "cable" | "electricity";
type ProviderCode = "mkkdata" | "smeplug";
type FnResponse = { success?: boolean; provider_code?: string; has_credentials?: boolean; connection_status?: string; error?: string };
const SERVICES: { code: ServiceCode; name: string; description: string; icon: string }[] = [
  { code: "data", name: "Buy Data", description: "Mobile data bundles", icon: "signal" },
  { code: "airtime", name: "Airtime", description: "Mobile recharge", icon: "phone" },
  { code: "cable", name: "Cable TV", description: "TV subscriptions", icon: "tv" },
  { code: "electricity", name: "Electricity", description: "Electricity bill payments", icon: "bolt" },
];
const errMsg = (e: unknown) => e instanceof Error ? e.message : "Something went wrong. Please try again.";
const emptyRoutes = (): Record<ServiceCode, ProviderCode | null> => ({ data: null, airtime: null, cable: null, electricity: null });

async function accessToken(msg = "Session expired. Please login again.") {
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) throw new Error(msg);
  return data.session.access_token;
}
async function fnError(error: unknown, fallbackKey: "error" = "error"): Promise<string> {
  const v = error as { message?: string; context?: unknown };
  if (v?.context instanceof Response) { try { const body = await v.context.json(); if (body && typeof body[fallbackKey] === "string") return body[fallbackKey]; } catch { /* default */ } }
  return v?.message || "Request failed.";
}

/** Which supplier handles each service. */
export function RoutesCard({ businessId, onChanged }: { businessId: string; onChanged?: () => void }) {
  const [routes, setRoutes] = useState(emptyRoutes);
  const [saved, setSaved] = useState(emptyRoutes);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<ServiceCode | null>(null);
  const [error, setError] = useState("");
  const [msgs, setMsgs] = useState<Partial<Record<ServiceCode, string>>>({});
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const { data, error } = await supabase.rpc("get_brandsub_provider_routes", { p_business_id: businessId });
      if (error) throw error;
      if (!Array.isArray(data)) throw new Error("Invalid provider routes response.");
      const next = emptyRoutes();
      for (const item of data as { service_code: ServiceCode; provider_code: ProviderCode | null }[]) {
        if (!item || !SERVICES.some((s) => s.code === item.service_code)) continue;
        if (item.provider_code === null || item.provider_code === "mkkdata" || item.provider_code === "smeplug") next[item.service_code] = item.provider_code;
      }
      setRoutes(next); setSaved({ ...next }); setMsgs({});
    } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, [businessId]);
  useEffect(() => { void load(); }, [load]);
  async function save(code: ServiceCode) {
    if (saving || loading) return;
    setSaving(code); setError("");
    const provider = routes[code];
    try {
      const { data, error } = await supabase.rpc("save_brandsub_provider_route", { p_business_id: businessId, p_service_code: code, p_provider_code: provider });
      if (error) throw error;
      const r = data as { success?: boolean; service_code?: string; provider_code?: string | null } | null;
      if (r?.success !== true || r.service_code !== code || r.provider_code !== provider) throw new Error("Could not confirm saved provider.");
      setSaved((p) => ({ ...p, [code]: provider })); setMsgs((p) => ({ ...p, [code]: "Provider selection saved." })); onChanged?.();
    } catch (e) { setError(errMsg(e)); } finally { setSaving(null); }
  }
  return <FormCard icon="route" tone="violet" title="Service routes" subtitle="Choose the supplier that handles each service."
    aside={<button type="button" className="ka-icon-btn" aria-label="Refresh routes" disabled={loading || !!saving} onClick={() => void load()}><Icon name="refresh" /></button>}>
    <Note tone="amber" icon="info">Choosing a supplier does not start sales by itself. The supplier must be connected and your plans priced.</Note>
    <Alerts error={error} />
    {loading ? <p className="ka-loading">Loading provider routes…</p> : <div className="ka-svc">{SERVICES.map((s) => {
      const changed = routes[s.code] !== saved[s.code];
      return <div className="ka-listrow ka-route" key={s.code}>
        <Chip icon={s.icon} tone={saved[s.code] ? "indigo" : "slate"} />
        <div><strong>{s.name}</strong><small>{msgs[s.code] ? <span className="ka-ok">{msgs[s.code]}</span> : s.description}</small></div>
        <select className="ka-input" aria-label={`Supplier for ${s.name}`} value={routes[s.code] ?? ""} disabled={!!saving} onChange={(e) => { const v = e.target.value; setRoutes((p) => ({ ...p, [s.code]: v === "mkkdata" || v === "smeplug" ? v : null })); setMsgs((p) => ({ ...p, [s.code]: "" })); }}>
          <option value="">No supplier</option><option value="mkkdata">MKKdata</option><option value="smeplug">SMEPlug</option>
        </select>
        {changed && <button type="button" className="ka-btn is-primary ka-route-save" disabled={!!saving} onClick={() => void save(s.code)}>{saving === s.code ? "Saving…" : "Save"}</button>}
      </div>;
    })}</div>}
  </FormCard>;
}

/** MKKdata: connect with username + password (edge function issues the access token). */
export function MkkConnect({ businessId, onChanged, lastTested }: { businessId: string; onChanged?: () => void; lastTested?: string | null }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [hasCredentials, setHasCredentials] = useState(false);
  const [status, setStatus] = useState("not_connected");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.rpc("get_brandsub_provider_connections", { p_business_id: businessId });
      if (error) throw error;
      if (!Array.isArray(data)) throw new Error("Invalid connection status response.");
      const item = (data as { provider_code: string; has_credentials: boolean; connection_status: string }[]).find((x) => x.provider_code === "mkkdata");
      const saved = item?.has_credentials === true;
      setHasCredentials(saved); setStatus(saved ? item?.connection_status || "not_tested" : "not_connected");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load MKKdata connection status."); } finally { setLoading(false); }
  }, [businessId]);
  useEffect(() => { setUsername(""); setPassword(""); setConfirmRemove(false); setMessage(""); setError(""); void loadStatus(); }, [loadStatus]);
  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || loading) return;
    setBusy(true); setMessage(""); setError(""); setConfirmRemove(false);
    try {
      if (!username.trim() || !password) throw new Error("Please enter your MKKdata username and password.");
      const token = await accessToken("Your session has expired. Please log in again.");
      const { data, error } = await supabase.functions.invoke("brandsub-mkkdata-connect", { body: { business_id: businessId, username: username.trim(), password }, headers: { Authorization: `Bearer ${token}` } });
      if (error) throw new Error(await fnError(error));
      const r = data as FnResponse | null;
      if (r?.success !== true || r.provider_code !== "mkkdata" || r.connection_status !== "connected") throw new Error(r?.error || "MKKdata connection could not be verified.");
      setHasCredentials(true); setStatus("connected");
      setMessage("MKKdata connected successfully. Your AccessToken has been encrypted and securely saved.");
      await loadStatus(); onChanged?.();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to connect to MKKdata."); } finally { setPassword(""); setBusy(false); }
  }
  async function remove() {
    if (busy || loading || !hasCredentials) return;
    if (!confirmRemove) { setConfirmRemove(true); setMessage(""); setError(""); return; }
    setBusy(true); setError(""); setMessage("");
    try {
      const token = await accessToken("Your session has expired. Please log in again.");
      const { data, error } = await supabase.functions.invoke("brandsub-provider-credentials", { body: { action: "remove", business_id: businessId, provider_code: "mkkdata" }, headers: { Authorization: `Bearer ${token}` } });
      if (error) throw new Error(await fnError(error));
      const r = data as FnResponse | null;
      if (r?.success !== true || r.provider_code !== "mkkdata") throw new Error(r?.error || "Unable to confirm MKKdata connection removal.");
      setHasCredentials(false); setStatus("not_connected"); setUsername(""); setPassword(""); setConfirmRemove(false);
      setMessage("MKKdata connection removed successfully. The saved AccessToken has been deleted from BrandSub.");
      await loadStatus(); onChanged?.();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to remove the MKKdata connection."); } finally { setBusy(false); }
  }
  const label = !hasCredentials ? "Not connected" : status === "connected" ? "Connected" : status === "failed" ? "Connection failed" : "Not tested";
  return <FormCard icon="key" title={hasCredentials ? "Reconnect your MKKdata account" : "Connect your MKKdata account"} subtitle="Your password is only used to get an access token. It is never stored."
    aside={<button type="button" className="ka-icon-btn" aria-label={loading ? "Refreshing status" : "Refresh status"} disabled={loading || busy} onClick={() => { setError(""); void loadStatus(); }}><Icon name="refresh" /></button>}>
    <div className="ka-statusrow"><span>Status{lastTested ? <small> · tested {lastTested}</small> : null}</span><Pill tone={!hasCredentials ? "slate" : status === "connected" ? "green" : status === "failed" ? "red" : "amber"}>{loading ? "Checking…" : label}</Pill></div>
    {hasCredentials && <Note tone="green" icon="shield">Your MKKdata access token is encrypted and saved. To switch account or get a new token, sign in again below.</Note>}
    <form onSubmit={(e) => void connect(e)}>
      <div className="ka-fields2">
        <Field label="MKKdata username"><input className="ka-input" type="text" autoComplete="off" placeholder="Your MKKdata username" value={username} disabled={busy || loading} required onChange={(e) => setUsername(e.target.value)} /></Field>
        <Field label="MKKdata password"><SecretInput label="MKKdata password" autoComplete="new-password" placeholder="Your MKKdata password" value={password} disabled={busy || loading} onChange={setPassword} /></Field>
      </div>
      <Alerts error={error} message={message} />
      <div className="ka-actionrow">
        <button type="submit" className="ka-btn is-primary" disabled={busy || loading || !username.trim() || !password}><Icon name="plug" />{busy && !confirmRemove ? "Processing…" : hasCredentials ? "Reconnect MKKdata" : "Connect & verify"}</button>
      </div>
    </form>
    {hasCredentials && !confirmRemove && <div className="ka-dangerline"><span>Stop using this MKKdata account?</span><button type="button" className="ka-link is-danger" disabled={busy || loading} onClick={() => void remove()}><Icon name="trash" />Remove connection</button></div>}
    {hasCredentials && confirmRemove && <div className="ka-confirm" role="alert">
      <strong>Remove the MKKdata connection?</strong>
      <p>The saved access token will be deleted from BrandSub. Your MKKdata account is not deleted. You must reconnect before selling through MKKdata again.</p>
      <div className="ka-actionrow" style={{ marginTop: 10 }}>
        <button type="button" className="ka-btn is-danger" disabled={busy || loading} onClick={() => void remove()}>{busy ? "Processing…" : "Confirm remove"}</button>
        <button type="button" className="ka-btn" disabled={busy || loading} onClick={() => setConfirmRemove(false)}>Cancel</button>
      </div>
    </div>}
  </FormCard>;
}

/** Token-based supplier (SMEPlug): save / replace / remove an encrypted API token. */
export function TokenCredential({ businessId, provider = "smeplug", name = "SMEPlug", onChanged, lastTested }: { businessId: string; provider?: ProviderCode; name?: string; onChanged?: () => void; lastTested?: string | null }) {
  const [conn, setConn] = useState<{ has_credentials: boolean; connection_status: string }>({ has_credentials: false, connection_status: "not_connected" });
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const { data, error } = await supabase.rpc("get_brandsub_provider_connections", { p_business_id: businessId });
      if (error) throw error;
      if (!Array.isArray(data)) throw new Error("Invalid credential status response.");
      const item = (data as { provider_code: string; has_credentials: boolean; connection_status: string }[]).find((x) => x?.provider_code === provider);
      setConn({ has_credentials: item?.has_credentials === true, connection_status: typeof item?.connection_status === "string" ? item.connection_status : "not_connected" });
    } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, [businessId, provider]);
  useEffect(() => { void load(); }, [load]);
  async function call(action: "save" | "remove", apiToken?: string): Promise<FnResponse> {
    const at = await accessToken();
    const { data, error } = await supabase.functions.invoke("brandsub-provider-credentials", { body: { action, business_id: businessId, provider_code: provider, ...(action === "save" ? { api_token: apiToken } : {}) }, headers: { Authorization: `Bearer ${at}` } });
    if (error) {
      let message = "Credential request failed.";
      const context = (error as { context?: unknown }).context;
      if (context instanceof Response) { try { const body = await context.json(); if (body && typeof body.error === "string") message = body.error; } catch { message = error.message; } } else message = error.message;
      throw new Error(message);
    }
    const r = data as FnResponse | null;
    if (!r || r.success !== true || r.provider_code !== provider) throw new Error(r?.error || "Backend did not confirm the request.");
    return r;
  }
  async function save() {
    if (saving || loading) return;
    const t = token.trim();
    if (t.length < 8 || t.length > 4096) { setError("API token must contain 8–4096 characters."); return; }
    setSaving(true); setError(""); setMsg("");
    try {
      const r = await call("save", t);
      if (r.has_credentials !== true) throw new Error("Credential save was not confirmed.");
      setToken(""); await load(); setMsg("API token encrypted and saved. Connection has not been tested yet."); onChanged?.();
    } catch (e) { setError(errMsg(e)); } finally { setSaving(false); }
  }
  async function remove() {
    if (saving || loading) return;
    if (!confirmRemove) { setConfirmRemove(true); return; }
    setSaving(true); setError("");
    try { await call("remove"); setToken(""); setConfirmRemove(false); await load(); setMsg("Saved API credentials removed."); onChanged?.(); }
    catch (e) { setError(errMsg(e)); } finally { setSaving(false); }
  }
  const connected = conn.has_credentials;
  const label = !connected ? "Not connected" : conn.connection_status === "connected" ? "Connected" : conn.connection_status === "failed" ? "Failed" : "Not tested";
  return <FormCard icon="key" title={`Connect your ${name} account`} subtitle="Credentials are encrypted and stored securely. Saved tokens are never shown again."
    aside={<button type="button" className="ka-icon-btn" aria-label="Refresh status" disabled={loading || saving} onClick={() => void load()}><Icon name="refresh" /></button>}>
    <div className="ka-statusrow"><span>Status{lastTested ? <small> · tested {lastTested}</small> : null}</span><Pill tone={!connected ? "slate" : conn.connection_status === "connected" ? "green" : conn.connection_status === "failed" ? "red" : "amber"}>{loading ? "Checking…" : label}</Pill></div>
    {connected && <Note tone="green" icon="shield">An API token is saved for {name}. Enter a new one below to replace it.</Note>}
    <Field label={connected ? `Replace ${name} API token` : `${name} API token`} hint="Saving a token does not test that the supplier API is working.">
      <SecretInput label={`${name} API token`} autoComplete="new-password" placeholder="Paste your API token" value={token} disabled={saving} onChange={(v) => { setToken(v); setMsg(""); }} />
    </Field>
    <Alerts error={error} message={msg} />
    <div className="ka-actionrow">
      <button type="button" className="ka-btn is-primary" disabled={saving || token.trim().length < 8} onClick={() => void save()}><Icon name="key" />{saving && !confirmRemove ? "Processing…" : connected ? "Replace token" : "Save token"}</button>
    </div>
    {connected && !confirmRemove && <div className="ka-dangerline"><span>Stop using this {name} token?</span><button type="button" className="ka-link is-danger" disabled={saving} onClick={() => void remove()}><Icon name="trash" />Remove token</button></div>}
    {connected && confirmRemove && <div className="ka-confirm" role="alert">
      <strong>Remove the {name} token?</strong><p>The saved token is deleted from BrandSub. Services routed to {name} stop working until you add a new one.</p>
      <div className="ka-actionrow" style={{ marginTop: 10 }}>
        <button type="button" className="ka-btn is-danger" disabled={saving} onClick={() => void remove()}>{saving ? "Processing…" : "Confirm remove"}</button>
        <button type="button" className="ka-btn" disabled={saving} onClick={() => setConfirmRemove(false)}>Cancel</button>
      </div>
    </div>}
  </FormCard>;
}
