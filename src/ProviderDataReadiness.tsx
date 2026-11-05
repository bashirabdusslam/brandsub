import ProviderDataPurchases from "./ProviderDataPurchases";
import { useEffect, useRef, useState } from "react";
import { supabase } from "./lib/supabase";
import "./ProviderCommerce.css";

type Summary = { supplier: string | null; connected: boolean; enabled: boolean; visible: number; other: number; unconfirmed: number };
type Row = Record<string, unknown>;
function rows(value: unknown): Row[] {
  if (!Array.isArray(value) || !value.every((row) => row && typeof row === "object" && !Array.isArray(row))) throw new Error("Invalid setup status response.");
  return value;
}
function confirmed(plan: Row) {
  return !!plan.provider_verified_at || (plan.catalog_source === "manual" && !!plan.manual_confirmed_at);
}

export default function ProviderDataReadiness({ businessId }: { businessId: string }) {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const generation = useRef(0);
  useEffect(() => {
    const id = ++generation.current;
    setLoading(true); setError(""); setSummary(null);
    void (async () => {
      try {
        const args = { p_business_id: businessId };
        const responses = await Promise.all([
          supabase.rpc("get_brandsub_provider_routes", args),
          supabase.rpc("get_brandsub_provider_connections", args),
          supabase.rpc("get_brandsub_business_services", args),
          supabase.rpc("get_brandsub_owner_data_plans", args),
        ]);
        for (const result of responses) if (result.error) throw result.error;
        const [routes, connections, services, plans] = responses.map((result) => rows(result.data));
        const rawSupplier = routes.find((row) => row.service_code === "data")?.provider_code;
        const supplier = rawSupplier === "mkkdata" || rawSupplier === "smeplug" ? rawSupplier : null;
        const connected = connections.some((row) => row.provider_code === supplier && row.has_credentials === true && row.connection_status === "connected");
        const enabled = services.some((row) => row.service_code === "data" && row.is_enabled === true);
        const visible = !supplier || !connected || !enabled ? 0 : plans.filter((plan) => plan.provider_code === supplier && plan.is_enabled === true && confirmed(plan) &&
          ["mtn","airtel","glo","9mobile"].includes(String(plan.network_code)) &&
          (supplier === "mkkdata" ? /^[1-9][0-9]{0,14}$/.test(String(plan.provider_plan_id)) : /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(String(plan.provider_plan_id))) &&
          Number.isFinite(Number(plan.selling_price)) && Number.isFinite(Number(plan.provider_price)) && Number(plan.provider_price) > 0 && Number(plan.selling_price) >= Number(plan.provider_price) &&
          Number(plan.selling_price) <= 90000000000000 && Math.abs(Number(plan.selling_price) * 100 - Math.round(Number(plan.selling_price) * 100)) < 0.000001 &&
          Math.abs(Number(plan.provider_price) * 100 - Math.round(Number(plan.provider_price) * 100)) < 0.000001).length;
        const next = { supplier, connected, enabled, visible,
          other: plans.filter((plan) => plan.is_enabled === true && plan.provider_code !== supplier).length,
          unconfirmed: plans.filter((plan) => plan.provider_code === supplier && !confirmed(plan)).length };
        if (id === generation.current) setSummary(next);
      } catch (cause) {
        if (id === generation.current) setError(cause && typeof cause === "object" && "message" in cause ? String(cause.message) : "Unable to check data setup.");
      } finally { if (id === generation.current) setLoading(false); }
    })();
    return () => { generation.current++; };
  }, [businessId, refresh]);

  return <><ProviderDataPurchases key={businessId} businessId={businessId}/><section className="pc-panel" aria-label="Customer data setup">
    <div className="pc-heading"><div><h2>Customer Data Setup</h2><p>Use the same API supplier for your Buy Data route and its plans.</p></div>
      <button type="button" disabled={loading} onClick={() => setRefresh((value) => value + 1)}>Check Setup</button></div>
    {loading && <p role="status">Checking your services, supplier and plans…</p>}
    {error && <p className="pc-error" role="alert">{error}</p>}
    {summary && <>
      <dl className="pc-summary">
        <div><dt>Buy Data supplier</dt><dd>{summary.supplier === "mkkdata" ? "MKKdata" : summary.supplier === "smeplug" ? "SMEPlug" : "Choose in API Providers"}</dd></div>
        <div><dt>Supplier connection</dt><dd>{summary.connected ? "Connected" : "Connect and test in API Providers"}</dd></div>
        <div><dt>Buy Data service</dt><dd>{summary.enabled ? "Enabled" : "Enable in VTU Services"}</dd></div>
        <div><dt>Eligible customer plans</dt><dd>{summary.visible}</dd></div>
      </dl>
      {summary.unconfirmed > 0 && <p>{summary.unconfirmed} plan(s) need provider verification or manual cost confirmation before enabling.</p>}
      {summary.other > 0 && <p>{summary.other} enabled plan(s) belong to a different supplier and will not appear in Buy Data.</p>}
    </>}
    <p className="pc-note">Open Data Plans to add plans, confirm their provider cost, and save their selling price and Enabled status. Return here when the plans are ready. Customers can use “Refresh plans and services” to see updates. Your business must also have an active subscription and a published store. Use the Data Purchases control above when setup is complete.</p>
  </section></>;
}
