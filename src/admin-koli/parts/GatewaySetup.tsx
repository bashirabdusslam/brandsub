// Payment gateway setup, KoliData-style. Same RPCs, edge functions, key checks and messages as
// BusinessPaystackSettings + ProviderFundingBanks; only the layout is new.
import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { supabase } from "../../lib/supabase";
import { Icon } from "../icons";
import { Alerts, Chip, Field, FormCard, Note, OptionCards, Pill, SecretInput, Segmented } from "../ui";

type Gateway = "paystack" | "flutterwave" | "billstack";
type Mode = "test" | "live";
type ConnectionStatus = { connected: boolean; configured?: boolean; mode?: Mode | null; verified_at?: string | null; verification_status?: string };

const settings = {
  paystack: { name: "Paystack", statusRpc: "brandsub_owner_paystack_status", connectFunction: "brandsub-paystack-connect", text: "Cards, transfer and USSD" },
  flutterwave: { name: "Flutterwave", statusRpc: "brandsub_owner_flutterwave_status", connectFunction: "brandsub-flutterwave-connect", text: "Cards and bank transfer" },
  billstack: { name: "Billstack", statusRpc: "brandsub_owner_billstack_status", connectFunction: "brandsub-billstack-connect", text: "Dedicated bank accounts" },
} as const;

function parseStatus(value: unknown, businessId: string): ConnectionStatus {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid payment settings response.");
  const data = value as Record<string, unknown>;
  if (typeof data.connected !== "boolean" || (data.business_id !== undefined && data.business_id !== businessId)) throw new Error("Invalid payment settings response.");
  if (data.mode !== undefined && data.mode !== null && data.mode !== "test" && data.mode !== "live") throw new Error("Invalid connection mode.");
  return { connected: data.connected, configured: data.configured === true, mode: data.mode as Mode | null | undefined, verified_at: typeof data.verified_at === "string" ? data.verified_at : null, verification_status: typeof data.verification_status === "string" ? data.verification_status : undefined };
}
function validKey(gateway: Gateway, mode: Mode, key: string) {
  if (gateway === "paystack") return new RegExp(`^sk_${mode}_[A-Za-z0-9]{16,200}$`).test(key);
  if (gateway === "flutterwave") { if (!/^[\x21-\x7e]{16,512}$/.test(key)) return false; return mode === "test" ? key.startsWith("FLWSECK_TEST-") : key.startsWith("FLWSECK-"); }
  return /^[\x21-\x7e]{16,512}$/.test(key);
}
async function invokeMessage(error: unknown): Promise<string> {
  const fallback = "Could not save the connection. Please try again.";
  if (!error || typeof error !== "object") return fallback;
  const context = (error as { context?: unknown }).context;
  if (context instanceof Response) { try { const body = await context.clone().json(); if (typeof body?.message === "string") return body.message; } catch { /* keep fallback */ } }
  return fallback;
}

