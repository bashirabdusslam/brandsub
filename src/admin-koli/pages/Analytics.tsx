import { useState } from "react";
import type { AdminCtx } from "../ctx";
import { Icon } from "../icons";
import { Card, Empty, PageHeader, Segmented, StatCard, StatusPill, Tabs } from "../ui";
import { PENDING, fmtDate, kobo, naira, opLabel, useRpc } from "../data";
import type { CustomersResult, Order, TxResult } from "../data";

type Range = "7d" | "30d" | "90d" | "1y";
type Tab = "overview" | "transactions" | "customers" | "ledger";
const days: Record<Range, number> = { "7d": 7, "30d": 30, "90d": 90, "1y": 365 };

export default function Analytics({ ctx }: { ctx: AdminCtx }) {
  const [range, setRange] = useState<Range>("30d");
  const [tab, setTab] = useState<Tab>("overview");
  const args = { p_business_id: ctx.businessId };
  const tx = useRpc<TxResult>("brandsub_owner_transactions", { ...args, p_status: "", p_customer_id: null, p_offset: 0 });
  const cust = useRpc<CustomersResult>("brandsub_owner_customers", tab === "customers" || tab === "overview" ? { ...args, p_search: "", p_offset: 0 } : null);
  const since = Date.now() - days[range] * 86400000;
  const orders = (tx.data?.orders ?? []).filter((o) => new Date(o.created_at).getTime() >= since);
  const ledger = (tx.data?.ledger ?? []).filter((l) => new Date(l.created_at).getTime() >= since);
  const ok = orders.filter((o) => o.status === "successful");
  const revenue = ok.reduce((s, o) => s + kobo(o.amount_kobo), 0n);
  const avg = ok.length ? revenue / BigInt(ok.length) : 0n;
  const rate = orders.length ? Math.round((ok.length / orders.length) * 100) : 0;
  const buyers = new Set(orders.map((o) => o.customer_account_id)).size;
  const customers = cust.data?.customers ?? [];
  const funded = ledger.filter((l) => kobo(l.amount_kobo) > 0n && l.operation !== "refund").reduce((s, l) => s + kobo(l.amount_kobo), 0n);

  // Bars: last 7 buckets across the range
  const buckets = 7, span = days[range] / buckets;
  const bars = Array.from({ length: buckets }, (_, i) => {
    const start = since + i * span * 86400000, end = start + span * 86400000;
    const v = ok.filter((o) => { const t = new Date(o.created_at).getTime(); return t >= start && t < end; }).reduce((s, o) => s + Number(kobo(o.amount_kobo)), 0);
    const label = new Date(end - 1).toLocaleDateString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short" });
    return { v, label };
  });
  const max = Math.max(1, ...bars.map((b) => b.v));

  return <>
    <PageHeader title="Analytics" subtitle="Insights into your business performance"
      actions={<Segmented label="Date range" value={range} onChange={setRange} options={[["7d", "7D"], ["30d", "30D"], ["90d", "90D"], ["1y", "1Y"]] as const} />} />
    <Tabs value={tab} onChange={setTab} options={[["overview", "Overview", "chart"], ["transactions", "Transactions", "receipt"], ["customers", "Customers", "users"], ["ledger", "Ledger", "wallet"]] as const} />
    {tx.error && <p className="ka-error" role="alert">{tx.error}</p>}
    {tx.loading && <p className="ka-loading">Loading analytics…</p>}

    {!tx.loading && tab === "overview" && <>
      <div className="ka-grid g4">
        <StatCard label="Total revenue" icon="chart" tone="indigo" value={naira(revenue)} sub={`${ok.length} successful sales`} />
        <StatCard label="Transactions" icon="receipt" tone="blue" value={String(orders.length)} sub="All statuses" />
        <StatCard label="Active buyers" icon="users" tone="green" value={String(buyers)} sub={`of ${customers.length >= 50 ? "50+" : customers.length} customers`} />
        <StatCard label="Success rate" icon="check" tone="violet" value={`${rate}%`} sub="Delivered first time" />
      </div>
      <Card title="Revenue trend" subtitle="Successful sales in the selected period" className="" >
        {ok.length === 0 ? <Empty icon="chart" title="No sales in this period" text="Try a longer date range." /> :
          <div className="ka-bars">{bars.map((b, i) => <div key={i}><i style={{ height: `${Math.max(2, (b.v / max) * 100)}%` }} title={naira(BigInt(b.v))} /><span>{b.label}</span></div>)}</div>}
      </Card>
    </>}

    {!tx.loading && tab === "transactions" && <>
      <div className="ka-grid g4">
        <StatCard label="Total revenue" icon="chart" value={naira(revenue)} />
        <StatCard label="Transactions" icon="receipt" tone="blue" value={String(orders.length)} />
        <StatCard label="Pending" icon="clock" tone="amber" value={String(orders.filter((o) => PENDING.includes(o.status)).length)} />
        <StatCard label="Avg. transaction" icon="wallet" tone="green" value={naira(avg)} />
      </div>
      <Card title="Sales" subtitle="Data and airtime purchases">
        <OrderList orders={orders} />
      </Card>
    </>}

    {!tx.loading && tab === "customers" && <>
      <div className="ka-grid g4">
        <StatCard label="Customers" icon="users" value={customers.length >= 50 ? "50+" : String(customers.length)} />
        <StatCard label="Active" icon="check" tone="green" value={String(customers.filter((c) => c.account_status === "active").length)} />
        <StatCard label="Blocked" icon="power" tone="red" value={String(customers.filter((c) => c.account_status === "blocked").length)} />
        <StatCard label="Buyers in period" icon="chart" tone="violet" value={String(buyers)} />
      </div>
      <Card title="Top buyers" subtitle="By amount spent in the selected period">
        {topBuyers(orders).length === 0 ? <Empty icon="users" title="No buyers in this period" /> : topBuyers(orders).map((b) => <div className="ka-listrow" key={b.id}>
          <span className="ka-avatar" style={{ width: 36, height: 36, fontSize: 14, cursor: "default" }}>{b.name.charAt(0).toUpperCase()}</span>
          <div><strong>{b.name}</strong><small>{b.count} purchase{b.count > 1 ? "s" : ""}</small></div>
          <div className="ka-amount"><b>{naira(b.total)}</b></div>
        </div>)}
      </Card>
    </>}

    {!tx.loading && tab === "ledger" && <>
      <div className="ka-grid g3">
        <StatCard label="Money added" icon="arrowDown" tone="green" value={naira(funded)} />
        <StatCard label="Entries" icon="receipt" tone="blue" value={String(ledger.length)} />
        <StatCard label="Refunds" icon="refresh" tone="amber" value={String(ledger.filter((l) => l.operation === "refund").length)} />
      </div>
      <Card title="Wallet ledger" subtitle="Money added, spent and refunded">
        {ledger.length === 0 ? <Empty icon="wallet" title="No wallet entries in this period" /> : ledger.map((l) => { const v = kobo(l.amount_kobo); return <div className="ka-listrow" key={l.id}>
          <span className={`ka-chip ${v >= 0n ? "c-green" : "c-red"}`} style={{ width: 38, height: 38 }}><Icon name={v >= 0n ? "arrowDown" : "arrowUp"} /></span>
          <div><strong>{opLabel(l.operation)}</strong><small>@{l.username} · {fmtDate(l.created_at, true)}</small></div>
          <div className="ka-amount"><b className={v >= 0n ? "ka-pos" : "ka-neg"}>{naira(v, { sign: true })}</b></div>
        </div>; })}
      </Card>
    </>}
    <p className="ka-sub" style={{ marginTop: 18 }}>Analytics use your latest 50 sales and wallet entries. Full history totals need a server summary (planned).</p>
  </>;
}

