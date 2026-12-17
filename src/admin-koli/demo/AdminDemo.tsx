// DEV-ONLY demo of the provider admin with fake data. Opened through /admin-preview.html under `npm run dev`.
// Not a Vite build input, so it never ships in the production bundle. All data below is made up.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../../typography.css";
import "../../index.css";
import { supabase } from "../../lib/supabase";
import ProviderAdmin from "../ProviderAdmin";

if (!import.meta.env.DEV) throw new Error("The admin demo is available in development only.");

const q = new URLSearchParams(location.search);
const BID = "11111111-1111-4111-8111-111111111111";
const UID = "33333333-3333-4333-8333-333333333333";
const page = q.get("page") ?? "dashboard";
const ago = (m: number) => new Date(Date.now() - m * 60000).toISOString();
const uuid = (n: number, p = "4444") => `${p}${p}-${p}-4${p.slice(1)}-8${p.slice(1)}-${String(n).padStart(12, "0")}`;

const names = [["Aisha Bello", "aishab", "08031234567", 1245050], ["Chinedu Okafor", "chinedu", "08123456789", 520000], ["Fatima Yusuf", "fatimay", "07051234567", 98000], ["Tunde Adeyemi", "tundea", "09091234567", 0], ["Grace Eze", "gracee", "08061112233", 345500], ["Musa Ibrahim", "musai", "08134445566", 1500000], ["Blessing Udo", "blessu", "07067778899", 22000], ["Emeka Nwosu", "emekan", "08159990011", 760000], ["Zainab Lawal", "zainabl", "09012223344", 41000], ["Samuel Ojo", "samojo", "08025556677", 0], ["Halima Sani", "halimas", "08168889900", 210000]] as const;
const customers = names.map(([n, u, p, b], i) => ({ id: uuid(i + 1), display_name: n, username: u, phone_number: p, account_status: i === 3 || i === 9 ? "blocked" : "active", balance_kobo: String(b), tier_id: i % 4 === 1 ? "t1" : null }));
const plansSpec = [["mtn", "MTN 500MB SME", "SME", "30 days", 140, 160], ["mtn", "MTN 1GB SME", "SME", "30 days", 265, 300], ["mtn", "MTN 2GB SME", "SME", "30 days", 530, 590], ["mtn", "MTN 5GB SME", "SME", "30 days", 1325, 1450], ["mtn", "MTN 10GB Corporate", "Corporate", "30 days", 2650, 2900], ["airtel", "Airtel 1GB Corporate", "Corporate", "30 days", 270, 310], ["airtel", "Airtel 2GB Corporate", "Corporate", "30 days", 540, 610], ["glo", "Glo 1GB Corporate", "Corporate", "30 days", 250, 290], ["glo", "Glo 3GB Corporate", "Corporate", "30 days", 750, 840], ["9mobile", "9mobile 1GB", "Gifting", "30 days", 300, 350]] as const;
const plans = plansSpec.map(([n, name, t, v, cost, sell], i) => ({ id: uuid(i + 1, "2222"), provider_code: "mkkdata", provider_plan_id: String(100 + i), network_code: n, plan_name: name, plan_type: t, validity: v, provider_price: cost, selling_price: sell, is_enabled: i !== 4 && i !== 9, provider_verified_at: ago(3000), manual_confirmed_at: null, catalog_source: "provider" }));
const ordSpec: [number, string, string, number, string, number, string | null][] = [
  [0, "data", "MTN 1GB SME", 30000, "successful", 8, null], [1, "airtime", "Airtel ₦500 airtime", 50000, "successful", 25, null],
  [4, "data", "MTN 2GB SME", 59000, "processing", 41, null], [5, "data", "MTN 5GB SME", 145000, "successful", 70, null],
  [2, "data", "Glo 1GB Corporate", 29000, "refunded", 130, "Supplier error: insufficient wallet balance on MKK Data account"],
  [7, "data", "MTN 1GB SME", 30000, "successful", 180, null], [6, "airtime", "MTN ₦200 airtime", 20000, "successful", 240, null],
  [8, "data", "Airtel 2GB Corporate", 61000, "failed", 300, "Could not resolve data plan code: AIRTEL_2GB_CG"], [0, "data", "MTN 500MB SME", 16000, "successful", 420, null],
  [10, "data", "MTN 2GB SME", 59000, "review", 600, "Supplier timeout after 30s — no final status returned"], [5, "airtime", "Glo ₦1,000 airtime", 100000, "successful", 1500, null],
  [1, "data", "MTN 10GB Corporate", 290000, "successful", 2900, null], [4, "data", "Glo 3GB Corporate", 84000, "successful", 4300, null],
  [7, "data", "MTN 5GB SME", 145000, "successful", 7200, null], [0, "data", "MTN 2GB SME", 59000, "successful", 10100, null],
  [2, "airtime", "9mobile ₦500 airtime", 50000, "refunded", 14000, "Invalid recipient number for network 9mobile"], [5, "data", "MTN 10GB Corporate", 290000, "successful", 20000, null],
  [8, "data", "MTN 1GB SME", 30000, "successful", 33000, null], [6, "data", "Airtel 1GB Corporate", 31000, "successful", 50000, null],
];
const orders = ordSpec.map(([ci, svc, d, amt, st, m, reason], i) => ({ id: uuid(i + 1, "5555"), service: svc, business_id: BID, customer_account_id: customers[ci].id, username: customers[ci].username, display_name: customers[ci].display_name, description: d, phone_number: customers[ci].phone_number, amount_kobo: amt, status: st, review_reason: reason, client_request_id: uuid(i + 1, "6666"), provider_request_reference: `MKK-${70210 + i}`, provider_code: "mkkdata", created_at: ago(m) }));
const ledger = [
  ...orders.filter((o) => o.status !== "failed").slice(0, 10).map((o, i) => ({ id: "lp" + i, customer_account_id: o.customer_account_id, username: o.username, operation: "purchase", amount_kobo: String(-o.amount_kobo), source: "brandsub_" + o.service, external_reference: o.provider_request_reference, created_at: o.created_at })),
  { id: "lf1", username: "musai", operation: "funding", amount_kobo: "500000", source: "billstack", external_reference: "BST-55120", created_at: ago(95) },
  { id: "lf2", username: "aishab", operation: "funding", amount_kobo: "1000000", source: "billstack", external_reference: "BST-55102", created_at: ago(400) },
  { id: "lr1", username: "fatimay", operation: "refund", amount_kobo: "29000", source: "brandsub_data", external_reference: "MKK-70214", created_at: ago(131) },
  { id: "lc1", username: "gracee", operation: "credit", amount_kobo: "200000", source: "owner", external_reference: "Cash received at shop", created_at: ago(2000) },
].sort((a, b) => b.created_at.localeCompare(a.created_at));

