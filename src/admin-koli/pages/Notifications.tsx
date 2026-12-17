import { useState } from "react";
import type { AdminCtx } from "../ctx";
import { Card, Empty, PageHeader, Segmented, Soon } from "../ui";
import ProviderNotifications from "../../ProviderNotifications";

export default function Notifications({ ctx }: { ctx: AdminCtx }) {
  const [tab, setTab] = useState<"inbox" | "send">("send");
  return <>
    <PageHeader title="Notifications" subtitle="Read alerts from BrandSub or send messages to your customers" />
    <div style={{ marginBottom: 18 }}><Segmented label="Notifications" value={tab} onChange={setTab} options={[["inbox", "Inbox"], ["send", "Send"]] as const} /></div>
    {tab === "inbox" && <Card>
      {ctx.pendingCount > 0 && <button type="button" className="ka-linkcard" style={{ marginBottom: 12 }} onClick={() => ctx.navigate("errors")}>
        <span className="ka-chip c-red">!</span><div><strong>{ctx.pendingCount >= 50 ? "50+" : ctx.pendingCount} sale{ctx.pendingCount > 1 ? "s" : ""} waiting for a result</strong><small>Check them with your supplier</small></div>
      </button>}
      <Empty icon="bell" tone="indigo" title="All caught up!" text="Messages from BrandSub will arrive here."><div style={{ marginTop: 10 }}><Soon>Platform inbox coming soon</Soon></div></Empty>
    </Card>}
    {tab === "send" && <div className="ka-embed"><ProviderNotifications businessId={ctx.businessId} /></div>}
  </>;
}
