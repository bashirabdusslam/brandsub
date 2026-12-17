// Owner management screens (pending-sale resolution, price groups, add money, activity log), KoliData-style.
// Same RPCs, payloads and idempotent saved-request flow as ProviderCustomerManagement (via useOwnerIntent,
// which shares its sessionStorage key); only the layout is new.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { supabase } from "../../lib/supabase";
import { Icon } from "../icons";
import { Alerts, Card, Chip, Empty, Field, FormCard, MoreMenu, Note, OptionCards, Pill, Sheet, StatusPill, initials } from "../ui";
import { errText, fmtDate, kobo, naira, nairaNum, networkName, supplierName } from "../data";
import { useOwnerIntent, nairaToKobo } from "../useOwnerIntent";
import type { Intent } from "../useOwnerIntent";

type Customer = { id: string; display_name: string | null; username: string | null; phone_number: string | null; account_status: string; balance_kobo: string; tier_id: string | null };
type Tier = { id: string; name: string };
type Price = { tier_id: string; plan_id: string; selling_price: string };
type Plan = { id: string; plan_name: string; network_code: string; selling_price: string | number | null };
type Order = { id: string; service: string; customer_account_id: string; username: string | null; display_name?: string | null; description: string; phone_number: string; amount_kobo: string | number; status: string; client_request_id: string; provider_request_reference: string; provider_code: string; review_reason?: string | null; created_at: string };
type Audit = { id: string; actor_id: string; action: string; details: unknown; created_at: string };
export type ManageView = "wallet" | "tiers" | "pending" | "customers";
const PAGE = 50;

const reviewLabels: Record<string, string> = { amount_kobo: "Amount", reason: "Reason", name: "Group name", selling_price: "Group price", status: "Customer access", outcome: "Purchase result", evidence: "Supplier evidence" };
const actionLabels: Record<string, string> = { credit: "Wallet credit", status: "Customer access changed", assign_tier: "Price group assigned", create_tier: "Price group created", tier_price: "Group price changed", resolve: "Pending sale resolved" };
const viewOf = (i: Intent): ManageView => i.action === "credit" ? "wallet" : ["create_tier", "tier_price"].includes(i.action) ? "tiers" : i.action === "resolve" ? "pending" : "customers";
const viewPage: Record<ManageView, string> = { wallet: "Wallet", tiers: "Customers → Price groups", pending: "Error Logs → Pending sales", customers: "Customers" };

/** Saved-request review box (same rules as the legacy confirm panel). */
function Review({ act, here, onOpen }: { act: ReturnType<typeof useOwnerIntent>; here: ManageView; onOpen?: (v: ManageView) => void }) {
  const i = act.intent;
  if (!i) return null;
  const v = viewOf(i);
  if (v !== here) return <Note tone="amber" icon="alert"><b>A saved change is waiting</b> in {viewPage[v]}. Finish or cancel it there before starting a new one.{onOpen && <><br /><button type="button" className="ka-link" onClick={() => onOpen(v)}>Open saved change <Icon name="arrowR" /></button></>}</Note>;
  const rows = Object.entries(i.payload).filter(([k]) => !["customer_id", "purchase_id", "service", "plan_id", "tier_id", "verified"].includes(k));
  return <div className="ka-review" role="region" aria-label="Review your change">
    <h3>Review your change</h3>
    <p>{i.label}</p>
    {rows.length > 0 && <dl className="ka-kv">{rows.map(([k, val]) => <div key={k}><dt>{reviewLabels[k] ?? k.replaceAll("_", " ")}</dt><dd>{k === "amount_kobo" ? naira(kobo(String(val))) : k === "selling_price" && val === null ? "Use regular price" : String(val ?? "Regular prices")}</dd></div>)}</dl>}
    <p className="ka-sub" style={{ marginTop: 12 }}>Check the details before confirming. If the result is uncertain, check this same saved request — do not create a second one.</p>
    <details><summary>Request reference</summary><p className="ka-ref">{i.id}</p></details>
    <div className="ka-actionrow" style={{ marginTop: 12 }}>
      <button type="button" className="ka-btn is-primary" disabled={act.busy} onClick={() => void act.confirm()}><Icon name="check" />{act.busy ? "Saving…" : i.sent ? "Check saved request" : "Confirm change"}</button>
      {!i.sent && <button type="button" className="ka-btn" disabled={act.busy} onClick={act.cancel}>Go back and edit</button>}
    </div>
  </div>;
}

