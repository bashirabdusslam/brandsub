import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase";
import type { AdminCtx } from "../ctx";
import { Icon } from "../icons";
import { Card, Chip, Empty, Note, PageHeader, Pill, Segmented, Soon, StatusPill, Tabs } from "../ui";
import { errText, fmtDate, nairaNum, networkName, supplierName, useRpc } from "../data";
import type { Connection, Plan, Route } from "../data";
import BusinessProviders from "../../BusinessProviders";
import BusinessDataPlans from "../../BusinessDataPlans";
import ProviderAirtimeSettings from "../../ProviderAirtimeSettings";
import ProviderDataReadiness from "../../ProviderDataReadiness";

type Top = "overview" | "sim" | "mkkdata" | "smeplug";
type Sub = "connection" | "pricing" | "fees";
const SUPPLIERS = [
  { code: "mkkdata", name: "MKK Data API", short: "MKK Data", note: "Covers MTN, Airtel, Glo and 9mobile data and airtime. Your MKK Data wallet is debited for each sale." },
  { code: "smeplug", name: "SMEPlug API", short: "SMEPlug", note: "An alternative data supplier. Choose it for a service in the routes below once it is connected and tested." },
] as const;

export default function Vtu({ ctx }: { ctx: AdminCtx }) {
  const [top, setTop] = useState<Top>("overview");
  const [sub, setSub] = useState<Sub>("connection");
  const args = { p_business_id: ctx.businessId };
  const routes = useRpc<Route[]>("get_brandsub_provider_routes", args);
  const conns = useRpc<Connection[]>("get_brandsub_provider_connections", args);
  const conn = (code: string) => (conns.data ?? []).find((c) => c.provider_code === code);
  const connected = (code: string) => { const c = conn(code); return !!c?.has_credentials && c.connection_status === "connected"; };
  const dataRoute = (routes.data ?? []).find((r) => r.service_code === "data")?.provider_code ?? null;
  const usedBy = (code: string) => (routes.data ?? []).filter((r) => r.provider_code === code).map((r) => r.service_code);
  const svcName = (s: string) => ({ data: "Data", airtime: "Airtime", cable: "Cable TV", electricity: "Electricity" } as Record<string, string>)[s] ?? s;

  return <>
    <PageHeader title="VTU & Pricing" subtitle="Manage your supplier connections and set your customer selling prices — all in one place." />
    <Tabs variant="pill" value={top} onChange={(v) => { setTop(v); setSub("connection"); }} options={[["overview", "Overview"], ["sim", "SIM Hosting"], ["mkkdata", "MKK Data API"], ["smeplug", "SMEPlug API"]] as const} />

    {top === "overview" && <>
      <section className="ka-hero ka-hero-dark">
        <span className="ka-chip"><Icon name="route" /></span>
        <div className="ka-eyebrow">Currently routing data through</div>
        <h2>{routes.loading ? "…" : dataRoute ? supplierName(dataRoute) : "No supplier yet"}</h2>
        <p style={{ marginBottom: 0 }}>{dataRoute ? `Customer data purchases go through your ${supplierName(dataRoute)} account${connected(dataRoute) ? "." : " — connect and test it to start selling."}` : "Choose a supplier for each service in its Connection tab."}</p>
      </section>
      {(routes.error || conns.error) && <p className="ka-error">{routes.error || conns.error}</p>}
      <Card title="Routing priority" subtitle="Which supplier handles each sale">
        <button type="button" className="ka-prio" onClick={() => setTop("sim")}>
          <span className="ka-prio-n">1</span>
          <div><strong>SIM Hosting <Soon /></strong><small>MTN data through your own SIM cards · MTN Data Gifting</small></div><Icon name="chevR" />
        </button>
        {SUPPLIERS.map((s, i) => { const c = conn(s.code); const used = usedBy(s.code); return <button key={s.code} type="button" className="ka-prio" onClick={() => setTop(s.code)}>
          <span className="ka-prio-n">{i + 2}</span>
          <div><strong>{s.name} {connected(s.code) ? <Pill tone="green">Active</Pill> : c?.has_credentials ? <Pill tone="amber">{c.connection_status === "failed" ? "Failed" : "Not tested"}</Pill> : <Pill>Not connected</Pill>}</strong>
            <small>{used.length ? `Handles: ${used.map(svcName).join(", ")}` : "Not assigned to any service"}{c?.last_tested_at ? ` · tested ${fmtDate(c.last_tested_at)}` : ""}</small></div><Icon name="chevR" />
        </button>; })}
        <div className="ka-prio" style={{ cursor: "default", opacity: .65 }}>
          <span className="ka-prio-n">4</span>
          <div><strong>BrandSub default supplier <Soon /></strong><small>Platform fallback when your own supplier is not set</small></div>
        </div>
      </Card>
      <Note tone="amber" icon="info"><b>How routing works today:</b> each service (data, airtime, cable, electricity) uses the one supplier you choose for it. Automatic fallback between suppliers is not available yet.</Note>
    </>}

    {top === "sim" && <Card>
      <div className="ka-card-head"><div><h2>SIM Hosting</h2><p>Sell MTN data straight from your own SIM cards.</p></div><button type="button" className="ka-btn is-primary" disabled>+ Add SIM</button></div>
      <Tabs value={"sims" as string} onChange={() => {}} options={[["sims", "SIM Cards", "sim"], ["mtn", "MTN Pricing", "signal"], ["fees", "Platform Fees", "receipt"]] as const} />
      <Empty icon="sim" tone="indigo" title="MTN Data Gifting is coming" text="Soon you will be able to add your MTN SIMs here and sell gifting data from them at your own price. Nothing to set up yet." />
    </Card>}

    {(top === "mkkdata" || top === "smeplug") && (() => { const s = SUPPLIERS.find((x) => x.code === top)!; const c = conn(s.code); return <>
      <Tabs value={sub} onChange={setSub} options={[["connection", "API Connection", "key"], ["pricing", "Plan Pricing", "wallet"], ["fees", "Fees & Limits", "receipt"]] as const} />
      {sub === "connection" && <>
        <Note icon="info"><b>How {s.short} works:</b> {s.note}</Note>
        <Card>
          <div className="ka-listrow" style={{ border: 0, padding: 0 }}>
            <Chip icon="plug" tone={connected(s.code) ? "green" : "slate"} />
            <div><strong>{connected(s.code) ? `${s.short} connected` : c?.has_credentials ? `${s.short} saved, not verified` : `${s.short} not connected`}</strong>
              <small>{c?.last_tested_at ? `Last tested ${fmtDate(c.last_tested_at, true)}` : "Save your API key below, then run the connection test."}</small></div>
            <StatusPill status={connected(s.code) ? "active" : c?.connection_status === "failed" ? "failed" : "inactive"} label={connected(s.code) ? "Active" : c?.connection_status === "failed" ? "Failed" : "Inactive"} />
          </div>
        </Card>
        <div className="ka-section-label">Credentials and service routes</div>
        <div className="ka-embed"><BusinessProviders businessId={ctx.businessId} /></div>
      </>}
      {sub === "pricing" && <PlanPricing businessId={ctx.businessId} supplier={s.code} />}
      {sub === "fees" && <>
        <Card title="Platform fees" subtitle="Per-transaction fees charged by BrandSub">
          <Empty icon="receipt" title="No per-sale platform fee" text="Fee settings will appear here when BrandSub adds them." />
        </Card>
        <div className="ka-section-label">Data sales switch</div>
        <div className="ka-embed"><ProviderDataReadiness businessId={ctx.businessId} /></div>
        <div className="ka-section-label">Airtime limits</div>
        <div className="ka-embed"><ProviderAirtimeSettings businessId={ctx.businessId} /></div>
      </>}
    </>; })()}
  </>;
}

