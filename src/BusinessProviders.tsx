
import { useCallback, useEffect, useState } from "react";
import { supabase } from "./lib/supabase";
import "./BusinessProviders.css";
import BusinessConnectionTest from "./BusinessConnectionTest";
type ServiceCode =
  | "data"
  | "airtime"
  | "cable"
  | "electricity";

type ProviderCode = "mkkdata" | "smeplug";

type ProviderRoute = {
  service_code: ServiceCode;
  provider_code: ProviderCode | null;
};

type Connection = {
  provider_code: ProviderCode;
  has_credentials: boolean;
  connection_status: string;
  last_tested_at: string | null;
  updated_at: string | null;
};

type Props = {
  businessId: string;
};

type CredentialResponse = {
  success?: boolean;
  provider_code?: string;
  has_credentials?: boolean;
  connection_status?: string;
  error?: string;
};

const SERVICES: {
  code: ServiceCode;
  name: string;
  description: string;
}[] = [
  {
    code: "data",
    name: "Buy Data",
    description: "Mobile data bundles",
  },
  {
    code: "airtime",
    name: "Airtime",
    description: "Mobile recharge",
  },
  {
    code: "cable",
    name: "Cable TV",
    description: "TV subscriptions",
  },
  {
    code: "electricity",
    name: "Electricity",
    description: "Electricity bill payments",
  },
];

const PROVIDERS: {
  code: ProviderCode;
  name: string;
  description: string;
}[] = [
  {
    code: "smeplug",
    name: "SMEPlug",
    description: "Connect your SMEPlug API account.",
  },
];

function emptyRoutes(): Record<
  ServiceCode,
  ProviderCode | null
> {
  return {
    data: null,
    airtime: null,
    cable: null,
    electricity: null,
  };
}

function emptyConnections(): Record<
  ProviderCode,
  Connection
> {
  return {
    mkkdata: {
      provider_code: "mkkdata",
      has_credentials: false,
      connection_status: "not_connected",
      last_tested_at: null,
      updated_at: null,
    },
    smeplug: {
      provider_code: "smeplug",
      has_credentials: false,
      connection_status: "not_connected",
      last_tested_at: null,
      updated_at: null,
    },
  };
}

function connectionLabel(
  connection: Connection
) {
  if (!connection.has_credentials) {
    return "Not Connected";
  }

  switch (connection.connection_status) {
    case "connected":
      return "Connected";
    case "failed":
      return "Failed";
    default:
      return "Not Tested";
  }
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Something went wrong. Please try again.";
}