function Pager({ offset, count, disabled, onChange }: { offset: number; count: number; disabled: boolean; onChange: (o: number) => void }) {
  if (offset === 0 && count < PAGE) return null;
  return <div className="ka-pager">
    <button type="button" className="ka-btn" disabled={disabled || offset === 0} onClick={() => onChange(Math.max(0, offset - PAGE))}><Icon name="chevL" />Previous</button>
    <span>Page {offset / PAGE + 1}</span>
    <button type="button" className="ka-btn" disabled={disabled || count < PAGE} onClick={() => onChange(offset + PAGE)}>Next<Icon name="chevR" /></button>
  </div>;
}

/** Loads one management list with the same generation guard and response checks as the legacy screen. */
function useList<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  const gen = useRef(0);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    const id = ++gen.current;
    setLoading(true); setError("");
    load().then((d) => { if (alive.current && id === gen.current) setData(d); }, (e) => { if (alive.current && id === gen.current) setError(errText(e)); })
      .finally(() => { if (alive.current && id === gen.current) setLoading(false); });
    return () => { gen.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, loading, error, reload: useCallback(() => setTick((t) => t + 1), []) };
}
async function loadTx(businessId: string, status: string, offset: number) {
  const r = await supabase.rpc("brandsub_owner_transactions", { p_business_id: businessId, p_status: status, p_customer_id: null, p_offset: offset });
  if (r.error) throw r.error;
  const d = r.data;
  if (!Array.isArray(d?.orders) || !Array.isArray(d?.ledger) || !Array.isArray(d?.audit)) throw new Error("History could not be loaded.");
  return d as { orders: Order[]; audit: Audit[] };
}
async function loadCustomers(businessId: string, query: string, offset: number) {
  const r = await supabase.rpc("brandsub_owner_customers", { p_business_id: businessId, p_search: query, p_offset: offset });
  if (r.error) throw r.error;
  const d = r.data;
  if (!Array.isArray(d?.customers) || !Array.isArray(d?.tiers) || !Array.isArray(d?.prices)) throw new Error("Customer details could not be loaded.");
  return d as { customers: Customer[]; tiers: Tier[]; prices: Price[] };
}

type Common = { businessId: string; onBusy: (b: boolean) => void; onOpenView?: (v: ManageView) => void };
const RESOLVABLE = ["queued", "pending", "review"];

