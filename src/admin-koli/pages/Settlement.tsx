import type { AdminCtx } from "../ctx";
import { Card, Empty, PageHeader } from "../ui";
import { useGateways } from "./PaymentGateway";

export default function Settlement({ ctx }: { ctx: AdminCtx }) {
  const g = useGateways(ctx.businessId);
  return <>
    <PageHeader title="Settlement" subtitle="How customer payments reach you" />
    <Card>
      {g.loading ? <p className="ka-loading">Checking your gateway…</p> : g.active.length
        ? <Empty icon="check" tone="green" title="Direct settlement" text={`You use your own ${g.active.map((x) => x.name).join(" / ")} gateway. Customer deposits settle directly into your account. No withdrawal request is needed.`} />
        : <Empty icon="bank" tone="amber" title="No gateway connected" text="Connect a payment gateway so customer deposits settle directly into your own account.">
            <button type="button" className="ka-btn is-primary" style={{ marginTop: 14 }} onClick={() => ctx.navigate("payments")}>Open Payment Gateway</button>
          </Empty>}
    </Card>
  </>;
}
