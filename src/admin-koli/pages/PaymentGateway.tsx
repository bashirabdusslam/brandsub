import type { AdminCtx } from "../ctx";
import { Note, PageHeader } from "../ui";
import { fmtDate, useRpc } from "../data";
import BusinessPaystackSettings from "../../BusinessPaystackSettings";

type St = { connected: boolean; mode?: string; verified_at?: string | null };
export function useGateways(businessId: string) {
  const a = { p_business_id: businessId };
  const p = useRpc<St>("brandsub_owner_paystack_status", a);
  const f = useRpc<St>("brandsub_owner_flutterwave_status", a);
  const b = useRpc<St & { configured: boolean }>("brandsub_owner_billstack_status", a);
  const active = [p.data?.connected && { name: "Paystack", ...p.data }, f.data?.connected && { name: "Flutterwave", ...f.data }, b.data?.connected && { name: "BillStack", ...b.data }].filter(Boolean) as (St & { name: string })[];
  return { active, loading: p.loading || f.loading || b.loading };
}

export default function PaymentGateway({ ctx }: { ctx: AdminCtx }) {
  const g = useGateways(ctx.businessId);
  return <>
    <PageHeader title="Payment Gateway" subtitle="Connect the payment service your customers use to fund their wallets" />
    {!g.loading && (g.active.length
      ? <Note tone="green" icon="shield"><b>Gateway active</b> — using your {g.active.map((x) => x.name).join(" and ")} keys{g.active[0].mode ? ` (${g.active[0].mode} mode)` : ""}. {g.active[0].verified_at ? `Verified ${fmtDate(g.active[0].verified_at)}.` : ""}</Note>
      : <Note tone="amber" icon="alert"><b>No gateway connected.</b> Customers cannot fund their wallets until you connect Paystack, Flutterwave or BillStack below.</Note>)}
    <div className="ka-embed"><BusinessPaystackSettings businessId={ctx.businessId} /></div>
    <Note icon="info">With your own gateway, customer top-ups are paid straight into your own account. Keep your secret keys private — BrandSub stores them encrypted.</Note>
  </>;
}
