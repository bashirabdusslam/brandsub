import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";

export const errText = (e: unknown) => e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : "Unable to load this information.";

/** Read-only RPC loader with a generation guard. */
export function useRpc<T>(name: string, args: Record<string, unknown> | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(!!args);
  const [tick, setTick] = useState(0);
  const gen = useRef(0);
  const key = JSON.stringify(args);
  useEffect(() => {
    if (!args) return;
    const id = ++gen.current;
    setLoading(true); setError("");
    void supabase.rpc(name, args).then(({ data: d, error: e }) => {
      if (id !== gen.current) return;
      if (e) setError(errText(e)); else setData(d as T);
      setLoading(false);
    }, (e: unknown) => { if (id === gen.current) { setError(errText(e)); setLoading(false); } });
    return () => { gen.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, key, tick, ...deps]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, error, loading, reload };
}

export type Overview = { business_id: string; business_name: string; business_slug: string; business_status: string; subscription_status: string; subscription_started_at: string; subscription_expires_at: string };
export type Customer = { id: string; display_name: string | null; username: string | null; phone_number: string | null; account_status: string; balance_kobo: string; tier_id: string | null };
export type CustomersResult = { customers: Customer[]; tiers: { id: string; name: string }[]; prices: unknown[] };
export type Order = { id: string; service: string; customer_account_id: string; username: string | null; display_name?: string | null; description: string; phone_number: string; amount_kobo: string | number; status: string; client_request_id: string; provider_request_reference: string | null; provider_code: string | null; review_reason?: string | null; created_at: string };
export type Ledger = { id: string; customer_account_id?: string; username: string; operation: string; amount_kobo: string; source: string; external_reference: string; created_at: string };
export type TxResult = { orders: Order[]; ledger: Ledger[]; audit: { id: string; actor_id: string; action: string; details: unknown; created_at: string }[] };
export type Plan = { id: string; provider_code: string; provider_plan_id: string; network_code: string; plan_name: string; plan_type: string | null; validity: string | null; provider_price: number | string | null; selling_price: number | string | null; is_enabled: boolean; provider_verified_at: string | null; manual_confirmed_at: string | null; catalog_source: string | null };
export type Connection = { provider_code: string; has_credentials: boolean; connection_status: string; last_tested_at: string | null };
export type Route = { service_code: string; provider_code: string | null };
export type Service = { service_code: string; is_enabled: boolean };

export const PENDING = ["created", "queued", "processing", "pending", "review"];

export function kobo(v: string | number | null | undefined): bigint {
  const s = String(v ?? "0");
  return /^-?\d+$/.test(s) ? BigInt(s) : 0n;
}
export function naira(k: bigint | number, opts: { sign?: boolean } = {}) {
  const v = typeof k === "bigint" ? k : BigInt(Math.round(k));
  const abs = v < 0n ? -v : v;
  const s = `₦${new Intl.NumberFormat("en-NG").format(abs / 100n)}.${String(abs % 100n).padStart(2, "0")}`;
  if (opts.sign) return (v < 0n ? "−" : "+") + s;
  return (v < 0n ? "−" : "") + s;
}
export function nairaNum(n: number | string | null | undefined) {
  const v = Number(n ?? 0);
  return "₦" + new Intl.NumberFormat("en-NG", { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(Number.isFinite(v) ? v : 0);
}
export function fmtDate(v: string | null | undefined, withTime = false) {
  if (!v) return "Not available";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return "Not available";
  return d.toLocaleString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric", ...(withTime ? { hour: "numeric", minute: "2-digit", hour12: true } : {}) });
}
export function ago(v: string) {
  const ms = Date.now() - new Date(v).getTime();
  const m = Math.round(ms / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.round(h / 24);
  return d < 30 ? `${d} day${d > 1 ? "s" : ""} ago` : fmtDate(v);
}
export function isToday(v: string) {
  const f = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Africa/Lagos" });
  return f(new Date(v)) === f(new Date());
}
export const supplierName = (c: string | null | undefined) => c === "mkkdata" ? "MKK Data" : c === "smeplug" ? "SMEPlug" : c ? c : "Not set";
export const networkName = (c: string) => ({ mtn: "MTN", airtel: "Airtel", glo: "Glo", "9mobile": "9mobile" } as Record<string, string>)[c.toLowerCase()] ?? c.toUpperCase();
export function customerLink(slug: string) {
  return `https://brandsub.vercel.app/customer?provider=${encodeURIComponent(slug)}`;
}
export function opLabel(op: string) {
  const m: Record<string, string> = { purchase: "Purchase", funding: "Wallet funding", credit: "Owner credit", refund: "Refund", debit: "Debit", reversal: "Reversal" };
  return m[op] ?? op.replace(/_/g, " ");
}
export function sourceLabel(s: string) {
  const m: Record<string, string> = { brandsub_data: "Data", brandsub_airtime: "Airtime", billstack: "BillStack", paystack: "Paystack", flutterwave: "Flutterwave", owner: "Added by you" };
  return m[s] ?? s.replace(/_/g, " ");
}
