
import {
  useCallback,
  useEffect,
  useState,
} from "react";

import type { FormEvent } from "react";
import { supabase } from "./lib/supabase";

type Props = {
  businessId: string;
};

type Connection = {
  provider_code: string;
  has_credentials: boolean;
  connection_status: string;
};

type FunctionResponse = {
  success?: boolean;
  provider_code?: string;
  has_credentials?: boolean;
  connection_status?: string;
  error?: string;
};

async function getFunctionError(
  error: unknown
): Promise<string> {
  const value = error as {
    message?: string;
    context?: unknown;
  };

  if (value?.context instanceof Response) {
    try {
      const body = await value.context.json();

      if (
        body &&
        typeof body.error === "string"
      ) {
        return body.error;
      }
    } catch {
      // Use the default error message.
    }
  }

  return value?.message || "Request failed.";
}

export default function BusinessConnectionTest({
  businessId,
}: Props) {
  // =====================================
  // FORM STATE
  // =====================================

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  // =====================================
  // CONNECTION STATE
  // =====================================

  const [hasCredentials, setHasCredentials] =
    useState(false);

  const [status, setStatus] = useState(
    "not_connected"
  );

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [confirmRemove, setConfirmRemove] =
    useState(false);

  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] =
    useState("");

  // =====================================
  // LOAD CONNECTION STATUS
  // =====================================

  const loadStatus = useCallback(async () => {
    setLoading(true);

    try {
      const { data, error } = await supabase.rpc(
        "get_brandsub_provider_connections",
        {
          p_business_id: businessId,
        }
      );

      if (error) {
        throw error;
      }

      if (!Array.isArray(data)) {
        throw new Error(
          "Invalid connection status response."
        );
      }

      const item = (data as Connection[]).find(
        (entry) =>
          entry.provider_code === "mkkdata"
      );

      const saved =
        item?.has_credentials === true;

      setHasCredentials(saved);

      setStatus(
        saved
          ? item?.connection_status || "not_tested"
          : "not_connected"
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Unable to load MKKdata connection status."
      );
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  // =====================================
  // INITIAL LOAD
  // =====================================

  useEffect(() => {
    setUsername("");
    setPassword("");
    setConfirmRemove(false);
    setMessage("");
    setErrorMessage("");

    void loadStatus();
  }, [loadStatus]);

  // =====================================
  // AUTHENTICATION SESSION
  // =====================================

  async function getAccessToken(): Promise<string> {
    const {
      data,
      error,
    } = await supabase.auth.getSession();

    if (error || !data.session) {
      throw new Error(
        "Your session has expired. Please log in again."
      );
    }

    return data.session.access_token;
  }

  // =====================================
  // CONNECT / RECONNECT MKKDATA
  // =====================================

  async function connectMkkdata(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (busy || loading) {
      return;
    }

    setBusy(true);
    setMessage("");
    setErrorMessage("");
    setConfirmRemove(false);

    try {
      if (!username.trim() || !password) {
        throw new Error(
          "Please enter your MKKdata username and password."
        );
      }

      const accessToken = await getAccessToken();

      const { data, error } =
        await supabase.functions.invoke(
          "brandsub-mkkdata-connect",
          {
            body: {
              business_id: businessId,
              username: username.trim(),
              password,
            },
            headers: {
              Authorization:
                `Bearer ${accessToken}`,
            },
          }
        );

      if (error) {
        throw new Error(
          await getFunctionError(error)
        );
      }

      const result =
        data as FunctionResponse | null;

      if (
        result?.success !== true ||
        result.provider_code !== "mkkdata" ||
        result.connection_status !== "connected"
      ) {
        throw new Error(
          result?.error ||
            "MKKdata connection could not be verified."
        );
      }

      setHasCredentials(true);
      setStatus("connected");

      setMessage(
        "MKKdata connected successfully. " +
        "Your AccessToken has been encrypted and securely saved."
      );

      await loadStatus();
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Unable to connect to MKKdata."
      );
    } finally {
      // Clear the password after every attempt.
      // Never store credentials in localStorage.

      setPassword("");
      setBusy(false);
    }
  }

  // =====================================
  // REMOVE MKKDATA CONNECTION
  // =====================================

  async function removeMkkdata() {
    if (
      busy ||
      loading ||
      !hasCredentials
    ) {
      return;
    }

    // First click asks for confirmation.

    if (!confirmRemove) {
      setConfirmRemove(true);
      setMessage("");
      setErrorMessage("");
      return;
    }

    setBusy(true);
    setErrorMessage("");
    setMessage("");

    try {
      const accessToken = await getAccessToken();

      // Reuse the secure credentials function
      // that already supports removal.

      const { data, error } =
        await supabase.functions.invoke(
          "brandsub-provider-credentials",
          {
            body: {
              action: "remove",
              business_id: businessId,
              provider_code: "mkkdata",
            },
            headers: {
              Authorization:
                `Bearer ${accessToken}`,
            },
          }
        );

      if (error) {
        throw new Error(
          await getFunctionError(error)
        );
      }

      const result =
        data as FunctionResponse | null;

      if (
        result?.success !== true ||
        result.provider_code !== "mkkdata"
      ) {
        throw new Error(
          result?.error ||
            "Unable to confirm MKKdata connection removal."
        );
      }

      setHasCredentials(false);
      setStatus("not_connected");

      setUsername("");
      setPassword("");
      setConfirmRemove(false);

      setMessage(
        "MKKdata connection removed successfully. " +
        "The saved AccessToken has been deleted from BrandSub."
      );

      await loadStatus();
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Unable to remove the MKKdata connection."
      );
    } finally {
      setBusy(false);
    }
  }

  // =====================================
  // CONNECTION STATUS LABEL
  // =====================================

  function getStatusLabel(): string {
    if (!hasCredentials) {
      return "Not Connected";
    }

    switch (status) {
      case "connected":
        return "Connected";

      case "failed":
        return "Connection Failed";

      case "not_tested":
        return "Not Tested";

      default:
        return "Not Tested";
    }
  }

  // =====================================
  // MAIN INTERFACE
  // =====================================

  return (
    <section className="pr-panel">

      {/* =================================
          PAGE HEADER
      ================================= */}

      <div className="pr-heading">
        <div>
          <h2>MKKdata API Connection</h2>

          <p>
            Connect, reconnect, or remove your
            MKKdata account integration.
          </p>
        </div>
      </div>

      {/* =================================
          CONNECTION STATUS
      ================================= */}

      <div
        className="pr-item"
        style={{ marginTop: 20 }}
      >
        <div className="pr-service-info">
          <strong>MKKdata Connection Status</strong>

          <span>
            {loading
              ? "Loading connection status..."
              : getStatusLabel()}
          </span>
        </div>

        <div className="pr-controls">
          <button
            type="button"
            className="pr-refresh"
            disabled={loading || busy}
            onClick={() => {
              setErrorMessage("");
              void loadStatus();
            }}
          >
            {loading
              ? "Refreshing..."
              : "Refresh Status"}
          </button>
        </div>
      </div>

      {/* =================================
          CONNECTED INFORMATION
      ================================= */}

      {hasCredentials && (
        <div
          className="pr-saved-notice"
          style={{ marginTop: 18 }}
        >
          <strong>
            Your MKKdata account is connected.
          </strong>

          <p>
            Your MKKdata AccessToken is securely
            encrypted and stored in BrandSub.
          </p>

          <p>
            To change your account or generate
            a new AccessToken, enter your
            username and password below,
            then click Reconnect MKKdata.
          </p>
        </div>
      )}

      {/* =================================
          CONNECT / RECONNECT FORM
      ================================= */}

      <form
        className="pr-controls"
        style={{ marginTop: 20 }}
        onSubmit={(event) =>
          void connectMkkdata(event)
        }
      >

        <label htmlFor="mkk-username">
          MKKdata Username
        </label>

        <input
          id="mkk-username"
          className="pr-token-input"
          type="text"
          autoComplete="off"
          placeholder="Enter your MKKdata username"
          value={username}
          disabled={busy || loading}
          required
          onChange={(event) =>
            setUsername(event.target.value)
          }
        />

        <label htmlFor="mkk-password">
          MKKdata Password
        </label>

        <input
          id="mkk-password"
          className="pr-token-input"
          type="password"
          autoComplete="new-password"
          placeholder="Enter your MKKdata password"
          value={password}
          disabled={busy || loading}
          required
          onChange={(event) =>
            setPassword(event.target.value)
          }
        />

        <button
          type="submit"
          className="pr-save"
          disabled={
            busy ||
            loading ||
            !username.trim() ||
            !password
          }
        >
          {busy
            ? "Processing..."
            : hasCredentials
              ? "Reconnect MKKdata"
              : "Connect MKKdata"}
        </button>

      </form>

      {/* =================================
          REMOVE CONNECTION
      ================================= */}

      {hasCredentials && (
        <div
          style={{
            marginTop: 24,
            paddingTop: 20,
            borderTop: "1px solid #e2e8f0",
          }}
        >

          <h3>Remove MKKdata Connection</h3>

          <p className="pr-credential-footnote">
            Removing this connection will
            permanently delete the saved
            AccessToken from BrandSub.
            Your MKKdata account will not
            be deleted.
          </p>

          {/* REMOVE CONFIRMATION */}

          {confirmRemove && (
            <div
              className="pr-remove-warning"
              role="alert"
              style={{ marginTop: 12 }}
            >
              Are you sure you want to remove
              this connection? You will need
              to reconnect MKKdata before
              using its API services again.
            </div>
          )}

          {/* REMOVE BUTTONS */}

          <div
            className="pr-credential-actions"
            style={{ marginTop: 14 }}
          >

            <button
              type="button"
              className="pr-remove"
              disabled={busy || loading}
              onClick={() =>
                void removeMkkdata()
              }
            >
              {busy
                ? "Processing..."
                : confirmRemove
                  ? "Confirm Remove"
                  : "Remove Connection"}
            </button>

            {confirmRemove && (
              <button
                type="button"
                className="pr-refresh"
                disabled={busy || loading}
                onClick={() =>
                  setConfirmRemove(false)
                }
              >
                Cancel
              </button>
            )}

          </div>
        </div>
      )}

      {/* =================================
          ERROR MESSAGE
      ================================= */}

      {errorMessage && (
        <div
          className="pr-error"
          role="alert"
          style={{ marginTop: 18 }}
        >
          {errorMessage}
        </div>
      )}

      {/* =================================
          SUCCESS MESSAGE
      ================================= */}

      {message && (
        <div
          className="pr-success"
          role="status"
          style={{ marginTop: 18 }}
        >
          {message}
        </div>
      )}

      {/* =================================
          SECURITY NOTE
      ================================= */}

      <p
        className="pr-credential-footnote"
        style={{ marginTop: 18 }}
      >
        Your MKKdata credentials are used
        only to authenticate and generate
        an AccessToken. Your password is
        not stored in the BrandSub database.
        Live purchases are not enabled yet.
      </p>

    </section>
  );
}