/* ---------------- Pending sales ---------------- */
export function PendingSales({ businessId, onBusy, onOpenView, header }: Common & { header?: (reload: () => void, loading: boolean) => ReactNode }) {
  const [offset, setOffset] = useState(0);
  const list = useList(() => loadTx(businessId, "pending", offset), [businessId, offset]);
  const [order, setOrder] = useState<Order | null>(null);
  const [outcome, setOutcome] = useState<"successful" | "refunded">("successful");
  const [evidence, setEvidence] = useState("");
  const [verified, setVerified] = useState(false);
  const act = useOwnerIntent(businessId, onBusy, () => { setOrder(null); setEvidence(""); setVerified(false); list.reload(); });
  const orders = list.data?.orders ?? [];
  const disabled = act.busy || list.loading || !!act.intent;
  function open(o: Order) { setOrder(o); setOutcome(o.status === "queued" ? "refunded" : "successful"); setEvidence(""); setVerified(false); }
  function review() {
    if (!order) return;
    act.prepare("resolve", { customer_id: order.customer_account_id, service: order.service, purchase_id: order.id, outcome, evidence, verified: true }, outcome === "refunded" ? "Refund original debit once" : "Mark supplier-confirmed delivery");
  }
  const mine = act.intent && viewOf(act.intent) === "pending";
  return <>
    {header?.(list.reload, list.loading)}
    <Alerts error={act.error || list.error} message={act.message} />
    {!order && <Review act={act} here="pending" onOpen={onOpenView} />}
    <Note icon="info">Check each sale with your supplier before you complete or refund it. A timeout alone does not prove the sale failed.</Note>
    {list.loading && <p className="ka-loading" role="status">Loading pending sales…</p>}
    {!list.loading && !list.error && orders.length === 0 && <Card><Empty icon="check" tone="green" title="No pending sales" text="Sales waiting for a supplier result will appear here." /></Card>}
    {orders.map((o) => { const can = RESOLVABLE.includes(o.status); return <article className="ka-mitem" key={o.service + o.id}>
      <div className="ka-mitem-top">
        <Chip icon={o.service === "airtime" ? "phone" : "signal"} tone={o.status === "review" ? "amber" : "blue"} />
        <div><strong>{o.description}</strong><small>{o.display_name || `@${o.username}`} · {o.phone_number}</small></div>
        <StatusPill status={o.status} />
      </div>
      <div className="ka-mitem-meta"><span>Amount <b>{naira(kobo(o.amount_kobo))}</b></span><span>Supplier <b>{supplierName(o.provider_code)}</b></span><span>{fmtDate(o.created_at, true)}</span></div>
      {o.review_reason && <p className="ka-fail" style={{ margin: "8px 0 0" }}>{o.review_reason}</p>}
      <div className="ka-mitem-foot">
        {can ? <button type="button" className="ka-btn is-primary" disabled={disabled} onClick={() => open(o)}><Icon name="shield" />Check this sale</button> : <span className="ka-sub" style={{ margin: 0 }}>Processing sales can’t be resolved by hand. Check again soon.</span>}
        <details style={{ flexBasis: "100%" }}><summary>Supplier reference</summary><p className="ka-ref" style={{ margin: 0 }}>{supplierName(o.provider_code)} · {o.provider_request_reference || "—"}<br />Order: {o.client_request_id}</p></details>
      </div>
    </article>; })}
    <Pager offset={offset} count={orders.length} disabled={disabled} onChange={setOffset} />
    <Sheet open={!!order} onClose={() => { if (act.busy) return; if (mine && !act.intent?.sent) act.cancel(); setOrder(null); }}>
      {order && <>
        <div className="ka-sheet-head"><Chip icon="shield" tone="amber" /><div><h2>Resolve pending sale</h2><p className="ka-sub" style={{ margin: 0 }}>{order.description} · {naira(kobo(order.amount_kobo))}</p></div></div>
        {mine ? <Review act={act} here="pending" /> : <>
          <div className="ka-gw-status ka-statusline"><div><small>Supplier reference</small><strong className="ka-mono" style={{ fontSize: 13 }}>{order.provider_request_reference || "—"}</strong></div><StatusPill status={order.status} /></div>
          <p className="ka-sub" style={{ margin: "0 0 16px" }}>Look up this exact reference in your supplier portal first. A queued sale can be refunded only if the server confirms it was never sent.</p>
          <Field group label="Confirmed supplier outcome">
            <OptionCards label="Confirmed supplier outcome" value={outcome} onChange={setOutcome} disabled={disabled}
              options={[{ id: "successful", title: "Delivered", text: "Supplier confirms the customer got it", icon: "check", disabled: order.status === "queued" }, { id: "refunded", title: "Failed — refund", text: "Refund the original debit once", icon: "refresh" }] as const} />
          </Field>
          <Field label="Supplier evidence or support reference" counter={`${evidence.length}/1000`} hint="At least 10 characters."><textarea className="ka-input" minLength={10} maxLength={1000} value={evidence} disabled={disabled} onChange={(e) => setEvidence(e.target.value)} /></Field>
          <label className="ka-check"><input type="checkbox" checked={verified} disabled={disabled} onChange={(e) => setVerified(e.target.checked)} /><span>I confirmed this exact order’s final outcome with the supplier.</span></label>
          <Alerts error={act.error} />
          <div className="ka-sheet-actions">
            <button type="button" className="ka-btn" onClick={() => setOrder(null)}>Cancel</button>
            <button type="button" className="ka-btn is-primary" disabled={disabled || !verified || evidence.trim().length < 10} onClick={review}>Review resolution</button>
          </div>
        </>}
      </>}
    </Sheet>
  </>;
}

