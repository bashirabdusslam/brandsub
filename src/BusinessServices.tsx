import { useCallback, useEffect, useState } from "react";
import { supabase } from "./lib/supabase";
import "./BusinessServices.css";

type ServiceCode = "data" | "airtime" | "cable" | "electricity";
type ServiceRow = { service_code: ServiceCode; is_enabled: boolean };
type Props = { businessId: string };

const CATALOG: Array<{
  code: ServiceCode;
  name: string;
  description: string;
  icon: string;
}> = [
  { code: "data", name: "Buy Data", description: "MTN, Airtel, Glo and 9mobile", icon: "📶" },
  { code: "airtime", name: "Airtime", description: "Mobile airtime recharge", icon: "📱" },
  { code: "cable", name: "Cable TV", description: "TV subscription payments", icon: "📺" },
  { code: "electricity", name: "Electricity", description: "Electricity bill payments", icon: "⚡" },
];

const CODES = new Set<ServiceCode>(["data", "airtime", "cable", "electricity"]);

function isServiceRow(value: unknown): value is ServiceRow {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<ServiceRow>;
  return (
    typeof item.service_code === "string" &&
    CODES.has(item.service_code as ServiceCode) &&
    typeof item.is_enabled === "boolean"
  );
}

function errorMessage(value: unknown): string {
  return value instanceof Error ? value.message : "Something went wrong. Please try again.";
}

export default function BusinessServices({ businessId }: Props) {
  const [services, setServices] = useState<Record<ServiceCode, boolean>>({
    data: false,
    airtime: false,
    cable: false,
    electricity: false,
  });
  const [loading, setLoading] = useState(true);
  const [busyCode, setBusyCode] = useState<ServiceCode | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const loadServices = useCallback(async () => {
    setLoading(true);
    setError("");
    setMessage("");
    try {
      const { data, error: rpcError } = await supabase.rpc(
        "get_brandsub_business_services",
        { p_business_id: businessId }
      );
      if (rpcError) throw rpcError;
      if (!Array.isArray(data) || data.length !== CATALOG.length || !data.every(isServiceRow)) {
        throw new Error("Invalid services response from BrandSub.");
      }
      const rows = data as ServiceRow[];
      if (new Set(rows.map((row) => row.service_code)).size !== CATALOG.length) {
        throw new Error("Duplicate or missing service settings.");
      }
      const next: Record<ServiceCode, boolean> = {
        data: false,
        airtime: false,
        cable: false,
        electricity: false,
      };
      for (const row of rows) next[row.service_code] = row.is_enabled;
      setServices(next);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    void loadServices();
  }, [loadServices]);

  async function changeService(code: ServiceCode, enabled: boolean) {
    if (busyCode || loading || error) return;
    setBusyCode(code);
    setError("");
    setMessage("");
    try {
      const { data, error: rpcError } = await supabase.rpc(
        "save_brandsub_business_service",
        {
          p_business_id: businessId,
          p_service_code: code,
          p_is_enabled: enabled,
        }
      );
      if (rpcError) throw rpcError;
      const result = data as unknown;
      if (!result || typeof result !== "object") throw new Error("Invalid save response.");
      const saved = result as { success?: boolean; service_code?: string; is_enabled?: boolean };
      if (saved.success !== true || saved.service_code !== code || saved.is_enabled !== enabled) {
        throw new Error("Could not confirm the saved setting.");
      }
      setServices((current) => ({ ...current, [code]: enabled }));
      setMessage(`${CATALOG.find((item) => item.code === code)?.name ?? code} ${enabled ? "enabled" : "disabled"} successfully.`);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyCode(null);
    }
  }

  return (
    <section className="bo-panel bs-services-panel">
      <div className="bs-services-heading">
        <div>
          <h2>VTU Services</h2>
          <p>Select which services you want to offer in your customer app.</p>
        </div>
        <button className="bs-services-refresh" type="button" onClick={() => void loadServices()} disabled={loading || busyCode !== null}>
          {loading ? "Loading..." : "Refresh"}
        </button>
      </div>

      <div className="bs-services-note">
        Enable the services customers can see. Configure your API supplier and plans, then enable Data Purchases in Data Plans.
      </div>

      {error && <p className="bs-services-error" role="alert">{error}</p>}
      {message && <p className="bs-services-success" role="status">{message}</p>}

      <div className="bs-services-list">
        {CATALOG.map(({ code, name, description, icon }) => (
          <div className="bs-service-row" key={code}>
            <div className="bs-service-icon" aria-hidden="true">{icon}</div>
            <div className="bs-service-description">
              <strong>{name}</strong>
              <small>{description}</small>
              <span className={services[code] ? "bs-enabled-text" : "bs-disabled-text"}>
                {services[code] ? "Enabled" : "Disabled"}
              </span>
            </div>
            <label className="bs-switch">
              <input
                type="checkbox"
                aria-label={`Enable ${name}`}
                checked={services[code]}
                disabled={loading || busyCode !== null || Boolean(error)}
                onChange={(event) => void changeService(code, event.target.checked)}
              />
              <span className="bs-switch-track" aria-hidden="true" />
            </label>
          </div>
        ))}
      </div>
      {busyCode && <p className="bs-services-saving">Saving setting...</p>}
    </section>
  );
}