function ConnectionForm({ businessId, gateway }: { businessId: string; gateway: Gateway }) {
  const config = settings[gateway];
  const hasMode = gateway !== "billstack";
  const [status, setStatus] = useState<ConnectionStatus | null>(null);
  const [mode, setMode] = useState<Mode>("test");
  const [secret, setSecret] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const request = useRef(0);
  const lock = useRef(false);
  const mounted = useRef(false);

  const load = useCallback(async (): Promise<boolean> => {
    const id = ++request.current;
    setLoading(true); setStatus(null); setError("");
    try {
      const result = await supabase.rpc(config.statusRpc, { p_business_id: businessId });
      if (result.error) throw new Error(result.error.message);
      const value = parseStatus(result.data, businessId);
      if (!mounted.current || id !== request.current) return false;
      setStatus(value); if (value.mode) setMode(value.mode);
      return true;
    } catch (cause) {
      if (mounted.current && id === request.current) setError(cause instanceof Error ? cause.message : "Could not load payment settings.");
      return false;
    } finally { if (mounted.current && id === request.current) setLoading(false); }
  }, [businessId, config.statusRpc]);
  useEffect(() => { mounted.current = true; void load(); return () => { mounted.current = false; request.current++; }; }, [load]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || loading) return;
    const entered = secret.trim();
    if (!validKey(gateway, mode, entered)) { setError(`Enter a valid ${config.name} secret key.`); return; }
    lock.current = true; setSaving(true); setError(""); setNotice(""); setSecret("");
    try {
      const body = hasMode ? { business_id: businessId, secret_key: entered, mode } : { business_id: businessId, secret_key: entered };
      const result = await supabase.functions.invoke(config.connectFunction, { body });
      if (!mounted.current) return;
      if (result.error) throw new Error(await invokeMessage(result.error));
      if (result.data?.success !== true) throw new Error(typeof result.data?.message === "string" ? result.data.message : "The server did not confirm the connection.");
      const refreshed = await load();
      if (mounted.current && refreshed) setNotice(gateway === "billstack" ? "Billstack key saved. Connection verification requires successful bank account creation." : `${config.name} connection saved. Customer funding has a separate activation process.`);
    } catch (cause) { if (mounted.current) setError(cause instanceof Error ? cause.message : "Could not save payment settings."); }
    finally { lock.current = false; if (mounted.current) setSaving(false); }
  }

  const statusLabel = status?.connected ? (hasMode ? `${status.mode === "live" ? "Live" : "Test"} key connected` : "Connected")
    : status?.verification_status === "disabled" ? "Connection disabled"
    : gateway === "billstack" && status?.configured ? "Key saved — awaiting verification" : "Not connected";
  const tone = status?.connected ? "green" : status?.verification_status === "disabled" ? "red" : status?.configured ? "amber" : "slate";
  const verified = status?.verified_at && !Number.isNaN(Date.parse(status.verified_at)) ? new Date(status.verified_at).toLocaleString("en-NG", { timeZone: "Africa/Lagos" }) : null;

  return <>
    <div className="ka-statusline ka-gw-status">
      <Chip icon={status?.connected ? "shield" : "plug"} tone={tone === "slate" ? "slate" : tone} />
      <div><strong>{loading ? "Checking connection…" : status ? `${config.name}: ${statusLabel}` : "Status unavailable"}</strong><small>{verified ? `Last verified ${verified}` : "Saved keys are encrypted and cannot be viewed here."}</small></div>
      {!loading && status && <Pill tone={tone}>{status.connected ? "Active" : status.configured ? "Saved" : status.verification_status === "disabled" ? "Disabled" : "Inactive"}</Pill>}
    </div>
    <form onSubmit={(e) => void submit(e)}>
      {hasMode && <Field group label="Connection mode" hint="Save a matching key to update the business’s connection.">
        <div><Segmented label="Connection mode" value={mode} onChange={(v) => { if (saving || loading) return; setMode(v); setSecret(""); setNotice(""); setError(""); }} options={[["test", "Test"], ["live", "Live"]] as const} /></div>
      </Field>}
      <Field label={`${config.name} ${hasMode ? `${mode} ` : ""}secret key`} hint="A new key replaces the one saved for this business.">
        <SecretInput label={`${config.name} secret key`} value={secret} onChange={setSecret} disabled={saving || loading || !status}
          placeholder={gateway === "paystack" ? `sk_${mode}_…` : gateway === "flutterwave" ? (mode === "test" ? "FLWSECK_TEST-…" : "FLWSECK-…") : "Enter your Billstack secret key"} />
      </Field>
      <Note icon="info">{gateway === "billstack" ? "Saving a key does not confirm a working bank connection or enable wallet funding." : "Saving a key does not automatically enable customer funding."}</Note>
      <Alerts error={error} message={notice} />
      <div className="ka-actionrow">
        <button type="submit" className="ka-btn is-primary" disabled={saving || loading || !status || !secret.trim()}><Icon name="key" />{saving ? (gateway === "billstack" ? "Saving…" : "Verifying…") : status?.connected || status?.configured ? "Replace connection" : `Connect ${config.name}`}</button>
        <button type="button" className="ka-btn ka-refresh" aria-label="Reload status" disabled={saving || loading} onClick={() => { setNotice(""); void load(); }}><Icon name="refresh" /><span className="ka-btn-label">Reload status</span></button>
      </div>
    </form>
  </>;
}

const BANKS = ["9PSB", "SAFEHAVEN", "PROVIDUS"] as const;
type Bank = typeof BANKS[number];
const bankLabels: Record<Bank, string> = { "9PSB": "9PSB", SAFEHAVEN: "Safehaven", PROVIDUS: "Providus" };
function parseBanks(value: unknown, businessId: string): Bank[] {
  if (!value || typeof value !== "object") throw new Error("Invalid funding settings response.");
  const item = value as { business_id?: unknown; allowed_banks?: unknown };
  if (item.business_id !== businessId || !Array.isArray(item.allowed_banks) || !item.allowed_banks.every((b: unknown) => BANKS.includes(b as Bank))) throw new Error("Could not verify your provider funding banks.");
  return BANKS.filter((b) => (item.allowed_banks as unknown[]).includes(b));
}
const bankMsg = (e: unknown) => e && typeof e === "object" && "message" in e && typeof e.message === "string" ? e.message : "Unable to update funding banks. Please try again.";

