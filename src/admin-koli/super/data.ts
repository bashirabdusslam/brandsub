import { useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";
import { errText } from "../data";

// Shapes returned by the existing super-admin RPCs (see supabase/schema.sql):
// brandsub_admin_snapshot, brandsub_admin_providers, brandsub_admin_transactions, brandsub_admin_action.
export type SubPlan = { id: string; name: string; code: string; registration_price_kobo: number; renewal_price_kobo: number; duration_months: number; is_active: boolean };
export type Application = { review_status: string; moderation_status: string; completed_at: string | null; legacy_approved: boolean; contact_name: string | null; contact_email: string | null; contact_phone: string | null; business_address: string | null; description: string | null; review_reason: string | null; moderation_reason: string | null; reviewed_at?: string | null };
export type Provider = { id: string; business_name: string; business_slug: string; owner_email: string; status: string; created_at?: string; expires_at: string | null; application: Application };
export type Snapshot = { businesses: number; pending_review: number; suspended: number; blocked: number; live_revenue_kobo: string; plans: SubPlan[] };
export type AdminRow = { id: string; business_id: string | null; business_name: string | null; username?: string | null; display_name?: string | null; service?: string; status?: string; reference?: string | null; amount_kobo?: string; phone_number?: string; review_reason?: string | null; source?: string; mode?: string | null; init_state?: string | null; applied_at?: string | null; actor_id?: string; action?: string; reason?: string | null; details?: unknown; created_at: string };
export type Kind = "billing" | "orders" | "ledger" | "audit";

export const PENDING = ["created", "queued", "processing", "pending", "review"];
export const STUCK_MIN = 30;

export function txArgs(kind: Kind, o: { businessId?: string | null; status?: string; offset?: number; from?: string | null; to?: string | null } = {}) {
  return { p_kind: kind, p_business_id: o.businessId ?? null, p_status: o.status ?? "", p_offset: o.offset ?? 0, p_from: o.from ?? null, p_to: o.to ?? null };
}
export const provArgs = (search = "", filter = "", offset = 0) => ({ p_search: search, p_filter: filter, p_offset: offset });

/** FR-2: one plain status from businesses.status + review_status + moderation_status + subscription expiry. */
export type Plain = { label: string; tone: "green" | "red" | "amber" | "indigo" | "slate"; explain: string };
export function plainStatus(p: Provider): Plain {
  const a = p.application;
  const exp = p.expires_at ? new Date(p.expires_at).getTime() : null;
  const now = Date.now();
  if (a.moderation_status === "blocked") return { label: "Blocked", tone: "red", explain: "Fully disabled. Customers cannot sign in or buy." };
  if (a.moderation_status === "suspended") return { label: "Suspended", tone: "red", explain: "Customers cannot buy until you restore. Payments received meanwhile are held." };
  if (a.review_status === "rejected") return { label: "Rejected", tone: "slate", explain: "Application was rejected." };
  if (a.review_status === "pending_review") return a.completed_at || a.legacy_approved
    ? { label: "Pending review", tone: "amber", explain: "Application complete and waiting for your decision." }
    : { label: "Application incomplete", tone: "slate", explain: "The provider has not finished the application yet." };
  if (p.status === "active" && exp && exp - now < 7 * 864e5) return { label: "Expiring soon", tone: "amber", explain: "Subscription ends within 7 days." };
  if (p.status === "active") return { label: "Live", tone: "green", explain: "Approved, paid and selling." };
  if (exp && exp <= now) return { label: "Expired", tone: "red", explain: "Subscription has ended. Customers cannot buy until renewal." };
  return { label: "Needs payment", tone: "amber", explain: "Approved, waiting for a verified subscription payment." };
}
export function daysLeft(v: string | null) {
  if (!v) return null;
  return Math.ceil((new Date(v).getTime() - Date.now()) / 864e5);
}
export function minsAgo(v: string) { return (Date.now() - new Date(v).getTime()) / 60000; }

export const actionText: Record<string, { title: string; verb: string; explain: (name: string) => string; danger?: boolean }> = {
  approve: { title: "Approve application", verb: "Approve", explain: (n) => `${n} becomes approved. They go live as soon as a verified subscription payment is applied.` },
  reject: { title: "Reject application", verb: "Reject", explain: (n) => `${n}'s application is rejected. They cannot go live.`, danger: true },
  suspend: { title: "Suspend provider", verb: "Suspend", explain: (n) => `${n}'s customers can't buy until you restore. Payments received meanwhile are held.`, danger: true },
  block: { title: "Block provider", verb: "Block", explain: (n) => `${n} is fully disabled. This is stronger than Suspend and is meant for abuse or fraud.`, danger: true },
  unblock: { title: "Restore provider", verb: "Restore", explain: (n) => `${n} returns to normal. Held payments are applied and the business goes live again if its subscription is active.` },
  plan_save: { title: "Edit subscription plan", verb: "Save prices", explain: () => "New prices apply to new checkouts only. Existing checkout amounts stay the same." },
};
export function auditSentence(r: AdminRow) {
  const verb: Record<string, string> = { approve: "approved", reject: "rejected", suspend: "suspended", block: "blocked", unblock: "restored", plan_save: "edited a subscription plan" };
  const v = verb[r.action ?? ""] ?? (r.action ?? "changed").replace(/_/g, " ");
  return r.action === "plan_save" ? `Admin ${v}` : `Admin ${v} ${r.business_name ?? "a provider"}`;
}

/** Same intent pattern and storage key as the previous AdminDashboard: request id saved before sending, retried as-is. */
export type Intent = { id: string; action: string; businessId: string | null; payload: Record<string, unknown>; reason: string };
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function useAdminAction(email: string, onDone: () => void) {
  const key = `brandsub-admin-action:${email}`;
  const [pending, setPending] = useState<Intent | null>(() => {
    try {
      const v = JSON.parse(sessionStorage.getItem(key) || "null");
      return v && UUID.test(v.id) && typeof v.action === "string" && typeof v.reason === "string" && v.payload && typeof v.payload === "object" ? v : null;
    } catch { return null; }
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const lock = useRef(false);
  const done = useRef(onDone); done.current = onDone;
  useEffect(() => () => { lock.current = false; }, []);
  async function perform(intent: Intent): Promise<boolean> {
    if (lock.current) return false;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    let rejected = false;
    try {
      try { sessionStorage.setItem(key, JSON.stringify(intent)); setPending(intent); }
      catch { throw new Error("Session storage is unavailable. No admin change was sent."); }
      const { data, error: e } = await supabase.rpc("brandsub_admin_action", { p_request_id: intent.id, p_action: intent.action, p_business_id: intent.businessId, p_payload: intent.payload, p_reason: intent.reason });
      if (e) {
        if (["22023", "42501", "23505"].includes(e.code)) { rejected = true; sessionStorage.removeItem(key); setPending(null); }
        throw e;
      }
      if (data?.success !== true) throw new Error("The server did not confirm this change.");
      sessionStorage.removeItem(key); setPending(null);
      setNotice("Change saved and recorded in the audit log.");
      done.current();
      return true;
    } catch (e) {
      setError(errText(e) + (rejected ? " No change was applied. Refresh before trying again." : " Check the audit log before retrying an unconfirmed action."));
      return false;
    } finally { lock.current = false; setBusy(false); }
  }
  function run(action: string, businessId: string | null, reason: string, payload: Record<string, unknown> = {}) {
    if (pending) return Promise.resolve(false);
    return perform({ id: crypto.randomUUID(), action, businessId, payload, reason: reason.trim() });
  }
  return { pending, busy, error, notice, run, retry: () => pending ? perform(pending) : Promise.resolve(false), setError };
}
