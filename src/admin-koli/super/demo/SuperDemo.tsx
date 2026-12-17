// DEV-ONLY demo of the super admin with fake data. Opened through /super-admin-preview.html under `npm run dev`.
// Not a Vite build input, so it never ships in the production bundle. All data below is made up.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../../../typography.css";
import "../../../index.css";
import { supabase } from "../../../lib/supabase";
import SuperAdmin from "../SuperAdmin";

if (!import.meta.env.DEV) throw new Error("The super admin demo is available in development only.");

const q = new URLSearchParams(location.search);
const ago = (m: number) => new Date(Date.now() - m * 60000).toISOString();
const id = (n: number, p: string) => `${p}${p}-${p}-4${p.slice(1)}-8${p.slice(1)}-${String(n).padStart(12, "0")}`;
const app = (o: Partial<Record<string, unknown>>) => ({ review_status: "approved", moderation_status: "normal", completed_at: ago(90000), legacy_approved: false, contact_name: "Owner", contact_email: null, contact_phone: "+2348030000000", business_address: "Kano, Nigeria", description: "Data and airtime reseller", review_reason: "Documents checked", moderation_reason: null, ...o });
const P = [
  ["Kano Data Hub", "kanodatahub", "owner@kanodatahub.com", "active", 245, app({ contact_name: "Musa Garba", contact_phone: "+2348031234567", business_address: "Kantin Kwari, Kano", description: "Cheap data and airtime for Kano traders." })],
  ["Sadiq Data Sub", "sadiqdatasub", "sadiq@gmail.com", "active", 4, app({ contact_name: "Sadiq Umar" })],
  ["Arewa VTU", "arewavtu", "hello@arewavtu.ng", "pending", null, app({ review_status: "pending_review", reviewed_at: null, review_reason: null, contact_name: "Aminu Bello", description: "New VTU business in Kaduna serving students." })],
  ["Lagos Quick Data", "lagosquickdata", "admin@lqd.ng", "pending", null, app({ review_status: "pending_review", completed_at: null, review_reason: null, contact_name: null })],
  ["Alrahuz Data", "alrahuzdata", "alrahuz@gmail.com", "pending", null, app({ contact_name: "Rahuz Ali" })],
  ["Bauchi Connect", "bauchiconnect", "info@bauchiconnect.com", "suspended", 60, app({ moderation_status: "suspended", moderation_reason: "Repeated customer complaints about failed sales" })],
  ["Fast Plug NG", "fastplugng", "fastplug@yahoo.com", "disabled", 12, app({ moderation_status: "blocked", moderation_reason: "Card fraud reported by gateway" })],
  ["Zaria Sub Centre", "zariasub", "zaria.sub@gmail.com", "active", 130, app({})],
  ["Jos DataLink", "josdatalink", "jos@datalink.ng", "pending", -3, app({})],
] as const;
const providers = P.map(([n, s, e, st, days, a], i) => ({ id: id(i + 1, "1111"), business_name: n, business_slug: s, owner_email: e, status: st, created_at: ago(60 * 24 * (200 - i * 20)), expires_at: days === null ? null : ago(-60 * 24 * (days as number)), application: { ...a, contact_email: e } }));
const cust = [["Aisha Bello", "aishab", "08031234567"], ["Chinedu Okafor", "chinedu", "08123456789"], ["Fatima Yusuf", "fatimay", "07051234567"], ["Grace Eze", "gracee", "08061112233"], ["Musa Ibrahim", "musai", "08134445566"], ["Emeka Nwosu", "emekan", "08159990011"], ["Zainab Lawal", "zainabl", "09012223344"], ["Halima Sani", "halimas", "08168889900"]];
const os: [number, number, string, number, string, number, string | null][] = [
  [0, 0, "data", 30000, "successful", 6, null], [1, 4, "data", 59000, "processing", 48, null], [7, 2, "airtime", 50000, "successful", 20, null],
  [0, 3, "data", 145000, "review", 95, "Supplier timeout after 30s — no final status returned"], [1, 1, "data", 29000, "failed", 130, "Supplier error: insufficient wallet balance on MKK Data account"],
  [0, 5, "data", 30000, "successful", 160, null], [8, 6, "data", 61000, "refunded", 300, "Could not resolve data plan code: AIRTEL_2GB_CG"], [7, 7, "airtime", 20000, "successful", 420, null],
  [0, 2, "data", 290000, "successful", 900, null], [1, 0, "data", 59000, "successful", 1600, null], [0, 6, "data", 84000, "successful", 3000, null], [7, 1, "data", 30000, "successful", 5000, null],
];
const orders = os.map(([pi, ci, svc, amt, st, m, r], i) => ({ id: id(i + 1, "5555"), business_id: providers[pi].id, business_name: providers[pi].business_name, username: cust[ci][1], display_name: cust[ci][0], service: svc, status: st, reference: `MKK-${70210 + i}`, amount_kobo: String(amt), phone_number: cust[ci][2], review_reason: r, created_at: ago(m) })).sort((a, b) => b.created_at.localeCompare(a.created_at));
const ledger = [
  ...orders.filter((o) => o.status !== "failed").slice(0, 7).map((o, i) => ({ id: "l" + i, business_id: o.business_id, business_name: o.business_name, username: o.username, display_name: o.display_name, service: "purchase", status: "posted", reference: o.reference, amount_kobo: String(-Number(o.amount_kobo)), source: "brandsub_" + o.service, created_at: o.created_at })),
  { id: "lf1", business_id: providers[0].id, business_name: providers[0].business_name, username: "musai", display_name: "Musa Ibrahim", service: "funding", status: "posted", reference: "BST-55120", amount_kobo: "500000", source: "billstack", created_at: ago(80) },
  { id: "lc1", business_id: providers[1].id, business_name: providers[1].business_name, username: "gracee", display_name: "Grace Eze", service: "credit", status: "posted", reference: "Cash received at shop", amount_kobo: "200000", source: "owner", created_at: ago(700) },
  { id: "lr1", business_id: providers[8].id, business_name: providers[8].business_name, username: "zainabl", display_name: "Zainab Lawal", service: "refund", status: "posted", reference: "MKK-70216", amount_kobo: "61000", source: "brandsub_data", created_at: ago(301) },
].sort((a, b) => b.created_at.localeCompare(a.created_at));
const billing = [
  { pi: 4, t: "registration", st: "pending", amt: 1500000, m: 75, mode: "live" }, { pi: 8, t: "renewal", st: "failed", amt: 1000000, m: 200, mode: "live" },
  { pi: 0, t: "renewal", st: "verified", amt: 9000000, m: 4000, mode: "live" }, { pi: 7, t: "registration", st: "verified", amt: 1500000, m: 9000, mode: "live" },
  { pi: 1, t: "renewal", st: "verified", amt: 1000000, m: 40000, mode: "live" }, { pi: 2, t: "registration", st: "pending", amt: 1500000, m: 20, mode: "test" },
].map((b, i) => ({ id: "b" + i, business_id: providers[b.pi].id, business_name: providers[b.pi].business_name, service: b.t, status: b.st, reference: `BSP-${b.t === "renewal" ? "REN" : "REG"}-${2200 + i}`, amount_kobo: String(b.amt), created_at: ago(b.m), mode: b.mode, init_state: "ready", applied_at: b.st === "verified" ? ago(b.m - 1) : null })).sort((a, b) => b.created_at.localeCompare(a.created_at));
const audit = [
  { id: "a1", business_id: providers[5].id, business_name: providers[5].business_name, actor_id: "x", action: "suspend", reason: "Repeated customer complaints about failed sales", details: { request: { reason: "Repeated customer complaints" }, result: { success: true, status: "suspended" } }, created_at: ago(1500) },
  { id: "a2", business_id: providers[6].id, business_name: providers[6].business_name, actor_id: "x", action: "block", reason: "Card fraud reported by gateway", details: { result: { success: true, status: "disabled" } }, created_at: ago(5000) },
  { id: "a3", business_id: providers[0].id, business_name: providers[0].business_name, actor_id: "x", action: "approve", reason: "Documents checked", details: { result: { success: true, status: "active" } }, created_at: ago(90000) },
  { id: "a4", business_id: null, business_name: null, actor_id: "x", action: "plan_save", reason: "New year pricing", details: { request: { payload: { plan_id: "p2" } } }, created_at: ago(20000) },
];
const plans = [
  { id: "p1", name: "Starter", code: "STARTER", registration_price_kobo: 1500000, renewal_price_kobo: 1000000, duration_months: 1, is_active: true },
  { id: "p2", name: "Business", code: "BUSINESS", registration_price_kobo: 4000000, renewal_price_kobo: 2500000, duration_months: 3, is_active: true },
  { id: "p3", name: "Annual", code: "ANNUAL", registration_price_kobo: 12000000, renewal_price_kobo: 9000000, duration_months: 12, is_active: true },
  { id: "p4", name: "Legacy Monthly", code: "LEGACY", registration_price_kobo: 1000000, renewal_price_kobo: 800000, duration_months: 1, is_active: false },
];
const PEND = ["created", "queued", "processing", "pending", "review"];
function tx(a: Record<string, unknown>) {
  const k = a.p_kind, b = a.p_business_id, s = String(a.p_status ?? "");
  let rows: { business_id: string | null; status?: string; created_at: string }[] = k === "orders" ? orders : k === "billing" ? billing : k === "ledger" ? ledger : audit;
  rows = rows.filter((r) => (!b || r.business_id === b) && (!s || (s === "pending" && k === "orders" ? PEND.includes(r.status ?? "") : r.status === s)));
  if (a.p_from) rows = rows.filter((r) => r.created_at >= String(a.p_from));
  if (a.p_to) rows = rows.filter((r) => r.created_at < String(a.p_to));
  return rows;
}
const responses: Record<string, (a: Record<string, unknown>) => unknown> = {
  brandsub_admin_snapshot: () => ({ businesses: providers.length, pending_review: 2, suspended: 1, blocked: 1, live_revenue_kobo: "13000000", plans }),
  brandsub_admin_providers: (a) => { const s = String(a.p_search ?? "").toLowerCase(), f = String(a.p_filter ?? ""); return providers.filter((p) => (!s || `${p.business_name} ${p.business_slug} ${p.owner_email}`.toLowerCase().includes(s)) && (!f || p.application.review_status === f || p.application.moderation_status === f)); },
  brandsub_admin_transactions: tx,
};
const result = (data: unknown) => { const p = Promise.resolve({ data, error: null }) as Promise<{ data: unknown; error: null }> & { abortSignal: () => unknown }; p.abortSignal = () => p; return p; };
const sb = supabase as unknown as Record<string, unknown>;
sb.rpc = (name: string, args: Record<string, unknown> = {}) => result(responses[name] ? responses[name](args) : { success: true });
Object.defineProperty(sb, "auth", { configurable: true, value: { ...(supabase.auth as object), getUser: async () => ({ data: { user: { id: "u1", email: "admin@brandsub.ng" } }, error: null }), updateUser: async () => ({ data: {}, error: null }) } });
if (q.get("collapsed")) localStorage.setItem("brandsub-superadmin-collapsed", "1"); else localStorage.removeItem("brandsub-superadmin-collapsed");
sessionStorage.removeItem("brandsub-admin-action:admin@brandsub.ng");

createRoot(document.getElementById("root")!).render(<StrictMode><SuperAdmin email="admin@brandsub.ng" onLogout={() => {}} /></StrictMode>);