function FundingBanks({ businessId }: { businessId: string }) {
  const [selected, setSelected] = useState<Bank[]>([]);
  const [saved, setSaved] = useState<Bank[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  const generation = useRef(0);
  const lock = useRef(false);
  useEffect(() => {
    const id = ++generation.current;
    setLoading(true); setSaved(null); setSelected([]); setError(""); setNotice("");
    void (async () => {
      try {
        const result = await supabase.rpc("brandsub_owner_funding_banks_get", { p_business_id: businessId });
        if (result.error) throw result.error;
        const banks = parseBanks(result.data, businessId);
        if (id === generation.current) { setSaved(banks); setSelected(banks); }
      } catch (cause) { if (id === generation.current) setError(bankMsg(cause)); }
      finally { if (id === generation.current) setLoading(false); }
    })();
    return () => { generation.current++; };
  }, [businessId, retry]);
  async function save() {
    if (lock.current || loading || saved === null) return;
    const id = generation.current; const requested = [...selected];
    lock.current = true; setSaving(true); setError(""); setNotice("");
    try {
      const result = await supabase.rpc("brandsub_owner_funding_banks_save", { p_business_id: businessId, p_allowed_banks: requested });
      if (result.error) throw result.error;
      const banks = parseBanks(result.data, businessId);
      if (result.data?.success !== true || banks.join() !== requested.join()) throw new Error("The server did not confirm your selected banks.");
      if (id === generation.current) { setSaved(banks); setSelected(banks); setNotice("Customer funding banks saved."); }
    } catch (cause) { if (id === generation.current) setError(bankMsg(cause)); }
    finally { lock.current = false; if (id === generation.current) setSaving(false); }
  }
  const off = saving || saved === null;
  return <FormCard icon="bank" tone="green" title="Customer funding banks" subtitle="Banks customers can choose when they request a new account number."
    aside={<button type="button" className="ka-icon-btn" aria-label="Refresh funding banks" disabled={loading || saving} onClick={() => setRetry((v) => v + 1)}><Icon name="refresh" /></button>}>
    {loading ? <p className="ka-loading" role="status">Loading funding settings…</p> : <div className="ka-banks" role="group" aria-label="Available banks">{BANKS.map((bank) => { const on = selected.includes(bank); return <label key={bank} className={`ka-bank${on ? " is-on" : ""}${off ? " is-off" : ""}`}>
      <input type="checkbox" checked={on} disabled={off} onChange={(e) => { const enabled = e.target.checked; setSelected((cur) => BANKS.filter((b) => b === bank ? enabled : cur.includes(b))); setNotice(""); }} />
      <Chip icon="bank" tone={on ? "green" : "slate"} /><span>{bankLabels[bank]}</span><Icon name="check" className="ka-bank-tick" />
    </label>; })}</div>}
    <p className="ka-sub">Existing customer accounts stay visible and keep receiving transfers. Selecting no banks pauses new account requests. Availability also depends on your Billstack account.</p>
    <Alerts error={error} message={notice} />
    <div className="ka-actionrow"><button type="button" className="ka-btn is-primary ka-push" disabled={loading || saving || saved === null || selected.join() === saved.join()} onClick={() => void save()}><Icon name="check" />{saving ? "Saving…" : "Save funding banks"}</button></div>
  </FormCard>;
}

export default function GatewaySetup({ businessId }: { businessId: string }) {
  const [gateway, setGateway] = useState<Gateway>("billstack");
  return <>
    <FormCard icon="card" title="Gateway configuration" subtitle="Choose a provider, then save its secret key.">
      <Field group label="Provider"><OptionCards label="Payment gateways" value={gateway} onChange={setGateway}
        options={(Object.keys(settings) as Gateway[]).map((g) => ({ id: g, title: settings[g].name, text: settings[g].text, icon: g === "billstack" ? "bank" : "card" }))} /></Field>
      <ConnectionForm key={`${businessId}:${gateway}`} businessId={businessId} gateway={gateway} />
    </FormCard>
    {gateway === "billstack" && <FundingBanks key={businessId} businessId={businessId} />}
  </>;
}
