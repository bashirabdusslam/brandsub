import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { errText } from "./data";

/**
 * Same idempotent request pattern as ProviderCustomerManagement (shares its sessionStorage key):
 * the request id is saved before sending, so a retry after a lost response re-sends the SAME id
 * and the server's brandsub_owner_manage dedupes it.
 */
export type Intent = { id: string; action: string; payload: Record<string, unknown>; label: string; sent?: boolean };

export function useOwnerIntent(businessId: string, onBusy: (b: boolean) => void, onDone: () => void) {
  const [intent, setIntent] = useState<Intent | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const key = useRef("");
  const lock = useRef(false);
  const busyCb = useRef(onBusy); busyCb.current = onBusy;
  const doneCb = useRef(onDone); doneCb.current = onDone;
  useEffect(() => {
    let off = false;
    void supabase.auth.getUser().then(({ data }) => {
      if (off || !data.user) return;
      key.current = `brandsub-owner-intent:${businessId}:${data.user.id}`;
      try { const saved = sessionStorage.getItem(key.current); if (saved) setIntent(JSON.parse(saved) as Intent); } catch { setError("A saved request needs review before you repeat it."); }
    });
    return () => { off = true; busyCb.current(false); };
  }, [businessId]);
  function prepare(action: string, payload: Record<string, unknown>, label: string) {
    if (intent || busy) return;
    if (!key.current) { setError("Wait for your owner session to load."); return; }
    const item = { id: crypto.randomUUID(), action, payload, label };
    try { sessionStorage.setItem(key.current, JSON.stringify(item)); } catch { /* still in memory */ }
    setIntent(item); setError(""); setMessage("");
  }
  function cancel() {
    if (!intent || intent.sent || busy) return;
    try { sessionStorage.removeItem(key.current); } catch { /* ignore */ }
    setIntent(null); setError("");
  }
  async function confirm() {
    if (!intent || lock.current) return;
    lock.current = true; setBusy(true); busyCb.current(true); setError("");
    try {
      const sent = { ...intent, sent: true };
      sessionStorage.setItem(key.current, JSON.stringify(sent)); setIntent(sent);
      const r = await supabase.rpc("brandsub_owner_manage", { p_business_id: businessId, p_request_id: intent.id, p_action: intent.action, p_payload: intent.payload });
      if (r.error) {
        if (/^(22|23)/.test(r.error.code) || r.error.code === "42501") { const back = { ...intent, sent: false }; sessionStorage.setItem(key.current, JSON.stringify(back)); setIntent(back); }
        throw r.error;
      }
      if (r.data?.success !== true || typeof r.data.action_id !== "string") throw new Error("The result was not confirmed. Retry the same request.");
      sessionStorage.removeItem(key.current); setIntent(null); setMessage("Saved successfully."); doneCb.current();
    } catch (e) { setError(errText(e) + " Retry the saved request to confirm its result."); }
    finally { lock.current = false; setBusy(false); busyCb.current(false); }
  }
  return { intent, busy, error, message, prepare, cancel, confirm, setError };
}

export function nairaToKobo(value: string): string {
  if (!/^(0|[1-9][0-9]{0,8})(\.[0-9]{1,2})?$/.test(value.trim())) throw new Error("Enter a valid amount with up to two decimals.");
  const [w, f = ""] = value.trim().split(".");
  const k = BigInt(w) * 100n + BigInt(f.padEnd(2, "0"));
  if (k <= 0n || k > 10000000000n) throw new Error("Enter an amount up to ₦100,000,000.");
  return String(k);
}