const responses: Record<string, (a: Record<string, unknown>) => unknown> = {
  get_brandsub_owner_overview: () => ({ business_id: BID, business_name: "Kano Data Hub", business_slug: "kanodatahub", business_status: "active", subscription_status: "active", subscription_started_at: ago(60 * 24 * 120), subscription_expires_at: ago(-60 * 24 * 245) }),
  get_brandsub_owner_branding: () => ({ business_id: BID, display_name: "Kano Data Hub", tagline: "Cheap data and airtime in seconds", primary_color: q.get("primary") ?? "#4248ED", secondary_color: "#16005E" }),
  brandsub_owner_customers: (a) => { const s = String(a.p_search ?? "").toLowerCase(); return { customers: customers.filter((c) => !s || `${c.display_name} ${c.username} ${c.phone_number}`.toLowerCase().includes(s)), tiers: [{ id: "t1", name: "Resellers" }], prices: [] }; },
  brandsub_owner_transactions: (a) => ({ orders: a.p_status === "pending" ? orders.filter((o) => ["created", "queued", "processing", "pending", "review"].includes(o.status)) : a.p_customer_id ? orders.filter((o) => o.customer_account_id === a.p_customer_id) : orders, ledger, audit: [{ id: "a1", actor_id: UID, action: "credit", details: { amount_kobo: 200000, reason: "Cash received at shop" }, created_at: ago(2000) }] }),
  brandsub_owner_billstack_status: () => ({ business_id: BID, configured: true, connected: true, verification_status: "verified", verified_at: ago(9000) }),
  brandsub_owner_paystack_status: () => ({ business_id: BID, connected: false, mode: "test", verified_at: null }),
  brandsub_owner_flutterwave_status: () => ({ business_id: BID, connected: false, mode: "test", verified_at: null }),
  brandsub_owner_billing_context: () => ({ business_id: BID, status: "active", application: { review_status: "approved", moderation_status: "clear", completed_at: ago(200000), legacy_approved: false, review_reason: null, moderation_reason: null }, expires_at: ago(-60 * 24 * 245), payment_type: "renewal", plans: [{ id: "p1", name: "Starter", code: "STARTER", registration_price_kobo: "1500000", renewal_price_kobo: "1000000", duration_months: 1 }, { id: "p2", name: "Business", code: "BUSINESS", registration_price_kobo: "4000000", renewal_price_kobo: "2500000", duration_months: 3 }, { id: "p3", name: "Annual", code: "ANNUAL", registration_price_kobo: "12000000", renewal_price_kobo: "9000000", duration_months: 12 }], payments: [{ id: "pay1", payment_type: "registration", payment_reference: "BSP-REG-1029", amount_kobo: "1500000", status: "verified", authorization_url: null }, { id: "pay2", payment_type: "renewal", payment_reference: "BSP-REN-2210", amount_kobo: "9000000", status: "verified", authorization_url: null }] }),
  get_brandsub_business_services: () => [{ service_code: "data", is_enabled: true }, { service_code: "airtime", is_enabled: true }, { service_code: "cable", is_enabled: false }, { service_code: "electricity", is_enabled: false }],
  get_brandsub_provider_routes: () => [{ service_code: "data", provider_code: "mkkdata" }, { service_code: "airtime", provider_code: "mkkdata" }, { service_code: "cable", provider_code: null }, { service_code: "electricity", provider_code: null }],
  get_brandsub_provider_connections: () => [{ provider_code: "mkkdata", has_credentials: true, connection_status: "connected", last_tested_at: ago(300), updated_at: ago(300) }, { provider_code: "smeplug", has_credentials: false, connection_status: "not_connected", last_tested_at: null, updated_at: null }],
  get_brandsub_owner_data_plans: () => plans,
  brandsub_owner_app_theme_get: () => ({ business_id: BID, theme_code: "brandsub" }),
  brandsub_owner_contacts_get: () => ({ business_id: BID, whatsapp_number: "+2348031234567", phone_number: "+2348031234567", support_email: "help@kanodatahub.com" }),
  brandsub_notification_sent: () => [{ id: "m1", title: "Data prices reduced", body: "MTN 1GB is now ₦300. Buy now in the app.", image_path: null, created_at: ago(1440), recipients: 9, push_accepted: 7, push_pending: 0, push_unavailable: 2 }],
  brandsub_notification_targets: () => customers.filter((c) => c.account_status === "active").map((c) => ({ id: c.id, display_name: c.display_name })),
  brandsub_owner_airtime_settings_get: () => ({ business_id: BID, is_enabled: true, min_amount_kobo: "5000", max_amount_kobo: "5000000", provider_code: "mkkdata", connection_ready: true, service_enabled: true, published: true }),
  brandsub_owner_data_purchase_settings_get: () => ({ business_id: BID, data_enabled: true, provider_code: "mkkdata", connection_ready: true, service_enabled: true, published: true, eligible_plans: 8 }),
  brandsub_owner_funding_banks_get: () => ({ business_id: BID, allowed_banks: ["9PSB", "PROVIDUS"] }),
};
function result(data: unknown) {
  const p = Promise.resolve({ data, error: null }) as Promise<{ data: unknown; error: null }> & { abortSignal: () => unknown };
  p.abortSignal = () => p;
  return p;
}
const sb = supabase as unknown as Record<string, unknown>;
sb.rpc = (name: string, args: Record<string, unknown> = {}) => result(responses[name] ? responses[name](args) : { success: true });
Object.defineProperty(sb, "auth", { configurable: true, value: { ...(supabase.auth as object), getUser: async () => ({ data: { user: { id: UID, email: "owner@kanodatahub.com" } }, error: null }), getSession: async () => ({ data: { session: { access_token: "demo", user: { id: UID } } }, error: null }), updateUser: async () => ({ data: {}, error: null }) } });
Object.defineProperty(sb, "functions", { configurable: true, value: { invoke: async () => ({ data: null, error: new Error("Demo mode") }) } });
Object.defineProperty(sb, "storage", { configurable: true, value: { from: () => ({ list: async () => ({ data: [], error: null }), createSignedUrl: async () => ({ data: null, error: null }), upload: async () => ({ data: null, error: new Error("Demo mode") }), getPublicUrl: () => ({ data: { publicUrl: "" } }) }) } });
sessionStorage.setItem(`brandsub-owner-navigation:${BID}`, JSON.stringify({ frames: [{ id: "f1", page, x: 0, y: 0 }], index: 0 }));
if (q.get("collapsed")) localStorage.setItem("brandsub-admin-collapsed", "1"); else localStorage.removeItem("brandsub-admin-collapsed");

createRoot(document.getElementById("root")!).render(<StrictMode><ProviderAdmin businessId={BID} email="owner@kanodatahub.com" onBack={() => {}} onLogout={() => {}} /></StrictMode>);
