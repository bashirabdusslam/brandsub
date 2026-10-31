import ProviderFundingBanks from "./ProviderFundingBanks";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { supabase } from "./lib/supabase";
import "./BusinessPaystackSettings.css";

type Gateway = "paystack" | "flutterwave" | "billstack";
type Mode = "test" | "live";

type ConnectionStatus = {
  connected: boolean;
  configured?: boolean;
  mode?: Mode | null;
  verified_at?: string | null;
  verification_status?: string;
};

const settings = {
  paystack: {
    name: "Paystack",
    statusRpc: "brandsub_owner_paystack_status",
    connectFunction: "brandsub-paystack-connect",
  },
  flutterwave: {
    name: "Flutterwave",
    statusRpc: "brandsub_owner_flutterwave_status",
    connectFunction: "brandsub-flutterwave-connect",
  },
  billstack: {
    name: "Billstack",
    statusRpc: "brandsub_owner_billstack_status",
    connectFunction: "brandsub-billstack-connect",
  },
} as const;

function parseStatus(
  value: unknown,
  businessId: string,
): ConnectionStatus {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Invalid payment settings response.");
  }

  const data = value as Record<string, unknown>;

  if (
    typeof data.connected !== "boolean" ||
    (
      data.business_id !== undefined &&
      data.business_id !== businessId
    )
  ) {
    throw new Error("Invalid payment settings response.");
  }

  if (
    data.mode !== undefined &&
    data.mode !== null &&
    data.mode !== "test" &&
    data.mode !== "live"
  ) {
    throw new Error("Invalid connection mode.");
  }

  return {
    connected: data.connected,
    configured: data.configured === true,
    mode: data.mode as Mode | null | undefined,
    verified_at:
      typeof data.verified_at === "string" ? data.verified_at : null,
    verification_status:
      typeof data.verification_status === "string"
        ? data.verification_status
        : undefined,
  };
}

function validKey(gateway: Gateway, mode: Mode, key: string) {
  if (gateway === "paystack") {
    return new RegExp(`^sk_${mode}_[A-Za-z0-9]{16,200}$`).test(key);
  }

  if (gateway === "flutterwave") {
    if (!/^[\x21-\x7e]{16,512}$/.test(key)) return false;
    return mode === "test"
      ? key.startsWith("FLWSECK_TEST-")
      : key.startsWith("FLWSECK-");
  }

  return /^[\x21-\x7e]{16,512}$/.test(key);
}

async function invokeMessage(error: unknown): Promise<string> {
  const fallback = "Could not save the connection. Please try again.";

  if (!error || typeof error !== "object") return fallback;

  const context = (error as { context?: unknown }).context;

  if (context instanceof Response) {
    try {
      const body = await context.clone().json();
      if (typeof body?.message === "string") {
        return body.message;
      }
    } catch {
      // Keep the safe fallback.
    }
  }

  return fallback;
}

