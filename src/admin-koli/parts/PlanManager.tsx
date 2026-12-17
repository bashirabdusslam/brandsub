// Add & confirm data plans, KoliData-style. Same RPCs (get_brandsub_owner_data_plans, manage_brandsub_manual_data_plan,
// save_brandsub_data_plan_pricing), validation and messages as BusinessDataPlans; only the layout is new.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { supabase } from "../../lib/supabase";
import { Icon } from "../icons";
import { Alerts, Card, Chip, Empty, Field, MoreMenu, Note, Pill, Sheet, Switch } from "../ui";

type NetworkCode = "mtn" | "airtel" | "glo" | "9mobile";
type NetworkFilter = "all" | NetworkCode;
type ProviderCode = "mkkdata" | "smeplug";
type DataPlan = { id: string; provider_code: ProviderCode; provider_plan_id: string; network_code: NetworkCode; plan_name: string; plan_type: string; validity: string | null; provider_price: number | string | null; selling_price: number | string | null; is_enabled: boolean; provider_verified_at: string | null; manual_confirmed_at: string | null; catalog_source: "reference" | "manual" | "provider_sync" };
type PlanForm = { provider_code: ProviderCode; network_code: NetworkCode; provider_plan_id: string; plan_name: string; plan_type: string; validity: string; provider_price: string; selling_price: string };
type Draft = { selling_price: string; is_enabled: boolean };
const NETWORKS: { code: NetworkFilter; label: string }[] = [{ code: "all", label: "All networks" }, { code: "mtn", label: "MTN" }, { code: "airtel", label: "Airtel" }, { code: "glo", label: "Glo" }, { code: "9mobile", label: "9mobile" }];
const NETWORK_LABELS: Record<NetworkCode, string> = { mtn: "MTN", airtel: "Airtel", glo: "Glo", "9mobile": "9mobile" };
const blankForm = (provider: ProviderCode): PlanForm => ({ provider_code: provider, network_code: "mtn", provider_plan_id: "", plan_name: "", plan_type: "SME", validity: "1-month", provider_price: "", selling_price: "" });
const numberText = (v: string | number | null) => v === null ? "" : String(v);
function money(v: string | number | null) { if (v === null) return "Not available"; const a = Number(v); if (!Number.isFinite(a)) return "Not available"; return new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(a); }
function moneyInput(value: string): number | null { const c = value.trim(); if (!/^\d+(\.\d{1,2})?$/.test(c)) return null; const a = Number(c); if (!Number.isFinite(a) || a <= 0 || a > 9999999999.99) return null; return a; }
function responseConfirmed(data: unknown, action: string, planId?: string) {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Invalid response from the server.");
  const r = data as { success?: boolean; action?: string; plan_id?: string };
  if (r.success !== true || r.action !== action || (planId !== undefined && r.plan_id !== planId)) throw new Error("The server did not confirm the request.");
}

