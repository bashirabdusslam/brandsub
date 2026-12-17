import { useState } from "react";
import type { AdminCtx } from "../ctx";
import { Icon } from "../icons";
import { Card, Empty, PageHeader, RefreshButton, StatusPill, Tabs } from "../ui";
import { fmtDate, kobo, naira, supplierName, useRpc } from "../data";
import type { Order, TxResult } from "../data";
import ProviderCustomerManagement from "../../ProviderCustomerManagement";

const FAILED = ["failed", "refunded", "review"];

export default function ErrorLogs({ ctx }: { ctx: AdminCtx }) {
  const [tab, setTab] = useState<"errors" | "pending">("pending");
  const [search, setSearch] = useState("");
  const [service, setService] = useState("");
  const [copied, setCopied] = useState("");
  const tx = useRpc<TxResult>("brandsub_owner_transactions", { p_business_id: ctx.businessId, p_status: "", p_customer_id: null, p_offset: 0 });
  const q = search.trim().toLowerCase();
  const rows = (tx.data?.orders ?? []).filter((o) => FAILED.includes(o.status) && (!service || o.service === service) &&
    (!q || `${o.phone_number} ${o.client_request_id} ${o.provider_request_reference ?? ""} ${o.review_reason ?? ""} ${o.username ?? ""}`.toLowerCase().includes(q)));
  const reason = (o: Order) => o.review_reason?.trim() || (o.status === "refunded" ? "Refunded — supplier gave no reason" : "No reason recorded");
  async function copy(o: Order) {
    const raw = JSON.stringify({ status: o.status, reason: o.review_reason, supplier: o.provider_code, supplier_reference: o.provider_request_reference, order: o.client_request_id }, null, 2);
    try { await navigator.clipboard.writeText(raw); setCopied(o.id); } catch { /* ignore */ }
  }
  return <>
    <PageHeader title="Error Logs" subtitle="Exact failure reasons for sales that did not go through, and sales waiting for a result." actions={<RefreshButton busy={tx.loading} onClick={tx.reload} />} />
    <Tabs value={tab} onChange={setTab} options={[["pending", `Pending sales${ctx.pendingCount ? ` (${ctx.pendingCount >= 50 ? "50+" : ctx.pendingCount})` : ""}`, "clock"], ["errors", "Failed sales", "alert"]] as const} />
    {tab === "pending" && <div className="ka-embed"><ProviderCustomerManagement businessId={ctx.businessId} onBusy={ctx.setBusy} view="pending" /></div>}
    {tab === "errors" && <>
      <div className="ka-toolbar">
        <label className="ka-search"><Icon name="search" /><input className="ka-input" placeholder="Search phone, reference or error…" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
        <select className="ka-input" aria-label="Service" value={service} onChange={(e) => setService(e.target.value)}><option value="">All services</option><option value="data">Data</option><option value="airtime">Airtime</option></select>
      </div>
      <Card>
        {tx.error && <p className="ka-error">{tx.error}</p>}
        {tx.loading && <p className="ka-loading">Loading…</p>}
        {!tx.loading && rows.length === 0 && <Empty icon="check" tone="green" title="No failed sales" text="Failed and refunded sales from your latest 50 orders will appear here with their exact reason." />}
        {rows.length > 0 && <>
          <div className="ka-table-wrap ka-hide-m"><table className="ka-table" style={{ minWidth: 860 }}><thead><tr><th>Date &amp; time</th><th>Customer</th><th>Service</th><th>Recipient</th><th>Route</th><th>Exact failure reason</th><th></th></tr></thead><tbody>
            {rows.map((o) => <tr key={o.service + o.id}>
              <td style={{ whiteSpace: "nowrap" }}>{fmtDate(o.created_at, true)}</td>
              <td><div className="ka-user"><div><strong>{o.display_name || o.username}</strong><small>@{o.username}</small></div></div></td>
              <td><span className="ka-pill">{o.service === "airtime" ? "Airtime" : "Data"}</span></td>
              <td className="ka-mono">{o.phone_number}<div className="ka-sub" style={{ margin: 0 }}>{naira(kobo(o.amount_kobo))}</div></td>
              <td><span className="ka-pill p-indigo">{supplierName(o.provider_code)}</span></td>
              <td><div className="ka-fail">{reason(o)}</div><StatusPill status={o.status} /></td>
              <td><button type="button" className="ka-icon-btn" title="Copy raw details" aria-label="Copy raw details" onClick={() => void copy(o)}><Icon name={copied === o.id ? "check" : "copy"} /></button></td>
            </tr>)}
          </tbody></table></div>
          <div className="ka-mcards">{rows.map((o) => <div key={o.service + o.id} style={{ padding: "14px 0", borderBottom: "1px solid #f1f5f9" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}><strong style={{ fontSize: 15 }}>{o.description}</strong><StatusPill status={o.status} /></div>
            <div className="ka-sub" style={{ margin: "2px 0 6px" }}>{o.phone_number} · {supplierName(o.provider_code)} · {fmtDate(o.created_at, true)}</div>
            <div className="ka-fail">{reason(o)}</div>
          </div>)}</div>
        </>}
      </Card>
    </>}
  </>;
}
