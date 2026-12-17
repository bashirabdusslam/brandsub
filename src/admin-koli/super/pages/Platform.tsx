import { useState } from "react";
import { supabase } from "../../../lib/supabase";
import { Icon } from "../../icons";
import { Card, Chip, Empty, InfoRow, Note, PageHeader, Pill, RefreshButton, StatCard, Switch } from "../../ui";
import { errText, kobo, naira, useRpc } from "../../data";
import { txArgs } from "../data";
import type { AdminRow, SubPlan } from "../data";
import { ConfirmAction, PendingIntent, SoonCard } from "../parts";
import type { SuperCtx } from "../parts";

const months = (m: number) => m % 12 === 0 ? `${m / 12} year${m > 12 ? "s" : ""}` : `${m} month${m > 1 ? "s" : ""}`;
const toKobo = (v: string) => { const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(v.trim()); if (!m) return null; const n = Number(m[1]) * 100 + Number((m[2] || "").padEnd(2, "0")); return Number.isSafeInteger(n) && n > 0 && n <= 999999999999 ? n : null; };

export function Plans({ ctx }: { ctx: SuperCtx }) {
  const plans = ctx.snapshot?.plans ?? [];
  const [edit, setEdit] = useState<SubPlan | null>(null);
  const [reg, setReg] = useState(""), [ren, setRen] = useState(""), [mon, setMon] = useState("12"), [on, setOn] = useState(true);
  const [err, setErr] = useState("");
  function open(p: SubPlan) { setEdit(p); setReg((p.registration_price_kobo / 100).toFixed(2)); setRen((p.renewal_price_kobo / 100).toFixed(2)); setMon(String(p.duration_months)); setOn(p.is_active); setErr(""); }
  async function save(reason: string) {
    if (!edit) return;
    const r = toKobo(reg), n = toKobo(ren);
    if (r === null || n === null || !/^\d+$/.test(mon) || Number(mon) < 1 || Number(mon) > 120) { setErr("Enter valid prices and a duration from 1 to 120 months."); return; }
    if (await ctx.admin.run("plan_save", null, reason, { plan_id: edit.id, registration_price_kobo: r, renewal_price_kobo: n, duration_months: Number(mon), is_active: on })) { setEdit(null); ctx.reloadSnapshot(); }
  }
  return <>
    <PageHeader title="Subscription plans" subtitle="What providers pay to register and renew on BrandSub" actions={<RefreshButton busy={!ctx.snapshot} onClick={ctx.reloadSnapshot} />} />
    <PendingIntent intent={ctx.admin.pending} busy={ctx.admin.busy} onRetry={() => void ctx.admin.retry().then(() => ctx.reloadSnapshot())} onAudit={() => ctx.navigate("audit")} />
    {ctx.admin.notice && <Note tone="green" icon="check">{ctx.admin.notice}</Note>}
    {!ctx.snapshot && <p className="ka-loading">Loading plans…</p>}
    {ctx.snapshot && plans.length === 0 && <Card><Empty icon="crown" title="No plans yet" /></Card>}
    <div className="ka-grid g3">
      {plans.map((p) => <section key={p.id} className="ka-card ka-plan">
        <div className="ka-stat-top"><div><h3>{p.name}</h3><span className="ka-mono ka-sub">{p.code}</span></div>{p.is_active ? <Pill tone="green">Active</Pill> : <Pill>Hidden</Pill>}</div>
        <div className="ka-plan-price">{naira(kobo(p.renewal_price_kobo))} <small>/ {months(p.duration_months)}</small></div>
        <InfoRow label="Registration">{naira(kobo(p.registration_price_kobo))}</InfoRow>
        <InfoRow label="Renewal">{naira(kobo(p.renewal_price_kobo))}</InfoRow>
        <button type="button" className="ka-btn is-block" disabled={ctx.admin.busy || !!ctx.admin.pending} onClick={() => open(p)}><Icon name="palette" />Edit prices</button>
      </section>)}
    </div>
    <p className="ka-sub" style={{ marginTop: 14 }}>Changes apply to new checkouts. Existing checkout amounts stay the same.</p>
    <ConfirmAction open={!!edit} action="plan_save" name={edit?.name ?? ""} busy={ctx.admin.busy} error={err || ctx.admin.error} onClose={() => { setEdit(null); ctx.admin.setError(""); }} onConfirm={(r) => void save(r)}>
      <div className="ka-grid g2" style={{ gap: 10 }}>
        <label className="ka-field"><span>Registration (₦)</span><input className="ka-input" inputMode="decimal" value={reg} onChange={(e) => setReg(e.target.value)} /></label>
        <label className="ka-field"><span>Renewal (₦)</span><input className="ka-input" inputMode="decimal" value={ren} onChange={(e) => setRen(e.target.value)} /></label>
      </div>
      <label className="ka-field"><span>Duration (months)</span><input className="ka-input" type="number" min={1} max={120} value={mon} onChange={(e) => setMon(e.target.value)} /></label>
      <div className="ka-row" style={{ marginBottom: 10 }}><span>Show to providers</span><Switch on={on} onChange={setOn} label="Plan active" /></div>
    </ConfirmAction>
  </>;
}

