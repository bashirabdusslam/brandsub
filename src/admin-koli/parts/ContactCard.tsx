// Customer contact details, KoliData-style card. Same RPCs and validation as ProviderContactSettings.
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { supabase } from "../../lib/supabase";
import { normalizeContactEmail, normalizeContactPhone, parseProviderContacts } from "../../providerContactDetails";
import type { ProviderContactDetails } from "../../providerContactDetails";
import { Icon } from "../icons";
import { Alerts, Field, FormCard } from "../ui";

type Fields = { whatsapp: string; phone: string; email: string };
const empty: Fields = { whatsapp: "", phone: "", email: "" };
const fieldsFrom = (d: ProviderContactDetails): Fields => ({ whatsapp: d.whatsapp_number ?? "", phone: d.phone_number ?? "", email: d.support_email ?? "" });

export default function ContactCard({ businessId }: { businessId: string }) {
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
      } catch (cause) { if (generation.current === id) setError(cause instanceof Error ? cause.message : "Unable to load contact details."); }
      finally { if (generation.current === id) setLoading(false); }
    })();
    return () => { generation.current++; };
  }, [businessId, retry]);
  const dirty = (Object.keys(fields) as (keyof Fields)[]).some((k) => fields[k] !== saved[k]);
  const update = (k: keyof Fields, v: string) => { setFields((o) => ({ ...o, [k]: v })); setNotice(""); setError(""); };
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || !ready || !dirty) return;
    const id = generation.current;
    lock.current = true; setSaving(true); setError(""); setNotice("");
    try {
      const whatsapp = normalizeContactPhone(fields.whatsapp);
      const phone = normalizeContactPhone(fields.phone);
      const email = normalizeContactEmail(fields.email);
      const { data, error: rpcError } = await supabase.rpc("brandsub_owner_contacts_save", { p_business_id: businessId, p_whatsapp_number: whatsapp, p_phone_number: phone, p_support_email: email });
      if (rpcError) throw new Error("Contact details could not be saved. Check your connection and active business subscription, then retry.");
      if (!data || data.success !== true) throw new Error("Contact save was not confirmed. Reload contact details before trying again.");
      const parsed = parseProviderContacts(data, businessId);
      if (parsed.whatsapp_number !== whatsapp || parsed.phone_number !== phone || parsed.support_email !== email) throw new Error("Saved contact details do not match. Reload before trying again.");
      if (generation.current !== id) return;
      const values = fieldsFrom(parsed);
      setFields(values); setSaved(values);
      setNotice("Contact details saved. Customers can find them in Profile → My Provider.");
    } catch (cause) { if (generation.current === id) setError(cause instanceof Error ? cause.message : "Contact details could not be saved."); }
    finally { lock.current = false; if (generation.current === id) setSaving(false); }
  }
  return <FormCard icon="phone" tone="green" title="Customer contact details" subtitle="Shown to your customers in Profile → My Provider. All fields are optional."
    aside={!loading ? <button type="button" className="ka-icon-btn" aria-label="Reload contact details" disabled={saving} onClick={() => setRetry((v) => v + 1)}><Icon name="refresh" /></button> : undefined}>
    {loading && <p className="ka-loading" role="status">Loading contact details…</p>}
    {ready && <form onSubmit={(e) => { void submit(e); }}>
      <div className="ka-fields2">
        <Field label="WhatsApp number"><input className="ka-input" type="tel" inputMode="tel" autoComplete="tel" maxLength={80} value={fields.whatsapp} disabled={saving} placeholder="08012345678" onChange={(e) => update("whatsapp", e.target.value)} /></Field>
        <Field label="Support phone number"><input className="ka-input" type="tel" inputMode="tel" maxLength={80} value={fields.phone} disabled={saving} placeholder="08012345678" onChange={(e) => update("phone", e.target.value)} /></Field>
      </div>
      <Field label="Support email" hint="Clear a field and save to remove that contact method."><input className="ka-input" type="email" autoComplete="email" maxLength={254} value={fields.email} disabled={saving} placeholder="support@example.com" onChange={(e) => update("email", e.target.value)} /></Field>
      <div className="ka-actionrow"><button type="submit" className="ka-btn is-primary ka-push" disabled={saving || !dirty}><Icon name="check" />{saving ? "Saving…" : "Save contact details"}</button></div>
    </form>}
    {(error || notice) && <div style={{ marginTop: 14 }}><Alerts error={error} message={notice} /></div>}
  </FormCard>;
}
