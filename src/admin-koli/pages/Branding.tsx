import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import type { AdminCtx, Branding } from "../ctx";
import { Icon } from "../icons";
import { Alerts, Card, Chip, Field, FormCard, PageHeader, SaveBar, Soon, Switch } from "../ui";
import { errText, useRpc } from "../data";
import type { Service } from "../data";
import LogoCard from "../parts/LogoCard";
import ThemeCard from "../parts/ThemeCard";
import ContactCard from "../parts/ContactCard";

const HEX = /^#[0-9A-Fa-f]{6}$/;
const SERVICES: { code: string; name: string; text: string; icon: string }[] = [
  { code: "data", name: "Data bundles", text: "MTN, Airtel, Glo and 9mobile data", icon: "signal" },
  { code: "airtime", name: "Airtime", text: "Mobile airtime top-up", icon: "phone" },
  { code: "cable", name: "Cable TV", text: "TV subscription payments", icon: "tv" },
  { code: "electricity", name: "Electricity", text: "Prepaid and postpaid bills", icon: "bolt" },
];

export default function BrandingPage({ ctx }: { ctx: AdminCtx }) {
  const [form, setForm] = useState<Branding | null>(ctx.branding);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => { if (!form && ctx.branding) setForm(ctx.branding); }, [ctx.branding, form]);
  const services = useRpc<Service[]>("get_brandsub_business_services", { p_business_id: ctx.businessId });
  const [svc, setSvc] = useState<Record<string, boolean>>({});
  const [svcBusy, setSvcBusy] = useState("");
  const [svcErr, setSvcErr] = useState("");
  useEffect(() => { if (Array.isArray(services.data)) setSvc(Object.fromEntries(services.data.map((s) => [s.service_code, s.is_enabled]))); }, [services.data]);

  function set<K extends keyof Branding>(k: K, v: string) { setForm((f) => f ? { ...f, [k]: v } : f); setMsg(""); }
  const dirty = !!form && !!ctx.branding && (["display_name", "tagline", "primary_color", "secondary_color"] as const).some((k) => form[k] !== ctx.branding![k]);
  async function save() {
    if (!form || saving) return;
    setErr(""); setMsg("");
    const name = form.display_name.trim(), tag = form.tagline.trim(), p = form.primary_color.toUpperCase(), s = form.secondary_color.toUpperCase();
    if (name.length < 3 || name.length > 80) { setErr("App name must be between 3 and 80 characters."); return; }
    if (tag.length > 160) { setErr("Tagline cannot exceed 160 characters."); return; }
    if (!HEX.test(p) || !HEX.test(s)) { setErr("Colours must be 6-digit HEX codes, like #4248ED."); return; }
    setSaving(true); ctx.setBusy(true);
    try {
      const { data, error } = await supabase.rpc("save_brandsub_owner_branding", { p_business_id: ctx.businessId, p_display_name: name, p_tagline: tag, p_primary_color: p, p_secondary_color: s });
      if (error) throw error;
      if (!data || (data as Branding).business_id !== ctx.businessId) throw new Error("Invalid branding save response.");
      setForm(data as Branding); setMsg("Branding saved."); ctx.reloadBranding();
    } catch (e) { setErr(errText(e)); } finally { setSaving(false); ctx.setBusy(false); }
  }
  async function toggle(code: string, on: boolean) {
    if (svcBusy) return;
    setSvcBusy(code); setSvcErr("");
    try {
      const { data, error } = await supabase.rpc("save_brandsub_business_service", { p_business_id: ctx.businessId, p_service_code: code, p_is_enabled: on });
      if (error) throw error;
      if ((data as { success?: boolean })?.success !== true) throw new Error("The change was not confirmed.");
      setSvc((v) => ({ ...v, [code]: on }));
    } catch (e) { setSvcErr(errText(e)); } finally { setSvcBusy(""); }
  }
  const color = (k: "primary_color" | "secondary_color", label: string) => {
    const v = form?.[k] ?? "";
    return <Field label={label}>
      <div className="ka-color"><input type="color" aria-label={`${label} picker`} value={HEX.test(v) ? v : "#4248ED"} onChange={(e) => set(k, e.target.value.toUpperCase())} /><input className="ka-input ka-mono" aria-label={`${label} HEX code`} value={v} maxLength={7} onChange={(e) => set(k, e.target.value)} /></div>
      <div className="ka-swatch" style={{ background: HEX.test(v) ? v : "#e2e8f0" }} />
    </Field>;
  };
  const saveBtn = <button type="button" className="ka-btn is-primary" disabled={!form || saving} onClick={() => void save()}><Icon name="check" />{saving ? "Saving…" : "Save changes"}</button>;

  return <>
    <PageHeader title="Branding" subtitle="Customize how your app looks to customers" actions={<span className="ka-hide-m">{saveBtn}</span>} />
    <Alerts error={err} message={msg} />
    {!form && <p className="ka-loading">Loading branding…</p>}
    {form && <>
      <FormCard icon="store" title="App name" subtitle="The name and tagline customers see in your app.">
        <Field label="App name" counter={`${form.display_name.length}/80`}><input className="ka-input" value={form.display_name} maxLength={80} onChange={(e) => set("display_name", e.target.value)} /></Field>
        <Field label="Tagline" counter={`${form.tagline.length}/160`}><input className="ka-input" value={form.tagline} maxLength={160} placeholder="Fast and reliable data and airtime" onChange={(e) => set("tagline", e.target.value)} /></Field>
      </FormCard>
      <FormCard icon="palette" tone="violet" title="Brand colours" subtitle="Used for buttons, headers and highlights in your app.">
        <div className="ka-grid g3 ka-colors">
          {color("primary_color", "Primary colour")}
          {color("secondary_color", "Secondary colour")}
          <Field label={<>Accent colour <Soon /></>}>
            <div className="ka-color" style={{ opacity: .6 }}><input type="color" disabled value="#4760FF" aria-label="Accent colour (coming soon)" /><input className="ka-input ka-mono" disabled value="#4760FF" aria-label="Accent colour HEX code" /></div>
            <div className="ka-swatch" style={{ background: "#4760FF", opacity: .6 }} />
          </Field>
        </div>
      </FormCard>
    </>}
    <div className="ka-grid g2 ka-media" style={{ marginTop: 16, alignItems: "stretch" }}>
      <LogoCard businessId={ctx.businessId} initial={form?.display_name || ctx.overview?.business_name} />
      <FormCard icon="image" tone="slate" title="Splash image" subtitle="Shown while your app opens." aside={<Soon />}>
        <div className="ka-upload"><div className="ka-upload-preview"><Icon name="image" /></div><div><button type="button" className="ka-btn is-block" disabled><Icon name="upload" />Choose splash image</button><small>Custom splash images are coming soon. Your logo is used for now.</small></div></div>
      </FormCard>
    </div>
    <Card title="Services" subtitle="Choose which services your customers can see" className="ka-fcard">
      <Alerts error={svcErr || services.error} />
      {SERVICES.map((s) => <div className="ka-listrow" key={s.code}>
        <Chip icon={s.icon} tone={svc[s.code] ? "indigo" : "slate"} /><div><strong>{s.name}</strong><small>{s.text}</small></div>
        <Switch label={s.name} on={!!svc[s.code]} disabled={services.loading || !!svcBusy} onChange={(v) => void toggle(s.code, v)} />
      </div>)}
      <div className="ka-listrow" style={{ opacity: .6 }}><Chip icon="gift" tone="slate" /><div><strong>Referral</strong><small>Reward customers who invite friends</small></div><Soon /></div>
      <p className="ka-sub">Data and airtime also need a connected supplier and priced plans. Set those up in VTU &amp; Pricing.</p>
    </Card>
    {form && <div style={{ marginTop: 16 }}><ThemeCard businessId={ctx.businessId} primaryColor={HEX.test(form.primary_color) ? form.primary_color : "#2563EB"} secondaryColor={HEX.test(form.secondary_color) ? form.secondary_color : "#0F172A"} /></div>}
    <div style={{ marginTop: 16 }}><ContactCard businessId={ctx.businessId} /></div>
    {form && <SaveBar note={dirty ? "You have unsaved changes to your app name or colours." : "App name and colours are saved."}>{saveBtn}</SaveBar>}
  </>;
}
