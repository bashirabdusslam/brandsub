import { useState } from "react";
import type { ReactNode } from "react";
import { Icon } from "../../icons";
import { Card, Empty, InfoRow, Note, PageHeader, RefreshButton, StatCard, StatusPill, Tabs, initials } from "../../ui";
import { ago, customerLink, fmtDate, isToday, kobo, naira, opLabel, sourceLabel, useRpc } from "../../data";
import { auditSentence, daysLeft, plainStatus, provArgs, txArgs } from "../data";
import type { AdminRow, Provider } from "../data";
import { ConfirmAction, PendingIntent, PlainPill, SoonCard } from "../parts";
import type { SuperCtx } from "../parts";

type Tab = "overview" | "sales" | "wallet" | "billing" | "audit";

export default function ProviderPage({ ctx, provider }: { ctx: SuperCtx; provider: Provider }) {
  const [tab, setTab] = useState<Tab>("overview");
  const [action, setAction] = useState("");
  const [copied, setCopied] = useState(false);
  const fresh = useRpc<Provider[]>("brandsub_admin_providers", provArgs(provider.business_slug.slice(0, 100)));
  const p = (fresh.data ?? []).find((x) => x.id === provider.id) ?? provider;
  const bid = { businessId: p.id };
  const orders = useRpc<AdminRow[]>("brandsub_admin_transactions", txArgs("orders", bid));
  const ledger = useRpc<AdminRow[]>("brandsub_admin_transactions", tab === "wallet" || tab === "overview" ? txArgs("ledger", bid) : null);
  const billing = useRpc<AdminRow[]>("brandsub_admin_transactions", tab === "billing" || tab === "overview" ? txArgs("billing", bid) : null);
  const audit = useRpc<AdminRow[]>("brandsub_admin_transactions", tab === "audit" ? txArgs("audit", bid) : null);
  const a = p.application;
  const st = plainStatus(p);
  const reload = () => { fresh.reload(); orders.reload(); ledger.reload(); billing.reload(); audit.reload(); ctx.reloadSnapshot(); };
  const o = orders.data ?? [];
  const ok = o.filter((x) => x.status === "successful");
  const today = ok.filter((x) => isToday(x.created_at));
  const month = ok.filter((x) => Date.now() - new Date(x.created_at).getTime() < 30 * 864e5);
  const sum = (r: AdminRow[]) => r.reduce((s, x) => s + kobo(x.amount_kobo), 0n);
  const customers = new Set([...o, ...(ledger.data ?? [])].map((x) => x.username).filter(Boolean)).size;
  const last = [...o, ...(ledger.data ?? [])].map((x) => x.created_at).sort().pop();
  const canApprove = a.review_status === "pending_review" && (!!a.completed_at || a.legacy_approved);
  const busy = ctx.admin.busy || !!ctx.admin.pending;
  const link = customerLink(p.business_slug);
  const left = daysLeft(p.expires_at);

  async function confirm(reason: string) { if (await ctx.admin.run(action, p.id, reason)) { setAction(""); reload(); } }
  async function copy() { try { await navigator.clipboard.writeText(link); setCopied(true); window.setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } }

  return <>
    <button type="button" className="ka-link sa-back" onClick={() => ctx.navigate("providers")}><Icon name="chevL" />All providers</button>
    <PageHeader title={p.business_name} subtitle={<><span className="ka-mono">{p.business_slug.toUpperCase()}</span> · {p.owner_email}</>} actions={<RefreshButton busy={fresh.loading || orders.loading} onClick={reload} />} />
    <PendingIntent intent={ctx.admin.pending} busy={ctx.admin.busy} onRetry={() => void ctx.admin.retry().then((d) => d && reload())} onAudit={() => setTab("audit")} />
    {ctx.admin.notice && <Note tone="green" icon="check">{ctx.admin.notice}</Note>}
    {ctx.admin.error && !action && <Note tone="red" icon="alert">{ctx.admin.error}</Note>}

    <section className="ka-card sa-provhead">
      <span className="ka-avatar sa-bigavatar">{initials(p.business_name)}</span>
      <div className="sa-provhead-main">
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><PlainPill p={p} /><span className="ka-sub" style={{ margin: 0 }}>{st.explain}</span></div>
        <div className="sa-actions">
          {a.review_status === "pending_review" && <>
            <button type="button" className="ka-btn is-primary is-sm" disabled={busy || !canApprove} onClick={() => setAction("approve")}><Icon name="check" />Approve</button>
            <button type="button" className="ka-btn is-danger is-sm" disabled={busy} onClick={() => setAction("reject")}>Reject</button>
          </>}
          {a.moderation_status === "normal" ? <>
            <button type="button" className="ka-btn is-sm" disabled={busy} onClick={() => setAction("suspend")}><Icon name="clock" />Suspend</button>
            <button type="button" className="ka-btn is-danger is-sm" disabled={busy} onClick={() => setAction("block")}><Icon name="lock" />Block</button>
          </> : <button type="button" className="ka-btn is-primary is-sm" disabled={busy} onClick={() => setAction("unblock")}><Icon name="refresh" />Restore from {a.moderation_status}</button>}
          <a className="ka-btn is-sm" href={link} target="_blank" rel="noreferrer"><Icon name="external" />Open customer app</a>
        </div>
        {a.review_status === "pending_review" && !canApprove && <p className="ka-sub" style={{ marginTop: 8 }}><Icon name="info" className="ka-inline" /> Approve is off because the provider has not finished the application.</p>}
        {a.moderation_status === "normal" && <p className="ka-sub" style={{ marginTop: 8 }}>Suspend pauses selling and holds payments. Block fully disables the business (for abuse or fraud).</p>}
      </div>
    </section>

    <Tabs value={tab} onChange={setTab} options={[["overview", "Overview", "home"], ["sales", "Sales", "receipt"], ["wallet", "Wallet", "wallet"], ["billing", "Subscription", "crown"], ["audit", "Audit", "shield"]] as const} />

    {tab === "overview" && <>
      <div className="ka-grid g4">
        <StatCard label="Sales today" icon="chart" tone="violet" value={orders.loading ? "…" : naira(sum(today))} sub={`${today.length} successful`} />
        <StatCard label="Last 30 days" icon="receipt" tone="blue" value={orders.loading ? "…" : naira(sum(month))} sub={`${month.length} successful`} />
        <StatCard label="Customers seen" icon="users" tone="green" value={orders.loading ? "…" : customers >= 50 ? "50+" : String(customers)} sub="In recent activity" />
        <StatCard label="Last activity" icon="clock" tone="amber" value={last ? ago(last) : "None"} sub={last ? fmtDate(last, true) : "No sales yet"} />
      </div>
      <div className="ka-grid g2" style={{ alignItems: "start", marginTop: 16 }}>
        <div>
          <Card title="Application">
            <InfoRow label="Contact">{a.contact_name || "Not provided"}</InfoRow>
            <InfoRow label="Email">{a.contact_email || p.owner_email}</InfoRow>
            <InfoRow label="Phone">{a.contact_phone || "Not provided"}</InfoRow>
            <InfoRow label="Address">{a.business_address || "Not provided"}</InfoRow>
            <InfoRow label="Application">{a.completed_at ? `Completed ${fmtDate(a.completed_at)}` : a.legacy_approved ? "Approved before applications" : "Not finished"}</InfoRow>
            {a.description && <p className="ka-sub" style={{ marginTop: 10 }}>{a.description}</p>}
            {(a.review_reason || a.moderation_reason) && <Note icon="info">{a.review_reason && <>Review note: {a.review_reason}<br /></>}{a.moderation_reason && <>Moderation note: {a.moderation_reason}</>}</Note>}
            <details className="sa-details"><summary>Details</summary>
              <InfoRow label="Business status">{p.status}</InfoRow><InfoRow label="Review status">{a.review_status}</InfoRow><InfoRow label="Moderation">{a.moderation_status}</InfoRow><InfoRow label="Business ID"><span className="ka-mono">{p.id}</span></InfoRow>
            </details>
          </Card>
          <Card title="Subscription">
            <InfoRow label="Active until">{p.expires_at ? fmtDate(p.expires_at) : "No active subscription"}</InfoRow>
            {left !== null && <InfoRow label="Time left">{left > 0 ? `${left} day${left === 1 ? "" : "s"}` : "Ended"}</InfoRow>}
            <InfoRow label="Latest payment">{billing.data?.[0] ? <>{naira(kobo(billing.data[0].amount_kobo))} <StatusPill status={billing.data[0].status ?? ""} /></> : "None"}</InfoRow>
          </Card>
        </div>
        <div>
          <Card title="Customer app" subtitle="Read-only. The provider link resolves exactly as before.">
            <div className="ka-linkbox"><code>{link}</code><button type="button" className="ka-icon-btn" aria-label="Copy link" onClick={() => void copy()}><Icon name={copied ? "check" : "copy"} /></button></div>
            <a className="ka-btn is-block" href={link} target="_blank" rel="noreferrer"><Icon name="external" />Preview customer app</a>
          </Card>
          <SoonCard icon="wallet" title="Wallet credit / adjust" text="Credit or debit a provider's customer wallet with a typed confirmation." needs="a super-admin wallet RPC; brandsub_owner_manage only accepts the business owner." />
          <SoonCard icon="palette" title="Branding & settings view" text="Logo, colours, services, supplier routes and payment gateways for this provider." needs="a read-only super-admin RPC (spec D2); the branding/route/gateway reads are owner-only." />
          <SoonCard icon="crown" title="Extend subscription" text="Add days to the subscription with a reason." needs="spec D7, an 'extend' action in brandsub_admin_action." />
        </div>
      </div>
    </>}

    {tab === "sales" && <RowsCard loading={orders.loading} error={orders.error} rows={o} empty="No sales yet" render={(r) => <>
      <div><strong>{r.display_name || r.username}</strong><small>{r.service === "airtime" ? "Airtime" : "Data"} · {r.phone_number} · {fmtDate(r.created_at, true)}</small>{r.review_reason && <small className="ka-fail" style={{ whiteSpace: "normal" }}>{r.review_reason}</small>}</div>
      <div className="ka-amount"><b>{naira(kobo(r.amount_kobo))}</b><StatusPill status={r.status ?? ""} /></div></>} />}
    {tab === "wallet" && <RowsCard loading={ledger.loading} error={ledger.error} rows={ledger.data ?? []} empty="No wallet entries yet" render={(r) => <>
      <div><strong>{opLabel(r.service ?? "")} · @{r.username}</strong><small>{sourceLabel(r.source ?? "")} · {fmtDate(r.created_at, true)}</small></div>
      <div className="ka-amount"><b className={kobo(r.amount_kobo) < 0n ? "ka-neg" : "ka-pos"}>{naira(kobo(r.amount_kobo), { sign: true })}</b></div></>} />}
    {tab === "billing" && <RowsCard loading={billing.loading} error={billing.error} rows={billing.data ?? []} empty="No subscription payments yet" render={(r) => <>
      <div><strong>{r.service === "renewal" ? "Renewal" : "Registration"}</strong><small className="ka-mono">{r.reference}</small><small>{fmtDate(r.created_at, true)}{r.mode ? ` · ${r.mode}` : ""}{r.applied_at ? " · applied" : ""}</small></div>
      <div className="ka-amount"><b>{naira(kobo(r.amount_kobo))}</b><StatusPill status={r.status ?? ""} /></div></>} />}
    {tab === "audit" && <RowsCard loading={audit.loading} error={audit.error} rows={audit.data ?? []} empty="No admin actions yet" render={(r) => <>
      <div><strong style={{ whiteSpace: "normal" }}>{auditSentence(r)}</strong><small style={{ whiteSpace: "normal" }}>{r.reason}</small><small>{fmtDate(r.created_at, true)}</small>
        <details className="sa-details"><summary>Details</summary><pre>{JSON.stringify(r.details, null, 2)}</pre></details></div></>} />}

    <ConfirmAction open={!!action} action={action} name={p.business_name} busy={ctx.admin.busy} error={ctx.admin.error} onClose={() => { setAction(""); ctx.admin.setError(""); }} onConfirm={(r) => void confirm(r)} />
  </>;
}

function RowsCard({ rows, loading, error, empty, render }: { rows: AdminRow[]; loading: boolean; error: string; empty: string; render: (r: AdminRow) => ReactNode }) {
  return <Card>
    {error && <p className="ka-error" role="alert">{error}</p>}
    {loading && <p className="ka-loading">Loading…</p>}
    {!loading && rows.length === 0 && <Empty icon="inbox" title={empty} />}
    {!loading && rows.map((r) => <div className="ka-listrow" key={r.id}>{render(r)}</div>)}
    {!loading && rows.length >= 50 && <p className="ka-sub">Showing the latest 50. Use Transactions for older rows.</p>}
  </Card>;
}
