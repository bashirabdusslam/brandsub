import { useState } from "react";
import type { AdminCtx } from "../ctx";
import { Icon } from "../icons";
import { Card, Empty, InfoRow, PageHeader, RefreshButton, Sheet, StatusPill, Tabs, initials } from "../ui";
import { kobo, naira, useRpc } from "../data";
import type { Customer, CustomersResult, TxResult } from "../data";
import { useOwnerIntent } from "../useOwnerIntent";
import { PriceGroups } from "../parts/Manage";

export default function Customers({ ctx }: { ctx: AdminCtx }) {
  const [tab, setTab] = useState<"list" | "groups">("list");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [offset, setOffset] = useState(0);
  const [view, setView] = useState<Customer | null>(null);
  const [toggle, setToggle] = useState<Customer | null>(null);
  const [reason, setReason] = useState("");
  const list = useRpc<CustomersResult>("brandsub_owner_customers", { p_business_id: ctx.businessId, p_search: query, p_offset: offset });
  const history = useRpc<TxResult>("brandsub_owner_transactions", view ? { p_business_id: ctx.businessId, p_status: "", p_customer_id: view.id, p_offset: 0 } : null);
  const act = useOwnerIntent(ctx.businessId, ctx.setBusy, () => { setToggle(null); setReason(""); list.reload(); });
  const all = list.data?.customers ?? [];
  const tiers = list.data?.tiers ?? [];
  const rows = all.filter((c) => !status || c.account_status === status);
  const tierName = (id: string | null) => tiers.find((t) => t.id === id)?.name ?? "Regular";
  const label = (c: Customer) => c.display_name || c.username || c.phone_number || "Customer";
  const stats = () => { const o = (history.data?.orders ?? []).filter((x) => x.status === "successful"); return { n: o.length, spent: o.reduce((s, x) => s + kobo(x.amount_kobo), 0n) }; };
  const pendingFor = act.intent && act.intent.action === "status" ? all.find((c) => c.id === act.intent!.payload.customer_id) ?? null : null;
  const target = toggle ?? pendingFor;

  return <>
    <PageHeader title="Customers" subtitle={`Manage your app users — ${all.length >= 50 ? "50+" : all.length} ${query ? "found" : "total"}`} actions={<RefreshButton busy={list.loading} onClick={list.reload} />} />
    <Tabs value={tab} onChange={setTab} options={[["list", "All customers", "users"], ["groups", "Price groups", "crown"]] as const} />
    {tab === "groups" && <PriceGroups businessId={ctx.businessId} onBusy={ctx.setBusy} onOpenView={(v) => v === "wallet" ? ctx.navigate("wallet") : v === "pending" ? ctx.navigate("errors") : setTab("list")} />}
    {tab === "list" && <>
      {act.message && <div className="ka-note n-green"><Icon name="check" /><div>{act.message}</div></div>}
      <form className="ka-toolbar" onSubmit={(e) => { e.preventDefault(); setOffset(0); setQuery(search.trim()); }}>
        <label className="ka-search"><Icon name="search" /><input className="ka-input" aria-label="Search customers" maxLength={100} placeholder="Search by name, username or phone…" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
        <select className="ka-input" aria-label="Status filter" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All status</option><option value="active">Active</option><option value="blocked">Blocked</option></select>
      </form>
      <Card>
        {list.error && <p className="ka-error" role="alert">{list.error}</p>}
        {list.loading && <p className="ka-loading">Loading customers…</p>}
        {!list.loading && rows.length === 0 && <Empty icon="users" title={query ? "No matching customers" : "No customers yet"} text={query ? "Try another name, username or phone number." : "Share your business code so customers can join."} />}
        {!list.loading && rows.length > 0 && <>
          <div className="ka-table-wrap ka-hide-m"><table className="ka-table"><thead><tr><th>User</th><th>Phone</th><th>Balance</th><th>Price group</th><th>Status</th><th>Actions</th></tr></thead><tbody>
            {rows.map((c) => <tr key={c.id}>
              <td><div className="ka-user"><span className="ka-avatar">{initials(label(c))}</span><div><strong>{label(c)}</strong><small>@{c.username}</small></div></div></td>
              <td className="ka-mono">{c.phone_number}</td>
              <td><b>{naira(kobo(c.balance_kobo))}</b></td>
              <td>{tierName(c.tier_id)}</td>
              <td><StatusPill status={c.account_status} /></td>
              <td><div className="ka-actions">
                <button type="button" className="ka-icon-btn" title="View details" aria-label={`View ${label(c)}`} onClick={() => setView(c)}><Icon name="eye" /></button>
                <button type="button" className="ka-icon-btn" title={c.account_status === "blocked" ? "Reactivate" : "Deactivate"} aria-label={c.account_status === "blocked" ? "Reactivate" : "Deactivate"} style={{ color: c.account_status === "blocked" ? "var(--ka-green)" : "var(--ka-red)" }} disabled={!!act.intent} onClick={() => { setReason(""); setToggle(c); }}><Icon name="power" /></button>
              </div></td>
            </tr>)}
          </tbody></table></div>
          <div className="ka-mcards">{rows.map((c) => <div className="ka-listrow" key={c.id}>
            <span className="ka-avatar" style={{ width: 38, height: 38, fontSize: 14, cursor: "default" }}>{initials(label(c))}</span>
            <div><strong>{label(c)}</strong><small>{c.phone_number} · {naira(kobo(c.balance_kobo))}</small></div>
            <StatusPill status={c.account_status} />
            <button type="button" className="ka-icon-btn" aria-label={`View ${label(c)}`} onClick={() => setView(c)}><Icon name="chevR" /></button>
          </div>)}</div>
        </>}
      </Card>
      <div className="ka-toolbar" style={{ justifyContent: "center", marginTop: 16 }}>
        <button type="button" className="ka-btn is-sm" disabled={offset === 0 || list.loading} onClick={() => setOffset((v) => Math.max(0, v - 50))}><Icon name="chevL" />Previous</button>
        <span className="ka-sub" style={{ margin: 0 }}>Page {offset / 50 + 1}</span>
        <button type="button" className="ka-btn is-sm" disabled={all.length < 50 || list.loading} onClick={() => setOffset((v) => v + 50)}>Next<Icon name="chevR" /></button>
      </div>
    </>}

    <Sheet open={!!view} onClose={() => setView(null)}>
      {view && <>
        <div className="ka-user" style={{ marginBottom: 12 }}><span className="ka-avatar">{initials(label(view))}</span><div><h2 style={{ margin: 0 }}>{label(view)}</h2><small>@{view.username}</small></div></div>
        <InfoRow label="Phone">{view.phone_number}</InfoRow>
        <InfoRow label="Wallet balance">{naira(kobo(view.balance_kobo))}</InfoRow>
        <InfoRow label="Price group">{tierName(view.tier_id)}</InfoRow>
        <InfoRow label="Status"><StatusPill status={view.account_status} /></InfoRow>
        <InfoRow label="Successful purchases">{history.loading ? "…" : String(stats().n)}</InfoRow>
        <InfoRow label="Total spent">{history.loading ? "…" : naira(stats().spent)}</InfoRow>
        <div className="ka-sheet-actions">
          <button type="button" className="ka-btn" onClick={() => setView(null)}>Close</button>
          <button type="button" className="ka-btn" onClick={() => { setView(null); ctx.navigate("wallet"); }}>Add money</button>
          <button type="button" className={`ka-btn ${view.account_status === "blocked" ? "is-primary" : "is-danger"}`} disabled={!!act.intent} onClick={() => { setToggle(view); setView(null); setReason(""); }}><Icon name="power" />{view.account_status === "blocked" ? "Reactivate" : "Deactivate"}</button>
        </div>
      </>}
    </Sheet>

    <Sheet open={!!target} onClose={() => { if (!act.busy) { if (act.intent && !act.intent.sent) act.cancel(); setToggle(null); } }}>
      {target && <>
        <h2>{target.account_status === "blocked" ? "Reactivate" : "Deactivate"} {label(target)}?</h2>
        <p className="ka-sub">{target.account_status === "blocked" ? "They will be able to sign in and buy again." : "They will not be able to buy until you reactivate them. Their wallet balance stays safe."}</p>
        {act.error && <p className="ka-error" role="alert">{act.error}</p>}
        {!act.intent ? <>
          <label className="ka-field" style={{ marginTop: 14 }}><span>Reason</span><input className="ka-input" minLength={5} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="At least 5 characters" /></label>
          <div className="ka-sheet-actions">
            <button type="button" className="ka-btn" onClick={() => setToggle(null)}>Cancel</button>
            <button type="button" className="ka-btn is-primary" disabled={reason.trim().length < 5} onClick={() => act.prepare("status", { customer_id: target.id, status: target.account_status === "blocked" ? "active" : "blocked", reason: reason.trim() }, `${target.account_status === "blocked" ? "Reactivate" : "Deactivate"} ${label(target)}`)}>Review</button>
          </div>
        </> : <>
          <div className="ka-note"><Icon name="info" /><div><b>{act.intent.label}</b><br />Reason: {String(act.intent.payload.reason)}</div></div>
          <div className="ka-sheet-actions">
            {!act.intent.sent && <button type="button" className="ka-btn" disabled={act.busy} onClick={act.cancel}>Edit</button>}
            <button type="button" className="ka-btn is-primary" disabled={act.busy} onClick={() => void act.confirm()}>{act.busy ? "Saving…" : act.intent.sent ? "Check saved request" : "Confirm"}</button>
          </div>
        </>}
      </>}
    </Sheet>
  </>;
}