export default function BusinessProviders({
  businessId,
}: Props) {
  // ====================================
  // PROVIDER ROUTES
  // ====================================

  const [routes, setRoutes] = useState(emptyRoutes);
  const [savedRoutes, setSavedRoutes] =
    useState(emptyRoutes);

  const [routesLoading, setRoutesLoading] =
    useState(true);

  const [savingRoute, setSavingRoute] =
    useState<ServiceCode | null>(null);

  const [routeError, setRouteError] = useState("");

  const [routeMessages, setRouteMessages] =
    useState<Partial<Record<ServiceCode, string>>>({});

  // ====================================
  // CREDENTIAL STATUS
  // ====================================

  const [connections, setConnections] =
    useState(emptyConnections);

  const [connectionsLoading, setConnectionsLoading] =
    useState(true);

  const [connectionsError, setConnectionsError] =
    useState("");

  // Tokens are kept only in React memory.
  // Never save tokens to localStorage.

  const [tokens, setTokens] = useState<
    Record<ProviderCode, string>
  >({
    mkkdata: "",
    smeplug: "",
  });

  const [savingCredential, setSavingCredential] =
    useState<ProviderCode | null>(null);

  const [credentialMessages, setCredentialMessages] =
    useState<
      Partial<Record<ProviderCode, string>>
    >({});

  const [confirmRemove, setConfirmRemove] =
    useState<ProviderCode | null>(null);

  // ====================================
  // LOAD SAVED PROVIDER ROUTES
  // ====================================

  const loadRoutes = useCallback(async () => {
    setRoutesLoading(true);
    setRouteError("");

    try {
      const { data, error } = await supabase.rpc(
        "get_brandsub_provider_routes",
        {
          p_business_id: businessId,
        }
      );

      if (error) throw error;

      if (!Array.isArray(data)) {
        throw new Error(
          "Invalid provider routes response."
        );
      }

      const next = emptyRoutes();

      for (const item of data as ProviderRoute[]) {
        if (
          !item ||
          !SERVICES.some(
            (service) =>
              service.code === item.service_code
          )
        ) {
          continue;
        }

        if (
          item.provider_code === null ||
          item.provider_code === "mkkdata" ||
          item.provider_code === "smeplug"
        ) {
          next[item.service_code] =
            item.provider_code;
        }
      }

      setRoutes(next);
      setSavedRoutes({ ...next });
      setRouteMessages({});
    } catch (error) {
      setRouteError(getErrorMessage(error));
    } finally {
      setRoutesLoading(false);
    }
  }, [businessId]);

  // ====================================
  // LOAD CREDENTIAL METADATA
  // ====================================

  const loadConnections = useCallback(async () => {
    setConnectionsLoading(true);
    setConnectionsError("");

    try {
      const { data, error } = await supabase.rpc(
        "get_brandsub_provider_connections",
        {
          p_business_id: businessId,
        }
      );

      if (error) throw error;

      if (!Array.isArray(data)) {
        throw new Error(
          "Invalid credential status response."
        );
      }

      const next = emptyConnections();

      for (const item of data as Connection[]) {
        if (
          item?.provider_code === "mkkdata" ||
          item?.provider_code === "smeplug"
        ) {
          next[item.provider_code] = {
            provider_code: item.provider_code,
            has_credentials:
              item.has_credentials === true,
            connection_status:
              typeof item.connection_status === "string"
                ? item.connection_status
                : "not_connected",
            last_tested_at:
              item.last_tested_at ?? null,
            updated_at: item.updated_at ?? null,
          };
        }
      }

      setConnections(next);
    } catch (error) {
      setConnectionsError(getErrorMessage(error));
    } finally {
      setConnectionsLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    void loadRoutes();
    void loadConnections();
  }, [loadRoutes, loadConnections]);

  // ====================================
  // SELECT PROVIDER PER SERVICE
  // ====================================

  function changeRoute(
    code: ServiceCode,
    provider: ProviderCode | null
  ) {
    setRoutes((previous) => ({
      ...previous,
      [code]: provider,
    }));

    setRouteMessages((previous) => ({
      ...previous,
      [code]: "",
    }));
  }

  async function saveRoute(code: ServiceCode) {
    if (savingRoute || routesLoading) return;

    setSavingRoute(code);
    setRouteError("");

    const selectedProvider = routes[code];

    try {
      const { data, error } = await supabase.rpc(
        "save_brandsub_provider_route",
        {
          p_business_id: businessId,
          p_service_code: code,
          p_provider_code: selectedProvider,
        }
      );

      if (error) throw error;

      const result = data as {
        success?: boolean;
        service_code?: string;
        provider_code?: string | null;
      } | null;

      if (
        result?.success !== true ||
        result.service_code !== code ||
        result.provider_code !== selectedProvider
      ) {
        throw new Error(
          "Could not confirm saved provider."
        );
      }

      setSavedRoutes((previous) => ({
        ...previous,
        [code]: selectedProvider,
      }));

      setRouteMessages((previous) => ({
        ...previous,
        [code]: "Provider selection saved.",
      }));
    } catch (error) {
      setRouteError(getErrorMessage(error));
    } finally {
      setSavingRoute(null);
    }
  }

  // ====================================
  // CALL SECURE EDGE FUNCTION
  // ====================================

  async function callCredentialFunction(
    action: "save" | "remove",
    providerCode: ProviderCode,
    token?: string
  ): Promise<CredentialResponse> {
    const { data: authData, error: authError } =
      await supabase.auth.getSession();

    if (authError || !authData.session) {
      throw new Error(
        "Session expired. Please login again."
      );
    }

    const { data, error } =
      await supabase.functions.invoke(
        "brandsub-provider-credentials",
        {
          body: {
            action,
            business_id: businessId,
            provider_code: providerCode,
            ...(action === "save"
              ? { api_token: token }
              : {}),
          },
          headers: {
            Authorization:
              `Bearer ${authData.session.access_token}`,
          },
        }
      );

    if (error) {
      // Do not log or include the API token
      // in any error message.

      let message = "Credential request failed.";

      const context = (
        error as { context?: unknown }
      ).context;

      if (context instanceof Response) {
        try {
          const body = await context.json();

          if (
            body &&
            typeof body.error === "string"
          ) {
            message = body.error;
          }
        } catch {
          message = error.message;
        }
      } else {
        message = error.message;
      }

      throw new Error(message);
    }

    const result = data as CredentialResponse | null;

    if (
      !result ||
      result.success !== true ||
      result.provider_code !== providerCode
    ) {
      throw new Error(
        result?.error ||
          "Backend did not confirm the request."
      );
    }

    return result;
  }

  // ====================================
  // SAVE ENCRYPTED CREDENTIAL
  // ====================================

  async function saveCredential(
    providerCode: ProviderCode
  ) {
    if (savingCredential || connectionsLoading) return;

    const token = tokens[providerCode].trim();

    if (token.length < 8 || token.length > 4096) {
      setConnectionsError(
        "API token must contain 8–4096 characters."
      );
      return;
    }

    setSavingCredential(providerCode);
    setConnectionsError("");

    setCredentialMessages((previous) => ({
      ...previous,
      [providerCode]: "",
    }));

    try {
      const result = await callCredentialFunction(
        "save",
        providerCode,
        token
      );

      if (result.has_credentials !== true) {
        throw new Error(
          "Credential save was not confirmed."
        );
      }

      // Clear plaintext from the input immediately.

      setTokens((previous) => ({
        ...previous,
        [providerCode]: "",
      }));

      await loadConnections();

      setCredentialMessages((previous) => ({
        ...previous,
        [providerCode]:
          "API token encrypted and saved. Connection has not been tested yet.",
      }));
    } catch (error) {
      setConnectionsError(getErrorMessage(error));
    } finally {
      setSavingCredential(null);
    }
  }

  // ====================================
  // REMOVE ENCRYPTED CREDENTIAL
  // ====================================

  async function removeCredential(
    providerCode: ProviderCode
  ) {
    if (savingCredential || connectionsLoading) return;

    if (confirmRemove !== providerCode) {
      setConfirmRemove(providerCode);
      return;
    }

    setSavingCredential(providerCode);
    setConnectionsError("");

    try {
      await callCredentialFunction(
        "remove",
        providerCode
      );

      setTokens((previous) => ({
        ...previous,
        [providerCode]: "",
      }));

      setConfirmRemove(null);

      await loadConnections();

      setCredentialMessages((previous) => ({
        ...previous,
        [providerCode]:
          "Saved API credentials removed.",
      }));
    } catch (error) {
      setConnectionsError(getErrorMessage(error));
    } finally {
      setSavingCredential(null);
    }
  }

  function refreshAll() {
    void loadRoutes();
    void loadConnections();
  }

  // ====================================
  // PAGE
  // ====================================

  return (
    <div className="pr-page">
      <section className="pr-panel">
        <div className="pr-heading">
          <div>
            <h2>API Provider Routes</h2>

            <p>
              Choose a preferred provider for
              each VTU service.
            </p>
          </div>

          <button
            type="button"
            className="pr-refresh"
            onClick={refreshAll}
            disabled={
              routesLoading ||
              connectionsLoading ||
              Boolean(savingRoute) ||
              Boolean(savingCredential)
            }
          >
            Refresh
          </button>
        </div>

        <div className="pr-notice">
          Provider selection does not activate
          VTU purchases. API connection testing,
          pricing and secure purchase processing
          are still required.
        </div>

        {routeError && (
          <div className="pr-error" role="alert">
            {routeError}
          </div>
        )}

        {routesLoading ? (
          <p>Loading provider routes...</p>
        ) : (
          <div className="pr-list">
            {SERVICES.map((service) => {
              const selected = routes[service.code];
              const saved = savedRoutes[service.code];
              const changed = selected !== saved;

              const isSaving =
                savingRoute === service.code;

              return (
                <div
                  className="pr-item"
                  key={service.code}
                >
                  <div className="pr-service-info">
                    <strong>{service.name}</strong>
                    <span>{service.description}</span>
                  </div>

                  <div className="pr-controls">
                    <label
                      htmlFor={`provider-${service.code}`}
                    >
                      Preferred Provider
                    </label>

                    <select
                      id={`provider-${service.code}`}
                      value={selected ?? ""}
                      disabled={Boolean(savingRoute)}
                      onChange={(event) => {
                        const value = event.target.value;

                        changeRoute(
                          service.code,
                          value === "mkkdata" ||
                            value === "smeplug"
                            ? value
                            : null
                        );
                      }}
                    >
                      <option value="">
                        No provider selected
                      </option>

                      <option value="mkkdata">
                        MKKdata
                      </option>

                      <option value="smeplug">
                        SMEPlug
                      </option>
                    </select>

                    <button
                      type="button"
                      className="pr-save"
                      disabled={
                        !changed ||
                        Boolean(savingRoute)
                      }
                      onClick={() =>
                        void saveRoute(service.code)
                      }
                    >
                      {isSaving
                        ? "Saving..."
                        : changed
                          ? "Save Provider"
                          : "Saved"}
                    </button>

                    {routeMessages[service.code] && (
                      <div
                        className="pr-success"
                        role="status"
                      >
                        {routeMessages[service.code]}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* ====================================
          SECURE API CREDENTIALS
      ==================================== */}

      <section className="pr-panel">
        <div className="pr-heading">
          <div>
            <h2>Secure API Credentials</h2>

            <p>
              Save your own provider API tokens
              using encrypted backend storage.
            </p>
          </div>

          <span className="pr-security-badge">
            Encrypted Storage
          </span>
        </div>

        <div className="pr-notice">
          Your API token is sent to the secure
          Edge Function and encrypted before storage.
          Previously saved tokens are never displayed.
        </div>

        {connectionsError && (
          <div className="pr-error" role="alert">
            {connectionsError}
          </div>
        )}

        {connectionsLoading ? (
          <p>Loading credential status...</p>
        ) : (
          <div className="pr-credentials-list">
            {PROVIDERS.map((provider) => {
              const connection =
                connections[provider.code];

              const isBusy =
                savingCredential === provider.code;

              const connected =
                connection.has_credentials;

              return (
                <div
                  className="pr-credential-card"
                  key={provider.code}
                >
                  <div className="pr-credential-head">
                    <div>
                      <h3>{provider.name}</h3>

                      <p>{provider.description}</p>
                    </div>

                    <span
                      className={`pr-connection-status ${
                        connected
                          ? "pr-status-saved"
                          : "pr-status-empty"
                      }`}
                    >
                      {connectionLabel(connection)}
                    </span>
                  </div>

                  {connected && (
                    <div className="pr-saved-notice">
                      An API token is securely stored.
                      For security, its value cannot
                      be viewed again.
                    </div>
                  )}

                  <label
                    htmlFor={`token-${provider.code}`}
                    className="pr-token-label"
                  >
                    {connected
                      ? "Replace API Token"
                      : "API Token"}
                  </label>

                  <input
                    id={`token-${provider.code}`}
                    name={`brandsub-${provider.code}-api-token`}
                    className="pr-token-input"
                    type="password"
                    placeholder="Enter provider API token"
                    autoComplete="new-password"
                    value={tokens[provider.code]}
                    disabled={Boolean(savingCredential)}
                    onChange={(event) => {
                      const value = event.target.value;

                      setTokens((previous) => ({
                        ...previous,
                        [provider.code]: value,
                      }));

                      setCredentialMessages((previous) => ({
                        ...previous,
                        [provider.code]: "",
                      }));
                    }}
                  />

                  <div className="pr-credential-actions">
                    <button
                      type="button"
                      className="pr-save"
                      disabled={
                        Boolean(savingCredential) ||
                        tokens[provider.code].trim()
                          .length < 8
                      }
                      onClick={() =>
                        void saveCredential(provider.code)
                      }
                    >
                      {isBusy
                        ? "Processing..."
                        : connected
                          ? "Replace Credentials"
                          : "Save Credentials"}
                    </button>

                    {connected && (
                      <button
                        type="button"
                        className="pr-remove"
                        disabled={Boolean(savingCredential)}
                        onClick={() =>
                          void removeCredential(provider.code)
                        }
                      >
                        {confirmRemove === provider.code
                          ? "Confirm Remove"
                          : "Remove Credentials"}
                      </button>
                    )}
                  </div>

                  {confirmRemove === provider.code && (
                    <p className="pr-remove-warning">
                      Tap Confirm Remove to delete
                      this provider token.
                    </p>
                  )}

                  {credentialMessages[provider.code] && (
                    <div
                      className="pr-success"
                      role="status"
                    >
                      {credentialMessages[provider.code]}
                    </div>
                  )}

                  <p className="pr-credential-footnote">
                    Saving credentials does not
                    verify that this provider API
                    is working.
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>

<BusinessConnectionTest businessId={businessId} />


    </div>
  );
}