function PlanPricing({ businessId, supplier }: { businessId: string; supplier: string }) {
  const plans = useRpc<Plan[]>("get_brandsub_owner_data_plans", { p_business_id: businessId });
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState<"data" | "manage">("data");
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [local, setLocal] = useState<Plan[] | null>(null);
  useEffect(() => { if (Array.isArray(plans.data)) setLocal(plans.data); }, [plans.data]);
  const mine = useMemo(() => (local ?? []).filter((p) => p.provider_code === supplier && (!search || `${p.plan_name} ${p.network_code} ${p.plan_type ?? ""}`.toLowerCase().includes(search.toLowerCase()))), [local, supplier, search]);
  const groups = ["mtn", "airtel", "glo", "9mobile"].map((n) => ({ n, rows: mine.filter((p) => String(p.network_code).toLowerCase() === n) })).filter((g) => g.rows.length);
  const confirmed = (p: Plan) => !!p.provider_verified_at || (p.catalog_source === "manual" && !!p.manual_confirmed_at);

  async function save(p: Plan, enabled: boolean, priceText?: string) {
    if (busy) return;
    const price = Number(priceText ?? p.selling_price);
    setErr(""); setMsg("");
    if (!Number.isFinite(price) || price <= 0) { setErr(`Enter a valid selling price for ${p.plan_name}.`); return; }
    if (enabled && !confirmed(p)) { setErr(`${p.plan_name}: confirm the supplier cost in "Add & confirm plans" before showing it.`); return; }
    if (enabled && Number(p.provider_price) > price) { setErr(`${p.plan_name}: selling price cannot be below cost.`); return; }
    setBusy(p.id);
    try {
      const { data, error } = await supabase.rpc("save_brandsub_data_plan_pricing", { p_business_id: businessId, p_plan_id: p.id, p_selling_price: price, p_is_enabled: enabled });
      if (error) throw error;
      if ((data as { success?: boolean })?.success !== true) throw new Error("The change was not confirmed.");
      setLocal((l) => (l ?? []).map((x) => x.id === p.id ? { ...x, selling_price: price, is_enabled: enabled } : x));
      setDraft((d) => { const n = { ...d }; delete n[p.id]; return n; });
      setMsg(`${p.plan_name} saved.`);
    } catch (e) { setErr(errText(e)); } finally { setBusy(""); }
  }

  return <>
    <div className="ka-toolbar">
      <Segmented label="Pricing view" value={mode} onChange={setMode} options={[["data", "Data plans"], ["manage", "Add & confirm plans"]] as const} />
      {mode === "data" && <label className="ka-search"><Icon name="search" /><input className="ka-input" placeholder="Search plans…" value={search} onChange={(e) => setSearch(e.target.value)} /></label>}
    </div>
    {mode === "manage" && <div className="ka-embed"><BusinessDataPlans businessId={businessId} /></div>}
    {mode === "data" && <>
      <Note tone="amber">Cost is your supplier's price. Your profit = selling price − cost. Hidden plans are not shown to customers.</Note>
      {err && <div className="ka-note n-red" role="alert"><Icon name="alert" /><div>{err}</div></div>}
      {msg && <div className="ka-note n-green" role="status"><Icon name="check" /><div>{msg}</div></div>}
      {plans.error && <p className="ka-error">{plans.error}</p>}
      {plans.loading && <p className="ka-loading">Loading plans…</p>}
      {!plans.loading && groups.length === 0 && <Card><Empty icon="signal" title="No plans found" text={search ? "Try another search." : `Add ${supplierName(supplier)} plans in "Add & confirm plans".`} /></Card>}
      {groups.map((g) => { const hidden = g.rows.filter((p) => !p.is_enabled).length; return <Card key={g.n} title={<>{networkName(g.n)} <span className="ka-sub" style={{ fontSize: 14, fontWeight: 600 }}>· {g.rows.length} plans</span></>} action={hidden ? <Pill>{hidden} hidden</Pill> : undefined}>
        <div className="ka-mcards">{g.rows.map((p) => { const d = draft[p.id]; const sell = Number(d ?? p.selling_price ?? 0); const cost = Number(p.provider_price ?? 0); const profit = sell - cost; const dirty = d !== undefined && Number(d) !== Number(p.selling_price);
          return <div key={p.id} className={`ka-prow${p.is_enabled ? "" : " is-hidden"}`}>
            <div className="ka-prow-top"><div><strong>{p.plan_name}</strong><small>{[p.plan_type, p.validity].filter(Boolean).join(" · ")}</small></div>
              <button type="button" className="ka-icon-btn" disabled={!!busy} aria-label={p.is_enabled ? `Hide ${p.plan_name}` : `Show ${p.plan_name}`} onClick={() => void save(p, !p.is_enabled, d)}><Icon name={p.is_enabled ? "eye" : "eyeOff"} /></button></div>
            <div className="ka-prow-grid">
              <div><span>Cost</span><b>{p.provider_price != null ? nairaNum(cost) : "—"}</b></div>
              <div><span>Selling (₦)</span><input className="ka-price-input" inputMode="decimal" aria-label={`Selling price for ${p.plan_name}`} value={d ?? String(p.selling_price ?? "")} onChange={(e) => setDraft((x) => ({ ...x, [p.id]: e.target.value }))} /></div>
              <div><span>Profit</span><b className={profit >= 0 ? "ka-profit" : "ka-neg"}>{p.provider_price != null ? `${profit >= 0 ? "+" : "−"}${nairaNum(Math.abs(profit))}` : "—"}</b></div>
            </div>
            {(dirty || !p.is_enabled || !confirmed(p)) && <div className="ka-prow-foot">{!p.is_enabled && <Pill>Hidden</Pill>}{!confirmed(p) && <Pill tone="amber">Unconfirmed cost</Pill>}{dirty && <button type="button" className="ka-btn is-primary is-sm" disabled={!!busy} onClick={() => void save(p, p.is_enabled, d)}>{busy === p.id ? "Saving…" : "Save price"}</button>}</div>}
          </div>; })}</div>
        <div className="ka-table-wrap ka-hide-m"><table className="ka-table" style={{ minWidth: 560 }}><thead><tr><th>Plan</th><th>Cost</th><th>Selling price (₦)</th><th>Profit</th><th>Show / hide</th></tr></thead><tbody>
          {g.rows.map((p) => { const d = draft[p.id]; const sell = Number(d ?? p.selling_price ?? 0); const cost = Number(p.provider_price ?? 0); const profit = sell - cost; const dirty = d !== undefined && Number(d) !== Number(p.selling_price);
            return <tr key={p.id} className={p.is_enabled ? "" : "ka-hidden-row"}>
              <td><strong style={{ fontWeight: 600 }}>{p.plan_name}</strong><div className="ka-sub" style={{ margin: 0 }}>{[p.plan_type, p.validity].filter(Boolean).join(" · ")}{!p.is_enabled && <> · <Pill>Hidden</Pill></>}</div></td>
              <td>{p.provider_price != null ? nairaNum(cost) : "—"}{!confirmed(p) && <div><Pill tone="amber">Unconfirmed</Pill></div>}</td>
              <td><div style={{ display: "flex", gap: 6, alignItems: "center" }}><input className="ka-price-input" inputMode="decimal" aria-label={`Selling price for ${p.plan_name}`} value={d ?? String(p.selling_price ?? "")} onChange={(e) => setDraft((x) => ({ ...x, [p.id]: e.target.value }))} />
                {dirty && <button type="button" className="ka-btn is-primary is-sm" disabled={!!busy} onClick={() => void save(p, p.is_enabled, d)}>{busy === p.id ? "…" : "Save"}</button>}</div></td>
              <td className={profit >= 0 ? "ka-profit" : "ka-neg"}>{p.provider_price != null ? `${profit >= 0 ? "+" : "−"}${nairaNum(Math.abs(profit))}` : "—"}</td>
              <td><button type="button" className="ka-btn is-sm" disabled={!!busy} onClick={() => void save(p, !p.is_enabled, d)} title={p.is_enabled ? "Hide from customers" : "Show to customers"}><Icon name={p.is_enabled ? "eye" : "eyeOff"} />{p.is_enabled ? "Shown" : "Hidden"}</button></td>
            </tr>; })}
        </tbody></table></div>
      </Card>; })}
    </>}
  </>;
}