/* ---------------- Price groups ---------------- */
export function PriceGroups({ businessId, onBusy, onOpenView }: Common) {
  const list = useList(async () => {
    const c = await loadCustomers(businessId, "", 0);
    const p = await supabase.rpc("get_brandsub_owner_data_plans", { p_business_id: businessId });
    if (p.error) throw p.error;
    if (!Array.isArray(p.data)) throw new Error("Plans could not be loaded.");
    return { ...c, plans: p.data as Plan[] };
  }, [businessId]);
  const [name, setName] = useState("");
  const [tier, setTier] = useState("");
  const [planId, setPlanId] = useState("");
  const [price, setPrice] = useState("");
  const act = useOwnerIntent(businessId, onBusy, () => { setName(""); setPrice(""); list.reload(); });
  const tiers = list.data?.tiers ?? [];
  const prices = list.data?.prices ?? [];
  const plans = list.data?.plans ?? [];
  const customers = list.data?.customers ?? [];
  const disabled = act.busy || list.loading || !!act.intent;
  const plan = (id: string) => plans.find((p) => p.id === id);
  const priceForm = useRef<HTMLDivElement>(null);
  const groups = useMemo(() => tiers.map((t) => ({ t, rows: prices.filter((p) => p.tier_id === t.id), members: customers.filter((c) => c.tier_id === t.id).length })), [tiers, prices, customers]);
  function edit(p: Price) { setTier(p.tier_id); setPlanId(p.plan_id); setPrice(String(p.selling_price)); priceForm.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }
  return <>
    <Alerts error={act.error || list.error} message={act.message} />
    <Review act={act} here="tiers" onOpen={onOpenView} />
    <Note icon="info">Customers in a group pay the group price for a plan. Plans without a group price use your regular price. Assign customers to a group from the customer list.</Note>
    <div className="ka-section-label" style={{ marginTop: 4 }}><span>Your price groups</span><button type="button" className="ka-link" disabled={list.loading} onClick={list.reload}><Icon name="refresh" />Refresh</button></div>
    {list.loading && <p className="ka-loading">Loading price groups…</p>}
    {!list.loading && tiers.length === 0 && <Card><Empty icon="crown" tone="indigo" title="No price groups yet" text="Create a group above, then set its plan prices." /></Card>}
    {groups.map(({ t, rows, members }) => <Card key={t.id} className="ka-fcard">
      <div className="ka-fcard-head" style={{ marginBottom: rows.length ? 8 : 0 }}><Chip icon="crown" tone="violet" /><div><h2>{t.name}</h2><p>{rows.length} custom price{rows.length === 1 ? "" : "s"}{members ? ` · ${members} customer${members === 1 ? "" : "s"} on this page` : ""}</p></div>
        <button type="button" className="ka-btn is-sm" disabled={disabled} onClick={() => { setTier(t.id); setPlanId(""); setPrice(""); priceForm.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }}><Icon name="plus" />Add price</button></div>
      {rows.map((p) => { const pl = plan(p.plan_id); return <div className="ka-listrow" key={p.tier_id + p.plan_id}>
        <div><strong>{pl ? `${networkName(String(pl.network_code))} ${pl.plan_name}` : p.plan_id}</strong><small>Regular {pl ? nairaNum(pl.selling_price) : "—"}</small></div>
        <div className="ka-amount"><b>{nairaNum(p.selling_price)}</b><small>Group price</small></div>
        <MoreMenu label={`Options for ${pl?.plan_name ?? "plan"}`} items={[
          { text: "Change price", icon: "edit", disabled, onClick: () => edit(p) },
          { text: "Use regular price", icon: "refresh", danger: true, disabled, onClick: () => act.prepare("tier_price", { tier_id: p.tier_id, plan_id: p.plan_id, selling_price: null }, "Restore regular price") },
        ]} />
      </div>; })}
    </Card>)}
    <div className="ka-section-label"><span>Add or change</span></div>
    <div className="ka-grid g2" style={{ alignItems: "start" }}>
      <FormCard icon="plus" tone="green" title="Create a price group" subtitle="For example: Resellers, Agents or VIP.">
        <Field label="Group name" counter={`${name.length}/60`}><input className="ka-input" maxLength={60} value={name} placeholder="Resellers" disabled={disabled} onChange={(e) => setName(e.target.value)} /></Field>
        <div className="ka-actionrow"><button type="button" className="ka-btn is-primary ka-push" disabled={disabled || !name.trim()} onClick={() => act.prepare("create_tier", { name: name.trim() }, "Create price group: " + name)}>Review new group</button></div>
      </FormCard>
      <div ref={priceForm}><FormCard icon="wallet" title="Set a group price" subtitle="Leave the price empty to go back to the regular price.">
        <Field label="Price group"><select className="ka-input" value={tier} disabled={disabled} onChange={(e) => setTier(e.target.value)}><option value="">Select group</option>{tiers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
        <Field label="Data plan"><select className="ka-input" value={planId} disabled={disabled} onChange={(e) => setPlanId(e.target.value)}><option value="">Select plan</option>{plans.map((p) => <option key={p.id} value={p.id}>{networkName(String(p.network_code))} {p.plan_name} · regular {nairaNum(p.selling_price)}</option>)}</select></Field>
        <Field label="Group selling price (₦)"><input className="ka-input" inputMode="decimal" value={price} placeholder="Regular price" disabled={disabled} onChange={(e) => setPrice(e.target.value)} /></Field>
        <div className="ka-actionrow"><button type="button" className="ka-btn is-primary ka-push" disabled={disabled || !tier || !planId} onClick={() => act.prepare("tier_price", { tier_id: tier, plan_id: planId, selling_price: price.trim() || null }, price.trim() ? "Set tier price to NGN " + price : "Restore regular price")}>Review price</button></div>
      </FormCard></div>
    </div>
  </>;
}

/* ---------------- Add money to a customer ---------------- */
export function FundCustomer({ businessId, onBusy, onOpenView }: Common) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const list = useList(() => loadCustomers(businessId, query, offset), [businessId, query, offset]);
  const [selected, setSelected] = useState<Customer | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const act = useOwnerIntent(businessId, onBusy, () => { setSelected(null); setAmount(""); setReason(""); list.reload(); });
  const customers = list.data?.customers ?? [];
  const disabled = act.busy || list.loading || !!act.intent;
  const label = (c: Customer) => c.display_name || c.username || c.phone_number || "Customer";
  const mine = act.intent && viewOf(act.intent) === "wallet";
  function review() {
    if (!selected) return;
    try { act.prepare("credit", { customer_id: selected.id, amount_kobo: nairaToKobo(amount), reason }, `Credit ${selected.username ?? selected.display_name} ${amount} NGN`); } catch (e) { act.setError(errText(e)); }
  }
  return <>
    <Alerts error={act.error || list.error} message={act.message} />
    {!selected && <Review act={act} here="wallet" onOpen={onOpenView} />}
    <form className="ka-toolbar ka-nowrap" onSubmit={(e) => { e.preventDefault(); setOffset(0); setQuery(search); }}>
      <label className="ka-search"><Icon name="search" /><input className="ka-input" aria-label="Search customers" maxLength={100} placeholder="Name, username or phone" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
      <button type="submit" className="ka-btn" disabled={disabled}>Search</button>
    </form>
    {list.loading && <p className="ka-loading">Loading customers…</p>}
    {!list.loading && !list.error && customers.length === 0 && <Empty icon="users" title="No matching customers" text="Try another name, username or phone number." />}
    {customers.map((c) => <div className="ka-listrow" key={c.id}>
      <span className="ka-avatar" style={{ width: 38, height: 38, fontSize: 13, cursor: "default" }}>{initials(label(c))}</span>
      <div><strong>{label(c)}</strong><small>@{c.username} · {naira(kobo(c.balance_kobo))}</small></div>
      <button type="button" className="ka-btn is-sm" disabled={disabled} onClick={() => { setSelected(c); setAmount(""); setReason(""); }}><Icon name="plus" />Add money</button>
    </div>)}
    <Pager offset={offset} count={customers.length} disabled={disabled} onChange={setOffset} />
    <Sheet open={!!selected} onClose={() => { if (act.busy) return; if (mine && !act.intent?.sent) act.cancel(); setSelected(null); }}>
      {selected && <>
        <div className="ka-sheet-head"><span className="ka-avatar" style={{ cursor: "default" }}>{initials(label(selected))}</span><div><h2>Add money to {selected.username || selected.display_name}</h2><p className="ka-sub" style={{ margin: 0 }}>Current balance {naira(kobo(selected.balance_kobo))}</p></div></div>
        {mine ? <Review act={act} here="wallet" /> : <>
          <Note tone="amber" icon="info">Only record money you have received or approved. This credits the customer’s wallet; it does not top up your supplier balance.</Note>
          <Field label="Amount (₦)"><input className="ka-input" inputMode="decimal" value={amount} placeholder="0.00" disabled={disabled} onChange={(e) => setAmount(e.target.value)} /></Field>
          <Field label="Reason" hint="At least 5 characters, e.g. “Cash received at shop”." counter={`${reason.length}/500`}><input className="ka-input" value={reason} minLength={5} maxLength={500} disabled={disabled} onChange={(e) => setReason(e.target.value)} /></Field>
          <Alerts error={act.error} />
          <div className="ka-sheet-actions"><button type="button" className="ka-btn" onClick={() => setSelected(null)}>Cancel</button><button type="button" className="ka-btn is-primary" disabled={disabled || reason.trim().length < 5} onClick={review}>Review change</button></div>
        </>}
      </>}
    </Sheet>
  </>;
}

