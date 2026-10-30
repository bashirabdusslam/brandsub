import { useEffect, useRef, useState } from "react";
import { parseProviderContacts, providerContactLinks } from "./providerContactDetails";
import type { ProviderContactDetails } from "./providerContactDetails";
import "./ProviderContacts.css";

function ContactIcon({ type }: { type: "store" | "whatsapp" | "phone" | "email" }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {type === "store" ? <><path d="M3 10v11h18V10M2 10l2-8h16l2 8M2 10c1 3 4 3 5 0 1 3 4 3 5 0 1 3 4 3 5 0 1 3 4 3 5 0"/><path d="M9 21v-7h6v7"/></> :
    type === "email" ? <><rect x="2" y="4" width="20" height="16" rx="3"/><path d="m3 6 9 7 9-7"/></> :
    type === "phone" ? <path d="M6 3H3v3c0 8 7 15 15 15h3v-4l-5-2-2 2a17 17 0 0 1-7-7l2-2-3-5Z"/> :
    <><path d="M21 11.5a9 9 0 0 1-13 8L2 21l1.5-6A9 9 0 1 1 21 11.5Z"/><path d="M8 7c0 5 3 8 8 8l1-2-3-1-1 1-2-2 1-1-1-3H8Z"/></>}
  </svg>;
}

export default function CustomerProviderContact({ businessId, businessName, load }: {
  businessId: string; businessName: string; load: () => Promise<unknown>;
}) {
  const [details, setDetails] = useState<ProviderContactDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const loader = useRef(load);
  loader.current = load;
  useEffect(() => {
    let cancelled = false;
    setLoading(true); setDetails(null); setError("");
    void (async () => {
      try {
        const parsed = parseProviderContacts(await loader.current(), businessId);
        if (!cancelled) setDetails(parsed);
      } catch {
        if (!cancelled) setError("Unable to load your provider’s contact details. Please retry.");
      } finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [businessId, retry]);
  const links = details ? providerContactLinks(details) : null;
  const rows = details && links ? [
    { type: "whatsapp" as const, title: "WhatsApp Support", value: details.whatsapp_number, href: links.whatsapp },
    { type: "phone" as const, title: "Call Provider", value: details.phone_number, href: links.phone },
    { type: "email" as const, title: "Email Support", value: details.support_email, href: links.email },
  ].filter(row => row.href && row.value) : [];
  return <section className="cd-card cd-account-menu cd-provider-contact" aria-label="My Provider">
    <h2><ContactIcon type="store"/> My Provider</h2>
    <div className="cd-account-row"><span className="cd-account-row-icon"><ContactIcon type="store"/></span><span><strong>{businessName}</strong><small>Your service provider</small></span></div>
    <div className="cd-account-row"><span className="cd-account-row-icon"><ContactIcon type="store"/></span><span><strong>{businessName}</strong><small>App name</small></span></div>
    {loading && <p className="cd-muted" role="status">Loading contact details…</p>}
    {rows.map(row => <a key={row.type} className="cd-account-row cd-contact-link" href={row.href!} {...(row.type === "whatsapp" ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
      <span className="cd-account-row-icon"><ContactIcon type={row.type}/></span><span><strong>{row.title}</strong><small>{row.value}</small></span><span aria-hidden="true">›</span>
    </a>)}
    {!loading && details && !rows.length && <p className="cd-muted">Your provider has not added contact details yet.</p>}
    {error && <p className="cd-muted" role="alert">{error}</p>}
    <div className="cd-account-row"><span className="cd-account-row-icon"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m12 2 3 6 7 1-5 5 1 8-6-4-6 4 1-8-5-5 7-1 3-6Z"/></svg></span><span><strong>Rate Provider</strong><small>Ratings are not available yet</small></span></div>
    <button className="cd-link cd-contact-refresh" type="button" disabled={loading} onClick={() => setRetry(value => value + 1)}>Refresh Contact Details</button>
  </section>;
}
