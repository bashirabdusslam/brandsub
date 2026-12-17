import type { AdminCtx } from "../ctx";
import { Icon } from "../icons";
import { Card, Note, PageHeader, Soon, StatCard, Switch } from "../ui";

export default function Referrals(_: { ctx: AdminCtx }) {
  return <>
    <PageHeader title="Referral Settings" subtitle="Reward customers who bring their friends" actions={<button type="button" className="ka-btn is-primary" disabled><Icon name="check" />Save</button>} />
    <Note tone="amber" icon="clock">Referral rewards are coming soon. You can see the settings here, but they cannot be saved yet.</Note>
    <div className="ka-grid g3 m3">
      <StatCard label="Total referrals" icon="users" value="—" />
      <StatCard label="Successful" icon="check" tone="green" value="—" />
      <StatCard label="Total paid out" icon="wallet" tone="violet" value="—" />
    </div>
    <Card>
      <div className="ka-listrow" style={{ border: 0, padding: 0 }}><div><strong>Referral programme</strong><small style={{ whiteSpace: "normal" }}>Turn the referral system on or off for your customers</small></div><Soon /><Switch label="Referral programme" on={false} disabled /></div>
    </Card>
    <Card title="Reward amounts" subtitle="Set what the referrer and the new customer receive">
      <div className="ka-grid g2">
        <label className="ka-field"><span>Referrer reward (₦)</span><input className="ka-input" disabled placeholder="100" /><small>Given to the person who refers</small></label>
        <label className="ka-field"><span>New customer reward (₦)</span><input className="ka-input" disabled placeholder="100" /><small>Given to the new customer after sign-up</small></label>
      </div>
    </Card>
    <Card title="How referrals will work">
      <ol className="ka-steps">
        <li>Your customer shares their personal referral code.</li>
        <li>A friend signs up in your app with that code.</li>
        <li>After the friend's first purchase, the referrer gets their reward.</li>
        <li>The new customer gets a welcome bonus in their wallet.</li>
      </ol>
    </Card>
  </>;
}
