import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

type Props = {
  db: SupabaseClient;
  businessId: string;
  onBusy: (busy: boolean) => void;
};

export default function CustomerPinSettings({
  db,
  businessId,
  onBusy,
}: Props) {
  const [hasPin, setHasPin] = useState<boolean | null>(null);
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  const lock = useRef(false);
  const generation = useRef(0);

  useEffect(() => {
    onBusy(saving);
    return () => onBusy(false);
  }, [saving, onBusy]);

  useEffect(() => {
    const id = ++generation.current;
    setLoading(true);
    setHasPin(null);
    setError("");
    setNotice("");
    setCurrentPin("");
    setNewPin("");
    setConfirmation("");

    async function load() {
      try {
        const { data, error: rpcError } = await db.rpc(
          "brandsub_customer_pin_status",
          { p_business_id: businessId },
        );

        if (rpcError) throw new Error(rpcError.message);

        if (
          data?.success !== true ||
          data.business_id !== businessId ||
          typeof data.has_pin !== "boolean"
        ) {
          throw new Error("Could not confirm your PIN status.");
        }

        if (generation.current !== id) return;
        setHasPin(data.has_pin);

        if (data.locked === true) {
          setError(
            "PIN changes are temporarily locked. Please try again later.",
          );
        }
      } catch (e) {
        if (generation.current === id) {
          setError(
            e instanceof Error ? e.message : "Could not load PIN settings.",
          );
        }
      } finally {
        if (generation.current === id) setLoading(false);
      }
    }

    void load();
    return () => {
      generation.current++;
    };
  }, [db, businessId, reload]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || loading || hasPin === null) return;

    setError("");
    setNotice("");

    if (!/^[0-9]{4}$/.test(newPin)) {
      setError("Enter exactly four digits for your new PIN.");
      return;
    }

    if (newPin !== confirmation) {
      setError("Your new PIN and confirmation do not match.");
      return;
    }

    if (hasPin && !/^[0-9]{4}$/.test(currentPin)) {
      setError("Enter your current four-digit PIN.");
      return;
    }

    const id = generation.current;
    lock.current = true;
    setSaving(true);

    try {
      const { data, error: rpcError } = await db.rpc(
        "brandsub_customer_pin_save",
        {
          p_business_id: businessId,
          p_new_pin: newPin,
          p_current_pin: hasPin ? currentPin : null,
        },
      );

      if (generation.current !== id) return;
      if (rpcError) throw new Error(rpcError.message);

      if (data?.success !== true) {
        throw new Error(
          typeof data?.message === "string"
            ? data.message
            : "PIN could not be saved.",
        );
      }

      if (data.business_id !== businessId || data.has_pin !== true) {
        throw new Error("The server did not confirm your PIN settings.");
      }

      setHasPin(true);
      setNotice(
        hasPin
          ? "Your transaction PIN has been changed."
          : "Your transaction PIN has been created.",
      );
    } catch (e) {
      if (generation.current === id) {
        setError(
          e instanceof Error ? e.message : "PIN could not be saved.",
        );
      }
    } finally {
      lock.current = false;
      if (generation.current === id) {
        setSaving(false);
        setCurrentPin("");
        setNewPin("");
        setConfirmation("");
      }
    }
  }

  if (loading) {
    return <p role="status">Loading PIN settings…</p>;
  }

  if (hasPin === null) {
    return (
      <div>
        <p role="alert">{error}</p>
        <button
          type="button"
          className="cd-primary"
          onClick={() => setReload((value) => value + 1)}
        >
          Try Again
        </button>
      </div>
    );
  }

  return (
    <form className="cd-fields" onSubmit={(event) => void submit(event)}>
      <p>
        {hasPin
          ? "Enter your current PIN and choose a new four-digit PIN."
          : "Create a four-digit transaction PIN for this provider account."}
      </p>

      {hasPin && (
        <label>
          Current PIN
          <input
            type="password"
            inputMode="numeric"
            autoComplete="off"
            pattern="[0-9]{4}"
            maxLength={4}
            value={currentPin}
            onChange={(event) =>
              setCurrentPin(event.target.value.replace(/[^0-9]/g, ""))
            }
            disabled={saving}
            required
          />
        </label>
      )}

      <label>
        New PIN
        <input
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          pattern="[0-9]{4}"
          maxLength={4}
          value={newPin}
          onChange={(event) =>
            setNewPin(event.target.value.replace(/[^0-9]/g, ""))
          }
          disabled={saving}
          required
        />
      </label>

      <label>
        Confirm New PIN
        <input
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          pattern="[0-9]{4}"
          maxLength={4}
          value={confirmation}
          onChange={(event) =>
            setConfirmation(event.target.value.replace(/[^0-9]/g, ""))
          }
          disabled={saving}
          required
        />
      </label>

      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}

      <button type="submit" className="cd-primary" disabled={saving}>
        {saving ? "Saving…" : hasPin ? "Change PIN" : "Create PIN"}
      </button>
    </form>
  );
}