/* ---------------- Activity log ---------------- */
export function ActivityLog({ businessId }: { businessId: string }) {
  const [offset, setOffset] = useState(0);
  const list = useList(() => loadTx(businessId, "", offset), [businessId, offset]);
  const audit = list.data?.audit ?? [];
  return <Card className="ka-fcard ka-history">
    <div className="ka-fcard-head"><Chip icon="receipt" tone="slate" /><div><h2>Recent changes</h2><p>Actions taken in your provider account.</p></div><button type="button" className="ka-icon-btn" aria-label="Refresh activity" disabled={list.loading} onClick={list.reload}><Icon name="refresh" /></button></div>
    <Alerts error={list.error} />
    {list.loading && <p className="ka-loading">Loading…</p>}
    {!list.loading && !list.error && audit.length === 0 && <Empty icon="receipt" title="Nothing here yet" text="New activity will appear here." />}
    {audit.map((a) => <div className="ka-listrow" key={a.id}>
      <Chip icon={a.action === "credit" ? "wallet" : a.action === "resolve" ? "shield" : a.action.includes("tier") ? "crown" : "user"} tone={a.action === "credit" ? "green" : a.action === "resolve" ? "amber" : "indigo"} />
      <div><strong>{actionLabels[a.action] ?? a.action.replaceAll("_", " ")}</strong><small>{fmtDate(a.created_at, true)}</small>
        <details><summary>Details</summary><p className="ka-ref" style={{ margin: "4px 0 0" }}>Actor: {a.actor_id}</p><pre className="ka-pre">{JSON.stringify(a.details, null, 2)}</pre></details></div>
      <Pill>{a.action.replaceAll("_", " ")}</Pill>
    </div>)}
    <Pager offset={offset} count={audit.length} disabled={list.loading} onChange={setOffset} />
  </Card>;
}
