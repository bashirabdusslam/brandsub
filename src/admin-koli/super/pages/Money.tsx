import { useState } from "react";
import { Icon } from "../../icons";
import { Card, Empty, Note, PageHeader, RefreshButton, StatCard, Tabs, initials } from "../../ui";
import { ago, kobo, naira, useRpc } from "../../data";
import { txArgs } from "../data";
import type { AdminRow } from "../data";
import { SoonCard } from "../parts";
import type { SuperCtx } from "../parts";
import { TxList } from "./Transactions";

export function WalletLog({ ctx }: { ctx: SuperCtx }) {
  const [op, setOp] = useState<"" | "funding" | "credit" | "refund" | "purchase">("");
  return <>
    <PageHeader title="Wallet & credits" subtitle="Every customer wallet entry across providers: funding, owner credits, refunds and purchases" />
    <Tabs variant="pill" value={op} onChange={setOp} options={[["", "All entries"], ["funding", "Funding"], ["credit", "Owner credits"], ["refund", "Refunds"], ["purchase", "Purchases"]] as const} />
    <TxList key={op} ctx={ctx} kind="ledger" filterRows={op ? (r) => r.service === op : undefined} emptyText="No wallet entries match. The type filter applies to the 50 rows on this page." />
    <SoonCard icon="wallet" title="Credit or adjust a wallet from here" text="Super-admin wallet adjustments with a typed amount confirmation." needs="a new super-admin wallet RPC (only the business owner can credit today, through brandsub_owner_manage)." />
  </>;
}

export function ErrorLogs({ ctx }: { ctx: SuperCtx }) {
  return <>
    <PageHeader title="Error logs" subtitle="Failed, refunded and stuck customer sales across all providers, with the recorded reason" />
    <Note icon="info">The reason shown is the one saved on the sale. Raw supplier responses are not stored for every failure.</Note>
    <TxList ctx={ctx} kind="orders" fixedStatus="failed" statusOptions={[["failed", "Failed"], ["refunded", "Refunded"], ["review", "In review"], ["pending", "Pending / stuck"]]} emptyText="No sales with this status. Good news." />
  </>;
}

export function AuditLog({ ctx }: { ctx: SuperCtx }) {
  return <>
    <PageHeader title="Audit log" subtitle="Who did what to which provider, and why" />
    <TxList ctx={ctx} kind="audit" emptyText="No admin actions recorded for these filters." />
  </>;
}

type Cust = { key: string; name: string; username: string; phone: string; provider: string; last: string; sales: number; spent: bigint };
export function Customers() {
  const [q, setQ] = useState("");
  const orders = useRpc<AdminRow[]>("brandsub_admin_transactions", txArgs("orders"));
  const ledger = useRpc<AdminRow[]>("brandsub_admin_transactions", txArgs("ledger"));
  const map = new Map<string, Cust>();
  for (const r of [...(orders.data ?? []), ...(ledger.data ?? [])]) {
    if (!r.username) continue;
    const key = `${r.business_id}:${r.username}`;
    const c = map.get(key) ?? { key, name: r.display_name || r.username, username: r.username, phone: r.phone_number ?? "", provider: r.business_name ?? "", last: r.created_at, sales: 0, spent: 0n };
    if (r.created_at > c.last) c.last = r.created_at;
    if (!c.phone && r.phone_number) c.phone = r.phone_number;
    if (r.service === "data" || r.service === "airtime") { if (r.status === "successful") { c.sales++; c.spent += kobo(r.amount_kobo); } }
    map.set(key, c);
  }
  const s = q.trim().toLowerCase();
  const rows = [...map.values()].filter((c) => !s || `${c.name} ${c.username} ${c.phone} ${c.provider}`.toLowerCase().includes(s)).sort((a, b) => b.last.localeCompare(a.last));
  const loading = orders.loading || ledger.loading;
  return <>
    <PageHeader title="Customers" subtitle="Customers active recently, across all providers" actions={<RefreshButton busy={loading} onClick={() => { orders.reload(); ledger.reload(); }} />} />
    <div className="ka-grid g3 sa-stats3">
      <StatCard label="Active recently" icon="users" tone="green" value={loading ? "…" : String(map.size)} />
      <StatCard label="Providers" icon="store" tone="indigo" value={loading ? "…" : String(new Set([...map.values()].map((c) => c.provider)).size)} />
      <StatCard label="Spent" icon="chart" tone="violet" value={loading ? "…" : naira([...map.values()].reduce((t, c) => t + c.spent, 0n))} />
    </div>
    <div className="ka-toolbar" style={{ marginTop: 16 }}><label className="ka-search"><Icon name="search" /><input className="ka-input" aria-label="Search customers" placeholder="Search name, phone or provider…" value={q} onChange={(e) => setQ(e.target.value)} /></label></div>
    <Card>
      {(orders.error || ledger.error) && <p className="ka-error" role="alert">{orders.error || ledger.error}</p>}
      {loading && <p className="ka-loading">Loading customers…</p>}
      {!loading && rows.length === 0 && <Empty icon="users" title="No customers found" />}
      {!loading && rows.length > 0 && <>
        <div className="ka-table-wrap ka-hide-m"><table className="ka-table"><thead><tr><th>Customer</th><th>Phone</th><th>Provider</th><th>Successful sales</th><th>Last seen</th></tr></thead><tbody>
          {rows.map((c) => <tr key={c.key}><td><div className="ka-user"><span className="ka-avatar">{initials(c.name)}</span><div><strong>{c.name}</strong><small>@{c.username}</small></div></div></td><td className="ka-mono">{c.phone || "—"}</td><td>{c.provider}</td><td>{c.sales} · {naira(c.spent)}</td><td>{ago(c.last)}</td></tr>)}
        </tbody></table></div>
        <div className="ka-mcards">{rows.map((c) => <div className="ka-listrow" key={c.key}><span className="ka-avatar" style={{ width: 38, height: 38, fontSize: 14, cursor: "default" }}>{initials(c.name)}</span><div><strong>{c.name}</strong><small>{c.provider} · {c.phone || "@" + c.username}</small></div><div className="ka-amount"><b>{naira(c.spent)}</b><small>{ago(c.last)}</small></div></div>)}</div>
      </>}
    </Card>
    <SoonCard icon="users" title="Full customer directory" text="Every customer on every provider, with balance, status and block/unblock." needs="a super-admin customers RPC. This list is built from the latest 50 sales and 50 wallet entries." />
  </>;
}
