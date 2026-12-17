import { useEffect, useState } from "react";
import { registrationLink } from "../../customerStoreEntry";
import { providerPlayStoreLink } from "../../buildProviderPlayStoreLink";
import type { AdminCtx } from "../ctx";
import { Icon } from "../icons";
import { Card, Chip, InfoRow, PageHeader, Soon, StatusPill } from "../ui";
import { customerLink, fmtDate } from "../data";

export default function Business({ ctx }: { ctx: AdminCtx }) {
  const o = ctx.overview!;
  const name = ctx.branding?.display_name || o.business_name;
  let link = ""; try { link = registrationLink(o.business_slug); } catch { /* unavailable */ }
  let play = ""; try { play = providerPlayStoreLink(o.business_slug); } catch { /* unavailable */ }
  const code = o.business_slug.toUpperCase();
  const [qr, setQr] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let off = false;
    if (!link) return;
    void import("qrcode").then((m) => m.default.toDataURL(link, { width: 480, margin: 2, errorCorrectionLevel: "M" })).then((img) => { if (!off) setQr(img); }).catch(() => {});
    return () => { off = true; };
  }, [link]);
  async function copy(text: string, what: string) {
    try { await navigator.clipboard.writeText(text); setNotice(`${what} copied.`); } catch { setNotice("Select the text and copy it manually."); }
  }
  async function share() {
    if (!navigator.share) { await copy(link, "Customer link"); return; }
    try { await navigator.share({ title: name, text: `Get the ${name} app`, url: link }); } catch { /* cancelled */ }
  }
  const expires = new Date(o.subscription_expires_at);
  const start = new Date(o.subscription_started_at);
  const total = Math.max(1, expires.getTime() - start.getTime());
  const used = Math.min(100, Math.max(0, Math.round(((Date.now() - start.getTime()) / total) * 100)));
  const daysLeft = Math.max(0, Math.ceil((expires.getTime() - Date.now()) / 86400000));

  return <>
    <PageHeader title="My Business" subtitle="Share your business code or link so customers join your app."
      actions={<a className="ka-btn" href={customerLink(o.business_slug)} target="_blank" rel="noopener noreferrer"><Icon name="external" />Preview App</a>} />
    <Card className="ka-code-card">
      <div className="ka-section-label" style={{ margin: "0 0 8px", justifyContent: "center" }}>Business code</div>
      {qr ? <img className="ka-qr" src={qr} alt={`${name} registration QR code`} /> : <p className="ka-loading">Generating QR code…</p>}
      <div className="ka-code">{code}</div>
      <div className="ka-linkbox"><code>{link || "Link unavailable"}</code><button type="button" className="ka-icon-btn" aria-label="Copy link" onClick={() => void copy(link, "Customer link")}><Icon name="copy" /></button></div>
      <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
        <button type="button" className="ka-btn" onClick={() => void copy(code, "Business code")}><Icon name="copy" />Copy Code</button>
        <button type="button" className="ka-btn is-primary" onClick={() => void share()}><Icon name="share" />Share</button>
        {qr && <a className="ka-btn" href={qr} download={`${o.business_slug}-qr.png`}><Icon name="arrowDown" />QR image</a>}
      </div>
      {notice && <p className="ka-sub" role="status">{notice}</p>}
    </Card>

    <Card title="Subscription status" action={<button type="button" className="ka-link" onClick={() => ctx.navigate("subscription")}>Manage <Icon name="external" /></button>}>
      <div className="ka-listrow" style={{ borderBottom: 0, paddingTop: 0 }}>
        <Chip icon="crown" tone="violet" />
        <div><strong>BrandSub subscription</strong><small><Icon name="clock" className="ka-inline" /> Expires {fmtDate(o.subscription_expires_at)}</small></div>
        <StatusPill status={o.subscription_status} />
      </div>
      <div className="ka-progress"><i style={{ width: `${used}%` }} /></div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, color: "var(--ka-muted)" }}><span>{used}% of period used</span><span>{daysLeft} days left</span></div>
    </Card>

    <Card title="Business information">
      <InfoRow label="Business name">{o.business_name}</InfoRow>
      <InfoRow label="App name">{name}</InfoRow>
      <InfoRow label="Business code"><span className="ka-mono">{code}</span></InfoRow>
      <InfoRow label="Owner email">{ctx.email || "Not available"}</InfoRow>
      <InfoRow label="Subscribed since">{fmtDate(o.subscription_started_at)}</InfoRow>
      <InfoRow label="KYC status"><Soon>Coming soon</Soon></InfoRow>
      <InfoRow label="Account status"><StatusPill status={o.business_status} /></InfoRow>
    </Card>

    <Card title="Android app link" subtitle="New installs from this Google Play link pick your business automatically.">
      <div className="ka-linkbox" style={{ marginTop: 0 }}><code>{play || "Unavailable"}</code><button type="button" className="ka-icon-btn" aria-label="Copy Play Store link" onClick={() => void copy(play, "Play Store link")}><Icon name="copy" /></button></div>
      <p className="ka-sub">Existing customer accounts keep the business they registered with.</p>
    </Card>
  </>;
}
