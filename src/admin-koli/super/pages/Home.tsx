import { useEffect } from "react";
import { Icon } from "../../icons";
import { Card, Empty, PageHeader, Pill, RefreshButton, StatCard, StatusPill } from "../../ui";
import { ago, fmtDate, kobo, naira, useRpc } from "../../data";
import { PENDING, STUCK_MIN, daysLeft, minsAgo, plainStatus, provArgs, txArgs } from "../data";
import type { AdminRow, Provider } from "../data";
import { SoonCard } from "../parts";
import type { SuperCtx } from "../parts";

type Item = { key: string; icon: string; tone: "red" | "amber" | "indigo" | "slate"; title: string; detail: string; when: string; cta: string; go: () => void };

export default function Home({ ctx }: { ctx: SuperCtx }) {
  const s = ctx.snapshot;
  const review = useRpc<Provider[]>("brandsub_admin_providers", provArgs("", "pending_review"));
  const recentProv = useRpc<Provider[]>("brandsub_admin_providers", provArgs());
  const stuck = useRpc<AdminRow[]>("brandsub_admin_transactions", txArgs("orders", { status: "pending" }));
  const orders = useRpc<AdminRow[]>("brandsub_admin_transactions", txArgs("orders"));
  const billing = useRpc<AdminRow[]>("brandsub_admin_transactions", txArgs("billing"));
  const loading = review.loading || recentProv.loading || stuck.loading || orders.loading || billing.loading;
  const err = review.error || recentProv.error || stuck.error || orders.error || billing.error;
  const reload = () => { review.reload(); recentProv.reload(); stuck.reload(); orders.reload(); billing.reload(); ctx.reloadSnapshot(); };

  const open = (id: string | null | undefined) => {
    const p = [...(review.data ?? []), ...(recentProv.data ?? [])].find((x) => x.id === id);
    if (p) ctx.openProvider(p); else ctx.navigate("providers");
  };
  const toReview = (review.data ?? []).filter((p) => p.application.completed_at || p.application.legacy_approved);
  const incomplete = (review.data ?? []).filter((p) => !p.application.completed_at && !p.application.legacy_approved);
  const notLive = (recentProv.data ?? []).filter((p) => ["Needs payment", "Expired"].includes(plainStatus(p).label));
  const expiring = (recentProv.data ?? []).filter((p) => plainStatus(p).label === "Expiring soon");
  const stuckRows = (stuck.data ?? []).filter((o) => PENDING.includes(o.status ?? "") && minsAgo(o.created_at) > STUCK_MIN);
  const failed = (orders.data ?? []).filter((o) => o.status === "failed" || o.status === "refunded");
  const billIssues = (billing.data ?? []).filter((b) => b.status === "failed" || (b.status === "pending" && minsAgo(b.created_at) > STUCK_MIN));

  const items: Item[] = [
    ...stuckRows.map((o) => ({ key: "s" + o.id, icon: "clock", tone: "red" as const, title: `Sale stuck ${Math.round(minsAgo(o.created_at)) >= 120 ? Math.round(minsAgo(o.created_at) / 60) + " hr" : Math.round(minsAgo(o.created_at)) + " min"}: ${o.business_name}`, detail: `${o.service === "airtime" ? "Airtime" : "Data"} · ${naira(kobo(o.amount_kobo))} · ${o.phone_number ?? ""}${o.review_reason ? " · " + o.review_reason : ""}`, when: o.created_at, cta: "Open provider", go: () => open(o.business_id) })),
    ...toReview.map((p) => ({ key: "r" + p.id, icon: "shield", tone: "amber" as const, title: `Review application: ${p.business_name}`, detail: `${p.owner_email} · application complete`, when: p.created_at ?? "", cta: "Review", go: () => ctx.openProvider(p) })),
    ...billIssues.map((b) => ({ key: "b" + b.id, icon: "card", tone: (b.status === "failed" ? "red" : "amber") as "red" | "amber", title: `Subscription payment ${b.status === "failed" ? "failed" : "still pending"}: ${b.business_name}`, detail: `${b.service === "renewal" ? "Renewal" : "Registration"} · ${naira(kobo(b.amount_kobo))}${b.mode ? " · " + b.mode : ""}`, when: b.created_at, cta: "Open provider", go: () => open(b.business_id) })),
    ...failed.map((o) => ({ key: "f" + o.id, icon: "alert", tone: "slate" as const, title: `Sale ${o.status}: ${o.business_name}`, detail: `${o.service === "airtime" ? "Airtime" : "Data"} · ${naira(kobo(o.amount_kobo))}${o.review_reason ? " · " + o.review_reason : ""}`, when: o.created_at, cta: "Error logs", go: () => ctx.navigate("errors") })),
    ...expiring.map((p) => ({ key: "e" + p.id, icon: "crown", tone: "amber" as const, title: `Subscription ends in ${daysLeft(p.expires_at)} day${daysLeft(p.expires_at) === 1 ? "" : "s"}: ${p.business_name}`, detail: `${p.owner_email} · ends ${fmtDate(p.expires_at)}`, when: "", cta: "Open provider", go: () => ctx.openProvider(p) })),
    ...notLive.map((p) => ({ key: "n" + p.id, icon: "store", tone: "indigo" as const, title: `Not live yet (${plainStatus(p).label.toLowerCase()}): ${p.business_name}`, detail: plainStatus(p).explain, when: p.created_at ?? "", cta: "Open provider", go: () => ctx.openProvider(p) })),
    ...incomplete.map((p) => ({ key: "i" + p.id, icon: "user", tone: "slate" as const, title: `Application not finished: ${p.business_name}`, detail: `${p.owner_email} · waiting on the provider`, when: p.created_at ?? "", cta: "Open", go: () => ctx.openProvider(p) })),
  ];
  const urgent = stuckRows.length + toReview.length + billIssues.length;
  useEffect(() => { if (!loading) ctx.setAttention(urgent); }, [loading, urgent, ctx.setAttention]);

  return <>
    <PageHeader title="Needs attention" subtitle="What needs you now across every provider" actions={<RefreshButton busy={loading} onClick={reload} />} />
    {err && <p className="ka-error" role="alert">{err}</p>}
    <div className="ka-grid g5">
      <StatCard label="Providers" icon="store" tone="indigo" value={s ? String(s.businesses) : "…"} sub="All businesses" />
      <StatCard label="To review" icon="shield" tone={s?.pending_review ? "amber" : "green"} value={s ? String(s.pending_review) : "…"} sub="Applications" />
      <StatCard label="Stuck sales" icon="clock" tone={stuckRows.length ? "red" : "green"} value={loading ? "…" : stuckRows.length >= 50 ? "50+" : String(stuckRows.length)} sub={`Older than ${STUCK_MIN} min`} />
      <StatCard label="On hold" icon="lock" tone="red" value={s ? `${s.suspended} / ${s.blocked}` : "…"} sub="Suspended / blocked" />
      <StatCard label="Revenue" icon="chart" tone="violet" value={s ? naira(kobo(s.live_revenue_kobo)) : "…"} sub="Verified subscriptions" />
    </div>

    <div className="ka-section-label"><span>To do ({items.length})</span>{urgent > 0 && <Pill tone="red">{urgent} urgent</Pill>}</div>
    <Card className="sa-todo">
      {loading && <p className="ka-loading">Checking providers and sales…</p>}
      {!loading && items.length === 0 && <Empty icon="check" tone="green" title="All clear" text="No stuck sales, applications or payment problems right now." />}
      {!loading && items.map((it) => <div className="ka-listrow sa-item" key={it.key}>
        <span className={`ka-chip c-${it.tone}`}><Icon name={it.icon} /></span>
        <div><strong>{it.title}</strong><small>{it.detail}</small>{it.when && <small className="sa-when">{ago(it.when)}</small>}</div>
        <button type="button" className="ka-btn is-sm" onClick={it.go}>{it.cta}<Icon name="chevR" /></button>
      </div>)}
    </Card>

    <div className="ka-grid g2" style={{ alignItems: "start", marginTop: 16 }}>
      <Card title="Latest sales" action={<button type="button" className="ka-link" onClick={() => ctx.navigate("transactions")}>View all <Icon name="arrowR" /></button>}>
        {(orders.data ?? []).slice(0, 6).map((o) => <div className="ka-listrow" key={o.id}>
          <span className="ka-chip c-slate" style={{ width: 38, height: 38 }}><Icon name={o.service === "airtime" ? "phone" : "signal"} /></span>
          <div><strong>{o.business_name}</strong><small>{o.display_name || o.username} · {ago(o.created_at)}</small></div>
          <div className="ka-amount"><b>{naira(kobo(o.amount_kobo))}</b><StatusPill status={o.status ?? ""} /></div>
        </div>)}
        {!orders.loading && (orders.data ?? []).length === 0 && <Empty icon="receipt" title="No sales yet" />}
      </Card>
      <div>
        <SoonCard icon="wallet" title="Low balances" text="Providers or customers running low on wallet balance." needs="a read-only RPC returning wallet balances per provider (no super-admin balance query exists)." />
        <SoonCard icon="chart" title="Full-period totals" text="Today and 30-day totals across all providers." needs="spec D1 brandsub_admin_attention()." />
      </div>
    </div>
    <p className="ka-sub" style={{ marginTop: 18 }}>Lists use the latest 50 rows of each existing admin query. Stuck = waiting more than {STUCK_MIN} minutes.</p>
  </>;
}