function topBuyers(orders: Order[]) {
  const m = new Map<string, { id: string; name: string; total: bigint; count: number }>();
  for (const o of orders) {
    if (o.status !== "successful") continue;
    const e = m.get(o.customer_account_id) ?? { id: o.customer_account_id, name: o.display_name || o.username || o.phone_number, total: 0n, count: 0 };
    e.total += kobo(o.amount_kobo); e.count++; m.set(o.customer_account_id, e);
  }
  return [...m.values()].sort((a, b) => (b.total > a.total ? 1 : -1)).slice(0, 8);
}

export function OrderList({ orders, showReason }: { orders: Order[]; showReason?: boolean }) {
  if (orders.length === 0) return <Empty icon="receipt" title="No sales in this period" text="New sales will appear here." />;
  return <>
    <div className="ka-table-wrap ka-hide-m"><table className="ka-table"><thead><tr><th>Date</th><th>Customer</th><th>Service</th><th>Recipient</th><th>Amount</th><th>Status</th></tr></thead><tbody>
      {orders.map((o) => <tr key={o.service + o.id}>
        <td>{fmtDate(o.created_at, true)}</td>
        <td><div className="ka-user"><div><strong>{o.display_name || o.username}</strong><small>@{o.username}</small></div></div></td>
        <td><span className="ka-pill">{o.service === "airtime" ? "Airtime" : "Data"}</span> {o.description}</td>
        <td className="ka-mono">{o.phone_number}</td>
        <td><b>{naira(kobo(o.amount_kobo))}</b></td>
        <td><StatusPill status={o.status} />{showReason && o.review_reason && <div className="ka-fail">{o.review_reason}</div>}</td>
      </tr>)}
    </tbody></table></div>
    <div className="ka-mcards">{orders.map((o) => <div className="ka-listrow" key={o.service + o.id}>
      <span className="ka-chip c-slate" style={{ width: 38, height: 38 }}><Icon name={o.service === "airtime" ? "phone" : "signal"} /></span>
      <div><strong>{o.description}</strong><small>{o.phone_number} · {fmtDate(o.created_at, true)}</small></div>
      <div className="ka-amount"><b>{naira(kobo(o.amount_kobo))}</b><StatusPill status={o.status} /></div>
    </div>)}</div>
  </>;
}
