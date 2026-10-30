import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { supabase } from "./lib/supabase";
import { normalizeContactEmail, normalizeContactPhone, parseProviderContacts } from "./providerContactDetails";
import type { ProviderContactDetails } from "./providerContactDetails";
import "./ProviderContacts.css";

type Fields = { whatsapp: string; phone: string; email: string };
const empty: Fields = { whatsapp: "", phone: "", email: "" };
function fieldsFrom(data: ProviderContactDetails): Fields {
  return { whatsapp: data.whatsapp_number ?? "", phone: data.phone_number ?? "", email: data.support_email ?? "" };
}

export default function ProviderContactSettings({ businessId }: { businessId: string }) {
  const [fields, setFields] = useState<Fields>(empty);
  const [saved, setSaved] = useState<Fields>(empty);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  const generation = useRef(0);
  const lock = useRef(false);
  useEffect(() => {
    const id = ++generation.current;
    setReady(false); setLoading(true); setError(""); setNotice("");
    void (async () => {
      try {
        const { data, error: rpcError } = await supabase.rpc("brandsub_owner_contacts_get", { p_business_id: businessId });
        if (rpcError) throw new Error("Unable to load contact details. Check that the contact SQL has been installed and your subscription is active.");
        const parsed = fieldsFrom(parseProviderContacts(data, businessId));
        if (generation.current !== id) return;
        setFields(parsed); setSaved(parsed); setReady(true);
      } catch (cause) {
        if (generation.current === id) setError(cause instanceof Error ? cause.message : "Unable to load contact details.");
      } finally { if (generation.current === id) setLoading(false); }
    })();
    return () => { generation.current++; };
  }, [businessId, retry]);
  const dirty = Object.keys(fields).some(field => fields[field as keyof Fields] !== saved[field as keyof Fields]);
  function update(field: keyof Fields, value: string) {
    setFields(old => ({ ...old, [field]: value })); setNotice(""); setError("");
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || !ready || !dirty) return;
    const id = generation.current;
    lock.current = true; setSaving(true); setError(""); setNotice("");
    try {
      const whatsapp = normalizeContactPhone(fields.whatsapp);
      const phone = normalizeContactPhone(fields.phone);
      const email = normalizeContactEmail(fields.email);
      const { data, error: rpcError } = await supabase.rpc("brandsub_owner_contacts_save", {
        p_business_id: businessId, p_whatsapp_number: whatsapp, p_phone_number: phone, p_support_email: email,
      });
      if (rpcError) throw new Error("Contact details could not be saved. Check your connection and active business subscription, then retry.");
      if (!data || data.success !== true) throw new Error("Contact save was not confirmed. Reload contact details before trying again.");
      const parsed = parseProviderContacts(data, businessId);
      if (parsed.whatsapp_number !== whatsapp || parsed.phone_number !== phone || parsed.support_email !== email) {
        throw new Error("Saved contact details do not match. Reload before trying again.");
      }
      if (generation.current !== id) return;
      const values = fieldsFrom(parsed);
      setFields(values); setSaved(values);
      setNotice("Contact details saved. Customers can find them in Profile → My Provider.");
    } catch (cause) {
      if (generation.current === id) setError(cause instanceof Error ? cause.message : "Contact details could not be saved.");
    } finally {
      lock.current = false;
      if (generation.current === id) setSaving(false);
    }
  }
  return <section className="bo-panel bo-contact-settings" aria-labelledby="bo-contact-title">
    <h2 id="bo-contact-title">Customer Contact Details</h2>
    <p className="bo-description">Choose how your customers can contact you from My Provider. These details are visible to your customers.</p>
    {loading && <p role="status">Loading contact details…</p>}
    {ready && <form className="bo-contact-form" onSubmit={event => { void submit(event); }}>
      <label htmlFor="bo-contact-whatsapp">WhatsApp Number</label>
      <input id="bo-contact-whatsapp" type="tel" inputMode="tel" autoComplete="tel" maxLength={80} value={fields.whatsapp} disabled={saving} placeholder="08012345678 or +2348012345678" onChange={event => update("whatsapp", event.target.value)}/>
      <label htmlFor="bo-contact-phone">Support Phone Number</label>
      <input id="bo-contact-phone" type="tel" inputMode="tel" maxLength={80} value={fields.phone} disabled={saving} placeholder="08012345678 or +2348012345678" onChange={event => update("phone", event.target.value)}/>
      <label htmlFor="bo-contact-email">Support Email</label>
      <input id="bo-contact-email" type="email" autoComplete="email" maxLength={254} value={fields.email} disabled={saving} placeholder="support@example.com" onChange={event => update("email", event.target.value)}/>
      <p className="bo-description">Fields are optional. Clear a field and save to remove that contact method.</p>
      <button className="bo-branding-save" type="submit" disabled={saving || !dirty}>{saving ? "Saving…" : "Save Contact Details"}</button>
    </form>}
    {error && <p className="bo-error" role="alert">{error}</p>}
    {notice && <p className="bo-branding-success" role="status">{notice}</p>}
    {!loading && <button className="bo-refresh" type="button" disabled={saving} onClick={() => setRetry(value => value + 1)}>Reload Contact Details</button>}
  </section>;
}