export default function PlanManager({ businessId, supplier }: { businessId: string; supplier: ProviderCode }) {
  const [plans, setPlans] = useState<DataPlan[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [network, setNetwork] = useState<NetworkFilter>("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<PlanForm>(() => blankForm(supplier));
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [acknowledged, setAcknowledged] = useState<Record<string, boolean>>({});

  const loadPlans = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const { data, error: rpcError } = await supabase.rpc("get_brandsub_owner_data_plans", { p_business_id: businessId });
      if (rpcError) throw rpcError;
      if (!Array.isArray(data)) throw new Error("Invalid data plans response.");
      const next = (data as unknown as DataPlan[]).filter((p) => p && typeof p.id === "string" && typeof p.plan_name === "string" && ["mtn", "airtel", "glo", "9mobile"].includes(p.network_code));
      const nd: Record<string, Draft> = {};
      for (const p of next) nd[p.id] = { selling_price: numberText(p.selling_price), is_enabled: p.is_enabled === true };
      setPlans(next); setDrafts(nd);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load data plans."); } finally { setLoading(false); }
  }, [businessId]);
  useEffect(() => { void loadPlans(); }, [loadPlans]);

  const mine = useMemo(() => plans.filter((p) => p.provider_code === supplier), [plans, supplier]);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mine.filter((p) => (network === "all" || p.network_code === network) && (!q || [p.plan_name, p.plan_type, p.provider_code, p.provider_plan_id, p.validity ?? ""].join(" ").toLowerCase().includes(q)));
  }, [mine, network, search]);
  const counts = { total: mine.length, verified: mine.filter((p) => p.provider_verified_at !== null).length, confirmed: mine.filter((p) => p.manual_confirmed_at !== null).length, enabled: mine.filter((p) => p.is_enabled).length };

  function startCreate() { setForm(blankForm(supplier)); setEditingId(null); setFormOpen(true); setError(""); setSuccess(""); setDeleteConfirmId(null); }
  function startEdit(p: DataPlan) {
    setForm({ provider_code: p.provider_code, network_code: p.network_code, provider_plan_id: p.provider_plan_id, plan_name: p.plan_name, plan_type: p.plan_type || "SME", validity: p.validity || "1-month", provider_price: numberText(p.provider_price), selling_price: numberText(p.selling_price) });
    setEditingId(p.id); setFormOpen(true); setError(""); setSuccess(""); setDeleteConfirmId(null);
  }
  const setField = <K extends keyof PlanForm>(k: K, v: PlanForm[K]) => setForm((f) => ({ ...f, [k]: v }));
  const [formError, setFormError] = useState("");

  async function saveForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || loading) return;
    const cost = moneyInput(form.provider_price), sell = moneyInput(form.selling_price);
    setFormError("");
    if (cost === null || sell === null) { setFormError("Enter valid provider and selling prices (up to two decimal places)."); return; }
    if (sell < cost) { setFormError("Selling price cannot be lower than provider cost."); return; }
    if (!form.provider_plan_id.trim() || !form.plan_name.trim() || !form.plan_type.trim() || !form.validity.trim()) { setFormError("Complete every plan field."); return; }
    setBusy(true); setError(""); setSuccess("");
    try {
      const action = editingId ? "update" : "create";
      const { data, error: rpcError } = await supabase.rpc("manage_brandsub_manual_data_plan", { p_business_id: businessId, p_action: action, p_plan_id: editingId, p_provider_code: form.provider_code, p_network_code: form.network_code, p_provider_plan_id: form.provider_plan_id.trim(), p_plan_name: form.plan_name.trim(), p_plan_type: form.plan_type.trim(), p_validity: form.validity.trim(), p_provider_price: cost, p_selling_price: sell });
      if (rpcError) throw rpcError;
      responseConfirmed(data, action);
      setFormOpen(false); setEditingId(null);
      await loadPlans();
      setSuccess(action === "create" ? "Data plan added successfully. Confirm the cost before enabling it." : "Data plan updated. Cost confirmation and enabled status have been reset.");
    } catch (e) { setFormError(e instanceof Error ? e.message : "Unable to save data plan."); } finally { setBusy(false); }
  }
  async function confirmCost(p: DataPlan) {
    if (busy || !acknowledged[p.id]) return;
    setBusy(true); setError(""); setSuccess("");
    try {
      const { data, error: rpcError } = await supabase.rpc("manage_brandsub_manual_data_plan", { p_business_id: businessId, p_action: "confirm", p_plan_id: p.id });
      if (rpcError) throw rpcError;
      responseConfirmed(data, "confirm", p.id);
      setAcknowledged((a) => ({ ...a, [p.id]: false }));
      await loadPlans();
      setSuccess(`${p.plan_name}: manual cost confirmation saved. You may now enable the plan.`);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to confirm plan cost."); } finally { setBusy(false); }
  }
  async function deletePlan(p: DataPlan) {
    if (busy || p.is_enabled) return;
    if (deleteConfirmId !== p.id) { setDeleteConfirmId(p.id); setError(""); setSuccess(""); return; }
    setBusy(true); setError(""); setSuccess("");
    try {
      const { data, error: rpcError } = await supabase.rpc("manage_brandsub_manual_data_plan", { p_business_id: businessId, p_action: "delete", p_plan_id: p.id });
      if (rpcError) throw rpcError;
      responseConfirmed(data, "delete", p.id);
      setDeleteConfirmId(null); await loadPlans(); setSuccess("Data plan deleted successfully.");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to delete data plan."); } finally { setBusy(false); }
  }
  const updateDraft = (id: string, c: Partial<Draft>) => { setDrafts((d) => ({ ...d, [id]: { ...d[id], ...c } })); setSuccess(""); };
  async function savePricing(p: DataPlan) {
    if (busy) return;
    const d = drafts[p.id]; if (!d) return;
    const sell = moneyInput(d.selling_price);
    if (sell === null) { setError("Enter a valid selling price with up to two decimal places."); return; }
    if (d.is_enabled && !(p.provider_verified_at || (p.catalog_source === "manual" && p.manual_confirmed_at))) { setError("Confirm the manual provider cost before enabling this plan."); return; }
    if (d.is_enabled && p.provider_price !== null && sell < Number(p.provider_price)) { setError("Selling price cannot be lower than provider cost."); return; }
    setBusy(true); setError(""); setSuccess("");
    try {
      const { data, error: rpcError } = await supabase.rpc("save_brandsub_data_plan_pricing", { p_business_id: businessId, p_plan_id: p.id, p_selling_price: sell, p_is_enabled: d.is_enabled });
      if (rpcError) throw rpcError;
      const r = data as unknown as { success?: boolean; plan_id?: string } | null;
      if (r?.success !== true || r.plan_id !== p.id) throw new Error("The server did not confirm the pricing update.");
      await loadPlans(); setSuccess(`${p.plan_name}: pricing and status saved successfully.`);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to save pricing."); } finally { setBusy(false); }
  }
  const fcost = moneyInput(form.provider_price), fsell = moneyInput(form.selling_price);

  return <>
    <div className="ka-grid g4 ka-minis">
      {([["Total plans", counts.total, "signal", "indigo"], ["Provider verified", counts.verified, "shield", "green"], ["Manually confirmed", counts.confirmed, "check", "blue"], ["Shown to customers", counts.enabled, "eye", "violet"]] as const).map(([l, v, i, t]) =>
        <div className="ka-card ka-mini" key={l}><Chip icon={i} tone={t} /><div><b>{loading ? "…" : v}</b><span>{l}</span></div></div>)}
    </div>
    <Note tone="amber" icon="info">Plans are kept by hand. Check each plan ID and cost in your supplier account before you show it — this is not live verification by the supplier.</Note>
    <Alerts error={error} message={success} />
    <div className="ka-toolbar ka-plantools">
      <label className="ka-search"><Icon name="search" /><input className="ka-input" type="search" placeholder="Search plan, ID or type…" value={search} onChange={(e) => setSearch(e.target.value)} /></label>
      <button type="button" className="ka-icon-btn" aria-label="Refresh plans" disabled={loading || busy} onClick={() => void loadPlans()}><Icon name="refresh" /></button>
      <button type="button" className="ka-btn is-primary" disabled={busy || loading} onClick={startCreate}><Icon name="plus" />Add plan</button>
    </div>
    <div className="ka-pilltabs ka-pilltabs-sm" role="tablist" aria-label="Network">{NETWORKS.map((n) => <button key={n.code} type="button" role="tab" aria-selected={network === n.code} className={network === n.code ? "is-on" : ""} onClick={() => setNetwork(n.code)}>{n.label}{n.code !== "all" && <em>{mine.filter((p) => p.network_code === n.code).length}</em>}</button>)}</div>

    {loading ? <p className="ka-loading">Loading data plans…</p>
      : mine.length === 0 ? <Card><Empty icon="signal" tone="indigo" title="No data plans yet" text="Add your first plan to start selling data."><button type="button" className="ka-btn is-primary" style={{ marginTop: 14 }} onClick={startCreate}><Icon name="plus" />Add plan</button></Empty></Card>
      : filtered.length === 0 ? <Card><Empty icon="search" title="No matching plans" text="Try another network or search term." /></Card>
      : <div className="ka-plangrid">{filtered.map((p) => {
        const d = drafts[p.id] ?? { selling_price: numberText(p.selling_price), is_enabled: p.is_enabled };
        const canEnable = p.provider_verified_at !== null || (p.catalog_source === "manual" && p.manual_confirmed_at !== null);
        const changed = d.selling_price !== numberText(p.selling_price) || d.is_enabled !== p.is_enabled;
        const cost = p.provider_price === null ? null : Number(p.provider_price);
        const sell = Number(d.selling_price);
        const profit = cost !== null && Number.isFinite(sell) ? sell - cost : null;
        return <article key={p.id} className={`ka-mitem ka-planitem${d.is_enabled ? "" : " is-off"}`}>
          <div className="ka-mitem-top">
            <span className={`ka-net n-${p.network_code}`}>{NETWORK_LABELS[p.network_code]}</span>
            <div><strong>{p.plan_name}</strong><small>{p.plan_type}{p.validity ? ` · ${p.validity}` : ""}</small></div>
            <Pill tone={canEnable ? "green" : "amber"}>{p.provider_verified_at ? "Verified" : p.manual_confirmed_at ? "Confirmed" : "Not confirmed"}</Pill>
            <MoreMenu label={`Options for ${p.plan_name}`} items={[
              { text: "Edit plan details", icon: "edit", disabled: busy, onClick: () => startEdit(p) },
              { text: p.is_enabled ? "Hide the plan to delete it" : "Delete plan", icon: "trash", danger: true, disabled: busy || p.is_enabled, onClick: () => void deletePlan(p) },
            ]} />
          </div>
          <div className="ka-mitem-meta"><span>Plan ID <b>{p.provider_plan_id}</b></span><span>Cost <b>{money(p.provider_price)}</b></span><span>Source <b>{p.catalog_source === "manual" ? "Manual" : p.catalog_source === "provider_sync" ? "Provider sync" : "Reference"}</b></span></div>
          {p.catalog_source === "manual" && !canEnable && <div className="ka-confirmcost">
            <label className="ka-check" style={{ margin: 0, background: "#fff" }}><input type="checkbox" checked={Boolean(acknowledged[p.id])} disabled={busy} onChange={(e) => setAcknowledged((a) => ({ ...a, [p.id]: e.target.checked }))} /><span>I checked the plan ID and cost against my supplier account.</span></label>
            <button type="button" className="ka-btn is-primary is-block" disabled={busy || !acknowledged[p.id]} onClick={() => void confirmCost(p)}><Icon name="check" />Confirm cost</button>
          </div>}
          <div className="ka-planedit">
            <label className="ka-planedit-price"><span>Selling price (₦)</span><input className="ka-input" type="number" min="0.01" step="0.01" inputMode="decimal" value={d.selling_price} disabled={busy} onChange={(e) => updateDraft(p.id, { selling_price: e.target.value })} /></label>
            <div className="ka-planedit-profit"><span>Profit</span><b className={profit === null ? "" : profit >= 0 ? "ka-profit" : "ka-neg"}>{profit === null ? "—" : `${profit >= 0 ? "+" : "−"}₦${Math.abs(profit).toLocaleString("en-NG", { maximumFractionDigits: 2 })}`}</b></div>
            <div className="ka-planedit-show"><span>{d.is_enabled ? "Shown" : "Hidden"}</span><Switch label={`Show ${p.plan_name} to customers`} on={d.is_enabled} disabled={busy || (!canEnable && !d.is_enabled)} onChange={(v) => updateDraft(p.id, { is_enabled: v })} /></div>
          </div>
          {changed && <div className="ka-mitem-foot"><button type="button" className="ka-btn is-primary" disabled={busy} onClick={() => void savePricing(p)}>{busy ? "Processing…" : "Save price & status"}</button><button type="button" className="ka-btn" disabled={busy} onClick={() => updateDraft(p.id, { selling_price: numberText(p.selling_price), is_enabled: p.is_enabled })}>Undo</button></div>}
          {deleteConfirmId === p.id && <div className="ka-confirm" role="alert"><strong>Delete {p.plan_name}?</strong><p>This permanently deletes the plan.</p>
            <div className="ka-actionrow" style={{ marginTop: 10 }}><button type="button" className="ka-btn is-danger" disabled={busy} onClick={() => void deletePlan(p)}><Icon name="trash" />Confirm delete</button><button type="button" className="ka-btn" disabled={busy} onClick={() => setDeleteConfirmId(null)}>Cancel</button></div></div>}
        </article>;
      })}</div>}

    <Sheet open={formOpen} onClose={() => { if (!busy) { setFormOpen(false); setEditingId(null); setFormError(""); } }}>
      <form onSubmit={(e) => void saveForm(e)}>
        <div className="ka-sheet-head"><Chip icon={editingId ? "edit" : "plus"} tone="indigo" /><div><h2>{editingId ? "Edit data plan" : "Add data plan"}</h2><p className="ka-sub" style={{ margin: 0 }}>New or edited plans start hidden and need a fresh cost confirmation.</p></div></div>
        <div className="ka-formsec"><h3>Plan details</h3>
          <div className="ka-fields2">
            <Field label="Supplier"><select className="ka-input" value={form.provider_code} disabled={busy} onChange={(e) => setField("provider_code", e.target.value as ProviderCode)}><option value="mkkdata">MKKdata</option><option value="smeplug">SMEPlug</option></select></Field>
            <Field label="Network"><select className="ka-input" value={form.network_code} disabled={busy} onChange={(e) => setField("network_code", e.target.value as NetworkCode)}><option value="mtn">MTN</option><option value="airtel">Airtel</option><option value="glo">Glo</option><option value="9mobile">9mobile</option></select></Field>
            <Field label="Supplier plan ID"><input className="ka-input" value={form.provider_plan_id} maxLength={120} placeholder="e.g. 19" required disabled={busy} onChange={(e) => setField("provider_plan_id", e.target.value)} /></Field>
            <Field label="Plan name / size"><input className="ka-input" value={form.plan_name} maxLength={160} placeholder="e.g. 1GB" required disabled={busy} onChange={(e) => setField("plan_name", e.target.value)} /></Field>
            <Field label="Plan type"><input className="ka-input" value={form.plan_type} maxLength={80} placeholder="e.g. SME or GIFTING" required disabled={busy} onChange={(e) => setField("plan_type", e.target.value)} /></Field>
            <Field label="Validity"><input className="ka-input" value={form.validity} maxLength={80} placeholder="e.g. 1-week" required disabled={busy} onChange={(e) => setField("validity", e.target.value)} /></Field>
          </div>
        </div>
        <div className="ka-formsec"><h3>Price</h3>
          <div className="ka-fields2">
            <Field label="Supplier cost (₦)"><input className="ka-input" type="number" min="0.01" max="9999999999.99" step="0.01" inputMode="decimal" value={form.provider_price} required disabled={busy} placeholder="e.g. 370" onChange={(e) => setField("provider_price", e.target.value)} /></Field>
            <Field label="Selling price (₦)" hint={fcost !== null && fsell !== null ? <span className={fsell - fcost >= 0 ? "ka-ok" : "ka-neg"}>Profit {fsell - fcost >= 0 ? "+" : "−"}₦{Math.abs(fsell - fcost).toLocaleString("en-NG", { maximumFractionDigits: 2 })} per sale</span> : undefined}><input className="ka-input" type="number" min="0.01" max="9999999999.99" step="0.01" inputMode="decimal" value={form.selling_price} required disabled={busy} placeholder="e.g. 420" onChange={(e) => setField("selling_price", e.target.value)} /></Field>
          </div>
        </div>
        <Alerts error={formError} />
        <div className="ka-sheet-actions">
          <button type="button" className="ka-btn" disabled={busy} onClick={() => { setFormOpen(false); setEditingId(null); setFormError(""); }}>Cancel</button>
          <button type="submit" className="ka-btn is-primary" disabled={busy}><Icon name="check" />{busy ? "Saving…" : editingId ? "Update plan" : "Add plan"}</button>
        </div>
      </form>
    </Sheet>
  </>;
}
