import type { AdminCtx } from "../ctx";
import { Icon } from "../icons";
import { Empty, LinkCard, PageHeader, RefreshButton, StatCard, StatusPill } from "../ui";
import { PENDING, ago, isToday, kobo, naira, useRpc } from "../data";
import type { CustomersResult, TxResult } from "../data";

export default function Dashboard({ ctx }: { ctx: AdminCtx }) {
  const args = { p_business_id: ctx.businessId };
  const cust = useRpc<CustomersResult>("brandsub_owner_customers", { ...args, p_search: "", p_offset: 0 });
  const tx = useRpc<TxResult>("brandsub_owner_transactions", { ...args, p_status: "", p_customer_id: null, p_offset: 0 });
  const loading = cust.loading || tx.loading;
  const customers = cust.data?.customers ?? [];
  const orders = tx.data?.orders ?? [];
  const ledger = tx.data?.ledger ?? [];
  const walletTotal = customers.reduce((s, c) => s + kobo(c.balance_kobo), 0n);
  const active = customers.filter((c) => c.account_status === "active").length;
  const today = orders.filter((o) => isToday(o.created_at));
  const todayOk = today.filter((o) => o.status === "successful");
  const revenueToday = todayOk.reduce((s, o) => s + kobo(o.amount_kobo), 0n);
  const pending = orders.filter((o) => PENDING.includes(o.status)).length;
  const more = (n: number) => n >= 50 ? "50+" : String(n);
  const name = ctx.branding?.display_name || ctx.overview?.business_name || "there";
  const hour = Number(new Date().toLocaleString("en-GB", { timeZone: "Africa/Lagos", hour: "numeric", hour12: false }));
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const recent = [
    ...orders.slice(0, 6).map((o) => ({ id: "o" + o.id, when: o.created_at, title: `${o.description}`, detail: `${o.display_name || o.username || "Customer"} · ${o.phone_number}`, amount: naira(kobo(o.amount_kobo)), status: o.status, icon: o.service === "airtime" ? "phone" : "signal" })),
    ...ledger.filter((l) => l.operation !== "purchase").slice(0, 4).map((l) => ({ id: "l" + l.id, when: l.created_at, title: l.operation === "refund" ? "Refund to wallet" : "Wallet funded", detail: `@${l.username}`, amount: naira(kobo(l.amount_kobo), { sign: true }), status: "", icon: "wallet" })),
  ].sort((a, b) => b.when.localeCompare(a.when)).slice(0, 6);

  return <>
    <PageHeader title={<>{greet}, {name}</>} subtitle={ctx.email || "Here is how your business is doing today."}
      actions={<RefreshButton busy={loading} onClick={() => { cust.reload(); tx.reload(); ctx.reloadOverview(); }} />} />
    {(cust.error || tx.error) && <p className="ka-error" role="alert">{cust.error || tx.error}</p>}
    <div className="ka-grid g5">
      <StatCard label="Wallet balance" icon="wallet" tone="indigo" value={loading ? "…" : naira(walletTotal)} sub="Held by your customers" />
      <StatCard label="Customers" icon="users" tone="green" value={loading ? "…" : more(customers.length)} sub={`${active} active`} />
      <StatCard label="Sales today" icon="chart" tone="violet" value={loading ? "…" : naira(revenueToday)} sub={`${todayOk.length} successful`} />
      <StatCard label="Transactions" icon="receipt" tone="blue" value={loading ? "…" : more(orders.length)} sub="Latest sales" />
      <StatCard label="Pending" icon="clock" tone={pending ? "red" : "amber"} value={loading ? "…" : String(pending)} sub={pending ? "Needs checking" : "Nothing stuck"} />
    </div>

    <div className="ka-grid g2" style={{ alignItems: "start" }}>
      <div>
        <div className="ka-section-label">Quick actions</div>
        <LinkCard icon="wallet" tone="indigo" title="Wallet" detail="Add money to a customer's wallet" onClick={() => ctx.navigate("wallet")} />
        <LinkCard icon="users" tone="green" title="Customers" detail="View and manage your app users" onClick={() => ctx.navigate("customers")} />
        <LinkCard icon="plug" tone="violet" title="VTU & Pricing" detail="Suppliers, routes and selling prices" onClick={() => ctx.navigate("vtu")} />
        <LinkCard icon="palette" tone="amber" title="Branding" detail="Customize your app's look and services" onClick={() => ctx.navigate("branding")} />
        <LinkCard icon="store" tone="blue" title="Share your app" detail="Link, QR code and business code" onClick={() => ctx.navigate("business")} />
      </div>
      <div>
        <div className="ka-section-label"><span>Recent activity</span><button type="button" className="ka-link" onClick={() => ctx.navigate("analytics")}>View all <Icon name="arrowR" /></button></div>
        <section className="ka-card">
          {loading && <p className="ka-loading">Loading activity…</p>}
          {!loading && recent.length === 0 && <Empty icon="users" title="No activity yet" text="Sales and wallet top-ups will appear here as customers use your app." />}
          {recent.map((r) => <div className="ka-listrow" key={r.id}>
            <span className="ka-chip c-slate" style={{ width: 38, height: 38 }}><Icon name={r.icon} /></span>
            <div><strong>{r.title}</strong><small>{r.detail} · {ago(r.when)}</small></div>
            <div className="ka-amount"><b>{r.amount}</b>{r.status && <StatusPill status={r.status} />}</div>
          </div>)}
        </section>
      </div>
    </div>
    <p className="ka-sub" style={{ marginTop: 18 }}>Figures use your latest 50 customers and sales. Full-period totals are on the way.</p>
  </>;
}
