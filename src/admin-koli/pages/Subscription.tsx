import { useState } from "react";
import type { AdminCtx } from "../ctx";
import { Icon } from "../icons";
import { Card, Chip, Empty, Note, PageHeader, StatusPill } from "../ui";
import { fmtDate, kobo, naira, useRpc } from "../data";
import ProviderBilling from "../../ProviderBilling";

type Plan = { id: string; name: string; code: string; registration_price_kobo: string; renewal_price_kobo: string; duration_months: number };
type Payment = { id: string; payment_type: string; payment_reference: string; amount_kobo: string; status: string };
type Billing = { status: string; expires_at: string | null; payment_type: "registration" | "renewal"; plans: Plan[]; payments: Payment[] };

export default function Subscription({ ctx }: { ctx: AdminCtx }) {
  const o = ctx.overview!;
  const ctxData = useRpc<Billing>("brandsub_owner_billing_context", { p_business_id: ctx.businessId });
  const [renew, setRenew] = useState(false);
  const plans = ctxData.data?.plans ?? [];
  const payments = ctxData.data?.payments ?? [];
  const months = (m: number) => m % 12 === 0 ? `${m / 12} year${m > 12 ? "s" : ""}` : `${m} month${m > 1 ? "s" : ""}`;

  return <>
    <PageHeader title="Subscription Plans" subtitle="Keep your business live for your customers" />
    <Note icon="info">Renewing early keeps all your customers, prices and branding. Your new period starts when the current one ends.</Note>
    <section className="ka-card" style={{ background: "var(--ka-tint)", borderColor: "var(--ka-tint-2)" }}>
      <div className="ka-listrow" style={{ border: 0, padding: 0 }}><Chip icon="crown" tone="indigo" />
        <div><strong>Current subscription</strong><small>Active · expires {fmtDate(o.subscription_expires_at)}</small></div>
        <StatusPill status={o.subscription_status} />
      </div>
    </section>

    <div className="ka-section-label">Available plans</div>
    {ctxData.error && <p className="ka-error">{ctxData.error}</p>}
    {ctxData.loading && <p className="ka-loading">Loading plans…</p>}
    {!ctxData.loading && plans.length === 0 && <Card><Empty icon="crown" title="No plans published" text="BrandSub has not published renewal plans yet." /></Card>}
    <div className="ka-grid g3">
      {plans.map((p) => <article key={p.id} className="ka-card ka-plan">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}><h3>{p.name}</h3><span className="ka-pill p-indigo">{p.code}</span></div>
        <div className="ka-plan-price">{naira(kobo(ctxData.data?.payment_type === "registration" ? p.registration_price_kobo : p.renewal_price_kobo))}<small> / {months(p.duration_months)}</small></div>
        <ul>
          <li><Icon name="check" />Data and airtime selling</li>
          <li><Icon name="check" />Your own branded app</li>
          <li><Icon name="check" />{months(p.duration_months)} validity</li>
        </ul>
        <button type="button" className="ka-btn is-primary is-block" onClick={() => setRenew(true)}>Renew <Icon name="arrowR" /></button>
      </article>)}
    </div>

    {renew && <div className="ka-embed" style={{ marginTop: 16 }}>
      <div className="ka-section-label"><span>Renew and pay</span><button type="button" className="ka-link" onClick={() => setRenew(false)}>Close</button></div>
      <ProviderBilling business={{ id: o.business_id, business_name: o.business_name, business_slug: o.business_slug }} email={ctx.email} onChanged={() => { ctxData.reload(); ctx.reloadOverview(); }} />
    </div>}

    <div className="ka-section-label">Order history</div>
    <Card>
      {payments.length === 0 && !ctxData.loading && <Empty icon="receipt" title="No payments yet" />}
      {payments.map((p) => <div className="ka-listrow" key={p.id}>
        <span className="ka-chip c-slate" style={{ width: 38, height: 38 }}><Icon name="receipt" /></span>
        <div><strong>{p.payment_type === "registration" ? "Registration" : "Renewal"}</strong><small>{naira(kobo(p.amount_kobo))} · <span className="ka-mono">{p.payment_reference}</span></small></div>
        <StatusPill status={p.status === "verified" ? "successful" : p.status} label={p.status} />
      </div>)}
    </Card>
  </>;
}
