import { useRef, useState } from "react";
import type { AdminCtx } from "../ctx";
import { Icon } from "../icons";
import { Card, Chip, Empty, FormCard, PageHeader, RefreshButton, Soon, StatusPill } from "../ui";
import { fmtDate, kobo, naira, opLabel, sourceLabel, useRpc } from "../data";
import type { CustomersResult, TxResult } from "../data";
import { FundCustomer } from "../parts/Manage";

type Billstack = { configured: boolean; connected: boolean; verification_status: string };

export default function Wallet({ ctx }: { ctx: AdminCtx }) {
  const args = { p_business_id: ctx.businessId };
  const cust = useRpc<CustomersResult>("brandsub_owner_customers", { ...args, p_search: "", p_offset: 0 });
  const tx = useRpc<TxResult>("brandsub_owner_transactions", { ...args, p_status: "", p_customer_id: null, p_offset: 0 });
  const bs = useRpc<Billstack>("brandsub_owner_billstack_status", args);
  const [adding, setAdding] = useState(false);
  const addRef = useRef<HTMLDivElement>(null);
  const total = (cust.data?.customers ?? []).reduce((s, c) => s + kobo(c.balance_kobo), 0n);
  const ledger = tx.data?.ledger ?? [];
  function openAdd() { setAdding(true); requestAnimationFrame(() => addRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })); }

  return <>
    <PageHeader title="Wallet" subtitle="Customer wallet balances and money movement" actions={<RefreshButton busy={cust.loading || tx.loading} onClick={() => { cust.reload(); tx.reload(); bs.reload(); }} />} />
    <section className="ka-hero">
      <span className="ka-chip"><Icon name="wallet" /></span>
      <div className="ka-hero-label">Customer wallet balance</div>
      <div className="ka-hero-value">{cust.loading ? "…" : naira(total)}</div>
      <p>Money your customers hold in your app. Purchases are deducted from their wallets.</p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <button type="button" className="ka-btn is-white" onClick={openAdd}><Icon name="arrowDown" />Fund a customer</button>
        <button type="button" className="ka-btn" style={{ background: "rgba(255,255,255,.12)", color: "#fff", borderColor: "rgba(255,255,255,.25)" }} disabled title="Coming soon">Fund my wallet <Soon>Soon</Soon></button>
      </div>
    </section>

    {bs.data?.connected ? <Card className="" title="Dedicated accounts" subtitle="Customers get their own bank account number for wallet top-ups.">
      <div className="ka-listrow" style={{ borderBottom: 0, paddingBottom: 0 }}><Chip icon="bank" tone="green" /><div><strong>BillStack virtual accounts</strong><small>Bank transfers fund customer wallets automatically</small></div><StatusPill status="active" /></div>
    </Card> : <section className="ka-card ka-dashed" style={{ marginTop: 16 }}>
      <div className="ka-listrow" style={{ borderBottom: 0, padding: 0, alignItems: "flex-start" }}><Chip icon="bank" tone="slate" />
        <div><strong>No dedicated account</strong><small style={{ whiteSpace: "normal" }}>Connect BillStack so each customer gets a permanent bank account number for easy wallet funding by transfer.</small>
          <button type="button" className="ka-btn is-primary is-sm" style={{ marginTop: 12 }} onClick={() => ctx.navigate("payments")}>Set up in Payment Gateway</button></div>
      </div>
    </section>}

    {adding && <div ref={addRef} style={{ marginTop: 16 }}><FormCard icon="arrowDown" tone="green" title="Add money to a customer" subtitle="Search, enter the amount received, then review and confirm."
      aside={<button type="button" className="ka-icon-btn" aria-label="Close" onClick={() => setAdding(false)}><Icon name="close" /></button>}>
      <FundCustomer businessId={ctx.businessId} onBusy={ctx.setBusy} onOpenView={(v) => ctx.navigate(v === "pending" ? "errors" : "customers")} />
    </FormCard></div>}

    <Card title="Transaction history" subtitle="Recent wallet transactions">
      {tx.error && <p className="ka-error">{tx.error}</p>}
      {tx.loading && <p className="ka-loading">Loading…</p>}
      {!tx.loading && ledger.length === 0 && <Empty icon="wallet" title="No wallet transactions yet" text="Top-ups, purchases and refunds will appear here." />}
      {ledger.map((l) => { const v = kobo(l.amount_kobo); return <div className="ka-listrow" key={l.id}>
        <span className={`ka-chip ${v >= 0n ? "c-green" : "c-red"}`} style={{ width: 38, height: 38 }}><Icon name={v >= 0n ? "arrowDown" : "arrowUp"} /></span>
        <div><strong>{opLabel(l.operation)}</strong><small>@{l.username} · {fmtDate(l.created_at, true)}</small></div>
        <div className="ka-amount"><b className={v >= 0n ? "ka-pos" : "ka-neg"}>{naira(v, { sign: true })}</b><small>{sourceLabel(l.source)}</small></div>
      </div>; })}
    </Card>
  </>;
}
