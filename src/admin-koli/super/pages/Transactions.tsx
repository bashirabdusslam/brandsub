import { useState } from "react";
import { Icon } from "../../icons";
import { Card, Empty, PageHeader, RefreshButton, StatusPill, Tabs } from "../../ui";
import { fmtDate, kobo, naira, opLabel, sourceLabel, useRpc } from "../../data";
import { auditSentence, txArgs } from "../data";
import type { AdminRow, Kind, Provider } from "../data";
import { Pager, ProviderPicker } from "../parts";
import type { SuperCtx } from "../parts";

const statuses: Record<Kind, readonly (readonly [string, string])[]> = {
  orders: [["", "All statuses"], ["pending", "Pending / stuck"], ["successful", "Successful"], ["failed", "Failed"], ["refunded", "Refunded"], ["review", "In review"]],
  billing: [["", "All statuses"], ["pending", "Pending"], ["verified", "Verified"], ["failed", "Failed"]],
  ledger: [], audit: [],
};

/** Shared filtered list over brandsub_admin_transactions (one RPC per screen, 50 rows a page). */
export function TxList({ kind, fixedStatus, statusOptions, filterRows, emptyText }: { ctx?: SuperCtx; kind: Kind; fixedStatus?: string; statusOptions?: readonly (readonly [string, string])[]; filterRows?: (r: AdminRow) => boolean; emptyText?: string }) {
  const [prov, setProv] = useState<Provider | null>(null);
  const opts = statusOptions ?? statuses[kind];
  const [status, setStatus] = useState(fixedStatus ?? "");
  const [from, setFrom] = useState(""), [to, setTo] = useState("");
  const [offset, setOffset] = useState(0);
  const bad = !!(from && to && from >= to);
  const list = useRpc<AdminRow[]>("brandsub_admin_transactions", bad ? null : txArgs(kind, { businessId: prov?.id ?? null, status, offset, from: from ? new Date(from + "T00:00:00+01:00").toISOString() : null, to: to ? new Date(to + "T00:00:00+01:00").toISOString() : null }));
  const all = list.data ?? [];
  const rows = filterRows ? all.filter(filterRows) : all;
  const reset = () => setOffset(0);
  return <>
    <div className="ka-toolbar sa-filters">
      <ProviderPicker value={prov} onChange={(p) => { setProv(p); reset(); }} />
      {opts.length > 0 && <select className="ka-input" aria-label="Status" value={status} onChange={(e) => { setStatus(e.target.value); reset(); }}>{opts.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>}
      <div className="sa-dates">
        <label className="sa-date"><span>From</span><input className="ka-input" type="date" value={from} onChange={(e) => { setFrom(e.target.value); reset(); }} /></label>
        <label className="sa-date"><span>Before</span><input className="ka-input" type="date" value={to} onChange={(e) => { setTo(e.target.value); reset(); }} /></label>
      </div>
      <RefreshButton busy={list.loading} onClick={list.reload} />
    </div>
    {bad && <p className="ka-error">"From" must be before "Before".</p>}
    <Card>
      {list.error && <p className="ka-error" role="alert">{list.error}</p>}
      {list.loading && <p className="ka-loading">Loading…</p>}
      {!list.loading && rows.length === 0 && <Empty icon="receipt" title="Nothing here" text={emptyText ?? "No rows match these filters."} />}
      {!list.loading && rows.length > 0 && <Rows kind={kind} rows={rows} />}
    </Card>
    <Pager offset={offset} count={all.length} busy={list.loading} onChange={setOffset} />
  </>;
}

function Rows({ kind, rows }: { kind: Kind; rows: AdminRow[] }) {
  const amount = (r: AdminRow) => kind === "ledger" ? <b className={kobo(r.amount_kobo) < 0n ? "ka-neg" : "ka-pos"}>{naira(kobo(r.amount_kobo), { sign: true })}</b> : <b>{naira(kobo(r.amount_kobo))}</b>;
  const what = (r: AdminRow) => kind === "orders" ? (r.service === "airtime" ? "Airtime" : "Data") : kind === "billing" ? (r.service === "renewal" ? "Renewal" : "Registration") : kind === "ledger" ? opLabel(r.service ?? "") : (r.action ?? "");
  if (kind === "audit") return <>{rows.map((r) => <div className="ka-listrow" key={r.id}>
    <span className="ka-chip c-indigo" style={{ width: 38, height: 38 }}><Icon name="shield" /></span>
    <div><strong style={{ whiteSpace: "normal" }}>{auditSentence(r)}</strong><small style={{ whiteSpace: "normal" }}>Reason: {r.reason || "—"}</small><small>{fmtDate(r.created_at, true)}</small>
      <details className="sa-details"><summary>Details</summary><pre>{JSON.stringify(r.details, null, 2)}</pre></details></div>
  </div>)}</>;
  return <>
    <div className="ka-table-wrap ka-hide-m"><table className="ka-table" style={{ minWidth: 820 }}><thead><tr><th>Date &amp; time</th><th>Provider</th><th>{kind === "billing" ? "Type" : "Customer"}</th><th>{kind === "orders" ? "Service" : kind === "ledger" ? "Entry" : "Mode"}</th><th>Amount</th><th>{kind === "ledger" ? "Source" : "Status"}</th><th>Reference</th></tr></thead><tbody>
      {rows.map((r) => <tr key={r.id}>
        <td style={{ whiteSpace: "nowrap" }}>{fmtDate(r.created_at, true)}</td>
        <td><strong>{r.business_name}</strong></td>
        <td>{kind === "billing" ? what(r) : <div className="ka-user"><div><strong>{r.display_name || r.username}</strong><small>{r.phone_number ?? "@" + r.username}</small></div></div>}</td>
        <td>{kind === "billing" ? (r.mode ?? "—") : <span className="ka-pill">{what(r)}</span>}</td>
        <td>{amount(r)}</td>
        <td>{kind === "ledger" ? sourceLabel(r.source ?? "") : <><StatusPill status={r.status ?? ""} />{r.review_reason && <div className="ka-fail" style={{ marginTop: 4 }}>{r.review_reason}</div>}</>}</td>
        <td className="ka-mono">{r.reference || "—"}</td>
      </tr>)}
    </tbody></table></div>
    <div className="ka-mcards">{rows.map((r) => <div className="ka-listrow" key={r.id} style={{ alignItems: "flex-start" }}>
      <div><strong>{r.business_name}</strong><small>{what(r)} · {kind === "billing" ? r.reference : r.display_name || r.username}</small><small>{fmtDate(r.created_at, true)}</small>{r.review_reason && <small className="ka-fail" style={{ whiteSpace: "normal" }}>{r.review_reason}</small>}</div>
      <div className="ka-amount">{amount(r)}{kind !== "ledger" ? <StatusPill status={r.status ?? ""} /> : <small>{sourceLabel(r.source ?? "")}</small>}</div>
    </div>)}</div>
  </>;
}

export default function Transactions({ ctx }: { ctx: SuperCtx }) {
  const [kind, setKind] = useState<"orders" | "billing">("orders");
  return <>
    <PageHeader title="Transactions" subtitle="Customer sales and subscription payments across all providers" />
    <Tabs value={kind} onChange={setKind} options={[["orders", "Customer sales", "receipt"], ["billing", "Subscription payments", "crown"]] as const} />
    <TxList key={kind} ctx={ctx} kind={kind} />
  </>;
}