export function Suppliers() {
  return <>
    <PageHeader title="Suppliers & VTU routes" subtitle="Where data and airtime are bought from" />
    <div className="ka-grid g2">
      {[["MKK Data", "Data and airtime API, connected per provider"], ["SMEPlug", "Data API, connected per provider"]].map(([n, d]) => <section key={n} className="ka-card"><div className="ka-listrow" style={{ border: 0, padding: 0 }}><Chip icon="plug" tone="violet" /><div><strong>{n}</strong><small>{d}</small></div><Pill tone="indigo">In use</Pill></div></section>)}
    </div>
    <Note icon="info">Today each provider connects its own supplier account and picks one route per service in their VTU & Pricing page. There is no platform-wide supplier view yet.</Note>
    <SoonCard icon="route" title="Routes per provider" text="See which supplier each provider uses for data and airtime, and whether it is connected." needs="a super-admin read RPC over brandsub_business_provider_routes and provider connections (owner-only today)." />
    <SoonCard icon="sim" title="Global routing & BrandSub default supplier" text="Priority SIM Hosting > API 1 > API 2 > platform default, and platform fees per sale." needs="spec D9 (route type + device table) and a platform fee table." />
    <SoonCard icon="refresh" title="Plan catalogue sync" text="Refresh supplier plan lists for every provider at once." needs="a new admin edge function or RPC; plan sync runs per provider today." />
  </>;
}

export function Gateways() {
  const bill = useRpc<AdminRow[]>("brandsub_admin_transactions", txArgs("billing"));
  const rows = bill.data ?? [];
  const live = rows.filter((r) => r.mode === "live").length;
  const verified = rows.filter((r) => r.status === "verified");
  return <>
    <PageHeader title="Payment gateways" subtitle="How providers pay BrandSub, and their own customer gateways" actions={<RefreshButton busy={bill.loading} onClick={bill.reload} />} />
    <Card title="BrandSub subscription checkout" subtitle="Used when providers register or renew. Keys live on the server and are never shown here.">
      <div className="ka-grid g3 m3">
        <StatCard label="Verified" icon="check" tone="green" value={bill.loading ? "…" : String(verified.length)} />
        <StatCard label="Pending" icon="clock" tone="amber" value={bill.loading ? "…" : String(rows.filter((r) => r.status === "pending").length)} />
        <StatCard label="Failed" icon="alert" tone="red" value={bill.loading ? "…" : String(rows.filter((r) => r.status === "failed").length)} />
      </div>
      <InfoRow label="Live-mode checkouts (latest 50)">{bill.loading ? "…" : `${live} of ${rows.length}`}</InfoRow>
      <InfoRow label="Verified amount (latest 50)">{naira(verified.reduce((s, r) => s + kobo(r.amount_kobo), 0n))}</InfoRow>
      {bill.error && <p className="ka-error">{bill.error}</p>}
    </Card>
    <SoonCard icon="card" title="Provider gateways (Paystack, Flutterwave, BillStack)" text="Which providers have connected and verified a customer payment gateway." needs="a super-admin status RPC; the *_status reads are owner-only." />
    <SoonCard icon="key" title="Platform gateway keys" text="Rotate or test BrandSub's own checkout keys." needs="server-side settings screen; keys are held in edge function secrets." />
  </>;
}

