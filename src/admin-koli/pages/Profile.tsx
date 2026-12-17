import { useState } from "react";
import { supabase } from "../../lib/supabase";
import type { AdminCtx } from "../ctx";
import { Icon } from "../icons";
import { Card, InfoRow, PageHeader, Pill, StatusPill, initials } from "../ui";
import { errText, fmtDate } from "../data";
import ProviderCustomerManagement from "../../ProviderCustomerManagement";

export default function Profile({ ctx }: { ctx: AdminCtx }) {
  const o = ctx.overview!;
  const name = ctx.branding?.display_name || o.business_name;
  const [show, setShow] = useState(false);
  const [pw, setPw] = useState(""), [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState(""), [err, setErr] = useState("");
  const [log, setLog] = useState(false);
  async function change() {
    setErr(""); setMsg("");
    if (pw.length < 8) { setErr("Use at least 8 characters."); return; }
    if (pw !== pw2) { setErr("The two passwords do not match."); return; }
    setBusy(true);
    try { const { error } = await supabase.auth.updateUser({ password: pw }); if (error) throw error; setMsg("Password updated."); setPw(""); setPw2(""); setShow(false); }
    catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }
  return <>
    <PageHeader title="Profile" subtitle="Your account and security" />
    <div className="ka-grid g2" style={{ alignItems: "start" }}>
      <Card>
        <div style={{ textAlign: "center", padding: "8px 0" }}>
          <span className="ka-avatar" style={{ width: 76, height: 76, fontSize: 30, cursor: "default" }}>{initials(name)}</span>
          <h2 style={{ marginTop: 12 }}>{name}</h2>
          <p className="ka-sub">{ctx.email}</p>
          <div style={{ marginTop: 10 }}><Pill tone="indigo">Business owner</Pill></div>
        </div>
      </Card>
      <Card title="Account information">
        <InfoRow label="Business name">{o.business_name}</InfoRow>
        <InfoRow label="Email">{ctx.email || "Not available"}</InfoRow>
        <InfoRow label="Business code"><span className="ka-mono">{o.business_slug.toUpperCase()}</span></InfoRow>
        <InfoRow label="Subscription since">{fmtDate(o.subscription_started_at)}</InfoRow>
      </Card>
      <Card title="Business verification" action={<button type="button" className="ka-link" onClick={() => ctx.navigate("kyc")}>Open KYC <Icon name="arrowR" /></button>}>
        <InfoRow label="Application"><StatusPill status="active" label="Approved" /></InfoRow>
        <InfoRow label="Account status"><StatusPill status={o.business_status} /></InfoRow>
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
      </Card>
    </div>
    <div className="ka-section-label"><span>Activity log</span><button type="button" className="ka-link" onClick={() => setLog((v) => !v)}>{log ? "Hide" : "Show"}</button></div>
    {log ? <div className="ka-embed"><ProviderCustomerManagement businessId={ctx.businessId} onBusy={ctx.setBusy} view="audit" /></div> : <p className="ka-sub">Changes made in your account: wallet credits, blocks, price groups and sale results.</p>}
  </>;
}
