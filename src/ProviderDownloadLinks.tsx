import { useState } from "react";
import { providerPlayStoreLink } from "./buildProviderPlayStoreLink";

export default function ProviderDownloadLinks({ businessSlug }: { businessSlug: string }) {
  const [notice, setNotice] = useState("");
  let link = "";
  try { link = providerPlayStoreLink(businessSlug); } catch { /* Invalid business slug. */ }
  if (!link) return <p role="alert">The provider download link is unavailable.</p>;
  async function copy() {
    try { await navigator.clipboard.writeText(link); setNotice("Play Store link copied."); }
    catch { setNotice("Select and copy the link above."); }
  }
  return <div>
    <label htmlFor="bo-provider-play-link">Android download link (Google Play)</label>
    <input id="bo-provider-play-link" readOnly value={link} onFocus={event => event.target.select()}/>
    <div className="bo-link-actions"><button type="button" className="bo-branding-save" onClick={() => void copy()}>Copy Play Store Link</button></div>
    <p className="bo-setup-note">Use this link once BrandSub is available on Google Play. New installations through it will select this provider during registration. Existing customer accounts keep their registered provider.</p>
    {notice && <p role="status">{notice}</p>}
  </div>;
}