export function Broadcast() {
  return <>
    <PageHeader title="Broadcast" subtitle="Message all providers or one provider" />
    <Card><Empty icon="send" title="Provider messages are not set up yet" text="Messages would show as a banner and inbox on the provider's dashboard.">
      <div style={{ marginTop: 12 }}><span className="ka-soon">Coming soon</span></div>
    </Empty></Card>
    <SoonCard icon="send" title="Send to providers" text="Write a title and message, pick all providers or one, and send." needs="spec D6: table brandsub_platform_messages and 2 admin RPCs." />
  </>;
}

export function Settings({ ctx, onLogout }: { ctx: SuperCtx; onLogout: () => void }) {
  const [show, setShow] = useState(false);
  const [pw, setPw] = useState(""), [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState(""), [err, setErr] = useState("");
  async function change() {
    setErr(""); setMsg("");
    if (pw.length < 8) { setErr("Use at least 8 characters."); return; }
    if (pw !== pw2) { setErr("The two passwords do not match."); return; }
    setBusy(true);
    try { const { error } = await supabase.auth.updateUser({ password: pw }); if (error) throw error; setMsg("Password updated."); setPw(""); setPw2(""); setShow(false); }
    catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }
  return <>
    <PageHeader title="Settings" subtitle="Your super admin account" />
    <div className="ka-grid g2" style={{ alignItems: "start" }}>
      <Card>
        <div style={{ textAlign: "center", padding: "8px 0" }}>
          <span className="ka-avatar" style={{ width: 76, height: 76, fontSize: 30, cursor: "default" }}>{(ctx.email[0] ?? "A").toUpperCase()}</span>
          <h2 style={{ marginTop: 12, overflowWrap: "anywhere" }}>{ctx.email}</h2>
          <div style={{ marginTop: 10 }}><Pill tone="indigo">Super admin</Pill></div>
          <button type="button" className="ka-btn is-danger" style={{ marginTop: 16 }} onClick={onLogout}><Icon name="logout" />Log out</button>
        </div>
      </Card>
      <Card title="Security" action={<button type="button" className="ka-link" onClick={() => setShow((v) => !v)}>{show ? "Hide" : "Change password"}</button>}>
        {msg && <p className="ka-sub" style={{ color: "var(--ka-green)" }} role="status">{msg}</p>}
        {!show && <InfoRow label="Password">••••••••</InfoRow>}
        {show && <>
          <label className="ka-field"><span>New password</span><input className="ka-input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
          <label className="ka-field"><span>Confirm new password</span><input className="ka-input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>
          {err && <p className="ka-error" role="alert">{err}</p>}
          <button type="button" className="ka-btn is-primary" disabled={busy} onClick={() => void change()}>{busy ? "Updating…" : "Update password"}</button>
        </>}
        <InfoRow label="2-step verification"><span className="ka-soon">Coming soon</span></InfoRow>
      </Card>
    </div>
    <div className="ka-section-label">Platform</div>
    <SoonCard icon="shield" title="2-step login (authenticator app)" text="Require a code from an authenticator app for super admin." needs="Supabase TOTP setting + spec D5 (aal2 check in brandsub_require_super_admin)." />
    <SoonCard icon="users" title="Other super admins" text="Add or remove platform admins." needs="an admin RPC over platform_admins." />
    <SoonCard icon="receipt" title="CSV export" text="Export providers, sales or billing for a date range." needs="spec SA-US8 (export RPC or edge function)." />
  </>;
}