function ConnectionForm({
  businessId,
  gateway,
}: {
  businessId: string;
  gateway: Gateway;
}) {
  const config = settings[gateway];
  const hasMode = gateway !== "billstack";

  const [status, setStatus] = useState<ConnectionStatus | null>(null);
  const [mode, setMode] = useState<Mode>("test");
  const [secret, setSecret] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const request = useRef(0);
  const lock = useRef(false);
  const mounted = useRef(false);

  const load = useCallback(async (): Promise<boolean> => {
    const id = ++request.current;
    setLoading(true);
    setStatus(null);
    setError("");

    try {
      const result = await supabase.rpc(config.statusRpc, {
        p_business_id: businessId,
      });

      if (result.error) throw new Error(result.error.message);

      const value = parseStatus(result.data, businessId);

      if (!mounted.current || id !== request.current) return false;

      setStatus(value);
      if (value.mode) setMode(value.mode);

      return true;
    } catch (cause) {
      if (mounted.current && id === request.current) {
        setError(
          cause instanceof Error
            ? cause.message
            : "Could not load payment settings.",
        );
      }
      return false;
    } finally {
      if (mounted.current && id === request.current) {
        setLoading(false);
      }
    }
  }, [businessId, config.statusRpc]);

  useEffect(() => {
    mounted.current = true;
    void load();

    return () => {
      mounted.current = false;
      request.current++;
    };
  }, [load]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || loading) return;

    const entered = secret.trim();

    if (!validKey(gateway, mode, entered)) {
      setError(`Enter a valid ${config.name} secret key.`);
      return;
    }

    lock.current = true;
    setSaving(true);
    setError("");
    setNotice("");
    setSecret("");

    try {
      const body = hasMode
        ? {
            business_id: businessId,
            secret_key: entered,
            mode,
          }
        : {
            business_id: businessId,
            secret_key: entered,
          };

      const result = await supabase.functions.invoke(
        config.connectFunction,
        { body },
      );

      if (!mounted.current) return;

      if (result.error) {
        throw new Error(await invokeMessage(result.error));
      }

      if (result.data?.success !== true) {
        throw new Error(
          typeof result.data?.message === "string"
            ? result.data.message
            : "The server did not confirm the connection.",
        );
      }

      const refreshed = await load();

      if (mounted.current && refreshed) {
        setNotice(
          gateway === "billstack"
            ? "Billstack key saved. Connection verification requires successful bank account creation."
            : `${config.name} connection saved. Customer funding has a separate activation process.`,
        );
      }
    } catch (cause) {
      if (mounted.current) {
        setError(
          cause instanceof Error
            ? cause.message
            : "Could not save payment settings.",
        );
      }
    } finally {
      lock.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  const statusLabel = status?.connected
    ? hasMode
      ? `${status.mode === "live" ? "Live" : "Test"} key connected`
      : "Connected"
    : status?.verification_status === "disabled"
      ? "Connection disabled"
      : gateway === "billstack" && status?.configured
        ? "Key saved — awaiting verification"
        : "Not connected";

  const inputId = `${gateway}-secret-${businessId}`;
  const modeId = `${gateway}-mode-${businessId}`;
  const helpId = `${inputId}-help`;

  return (
    <section className="bps-panel">
      <div className="bps-heading">
        <div>
          <h2>{config.name}</h2>
          <p>Manage this business’s {config.name} connection.</p>
        </div>
        {hasMode && (
          <span>{mode === "live" ? "Live Mode" : "Test Mode"}</span>
        )}
      </div>

      {loading ? (
        <p role="status">Loading payment settings…</p>
      ) : (
        <p>
          Status: <strong>{status ? statusLabel : "Unavailable"}</strong>
        </p>
      )}

      {status?.verified_at &&
        !Number.isNaN(Date.parse(status.verified_at)) && (
          <p>
            Last verified:{" "}
            {new Date(status.verified_at).toLocaleString("en-NG", {
              timeZone: "Africa/Lagos",
            })}
          </p>
        )}

      <form onSubmit={(event) => void submit(event)}>
        {hasMode && (
          <>
            <label htmlFor={modeId}>Connection Mode</label>
            <select
              id={modeId}
              value={mode}
              disabled={saving || loading}
              onChange={(event) => {
                setMode(event.target.value as Mode);
                setSecret("");
                setNotice("");
                setError("");
              }}
            >
              <option value="test">Test</option>
              <option value="live">Live</option>
            </select>
            <p>
              Save a matching key to update the business’s connection.
            </p>
          </>
        )}

        <label htmlFor={inputId}>
          {config.name} {hasMode ? `${mode} ` : ""}Secret Key
        </label>

        <input
          id={inputId}
          type="password"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={512}
          value={secret}
          onChange={(event) => setSecret(event.target.value)}
          placeholder={
            gateway === "paystack"
              ? `sk_${mode}_…`
              : gateway === "flutterwave"
                ? mode === "test"
                  ? "FLWSECK_TEST-…"
                  : "FLWSECK-…"
                : "Enter your Billstack secret key"
          }
          aria-describedby={helpId}
          required
          disabled={saving || loading || !status}
        />

        <small id={helpId}>
          Saved keys cannot be viewed here. A new key updates this
          business’s connection.
        </small>

        <button
          type="submit"
          disabled={saving || loading || !status || !secret.trim()}
        >
          {saving
            ? gateway === "billstack"
              ? "Saving…"
              : "Verifying…"
            : status?.connected || status?.configured
              ? "Replace Connection"
              : `Connect ${config.name}`}
        </button>
      </form>

      <p>
        {gateway === "billstack"
          ? "Saving a key does not confirm a working bank connection or enable wallet funding."
          : "Saving a key does not automatically enable customer funding."}
      </p>

      {error && (
        <div className="bps-error" role="alert">
          {error}
        </div>
      )}

      {notice && (
        <div className="bps-success" role="status">
          {notice}
        </div>
      )}

      <button
        type="button"
        disabled={saving || loading}
        onClick={() => {
          setNotice("");
          void load();
        }}
      >
        Reload status
      </button>
    </section>
  );
}

export default function BusinessPaystackSettings({
  businessId,
}: {
  businessId: string;
}) {
  const [gateway, setGateway] = useState<Gateway>("billstack");

  return (
    <div>
      <div
        role="group"
        aria-label="Payment gateways"
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 10,
          marginBottom: 20,
        }}
      >
        {(Object.keys(settings) as Gateway[]).map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={gateway === item}
            onClick={() => setGateway(item)}
            style={{
              padding: "12px 20px",
              borderRadius: 10,
              cursor: "pointer",
              border: "1px solid #cbd5e1",
              background: gateway === item ? "#0f172a" : "#ffffff",
              color: gateway === item ? "#ffffff" : "#0f172a",
              fontWeight: 600,
            }}
          >
            {settings[item].name}
          </button>
        ))}
      </div>

      <ConnectionForm
        key={`${businessId}:${gateway}`}
        businessId={businessId}
        gateway={gateway}
      />
      {gateway === "billstack" && <ProviderFundingBanks key={businessId} businessId={businessId} />}
    </div>
  );
}