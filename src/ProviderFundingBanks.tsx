import { useEffect, useRef, useState } from "react";
import { supabase } from "./lib/supabase";
import "./ProviderCommerce.css";

const BANKS = ["9PSB", "SAFEHAVEN", "PROVIDUS"] as const;
type Bank = typeof BANKS[number];
const labels: Record<Bank, string> = { "9PSB": "9PSB", SAFEHAVEN: "Safehaven", PROVIDUS: "Providus" };
function parse(value: unknown, businessId: string): Bank[] {
  if (!value || typeof value !== "object") throw new Error("Invalid funding settings response.");
  const item = value as { business_id?: unknown; allowed_banks?: unknown };
  if (item.business_id !== businessId || !Array.isArray(item.allowed_banks) ||
    !item.allowed_banks.every((bank: unknown) => BANKS.includes(bank as Bank))) {
    throw new Error("Could not verify your provider funding banks.");
  }
  return BANKS.filter((bank) => (item.allowed_banks as unknown[]).includes(bank));
}
function message(error: unknown) {
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") return error.message;
  return "Unable to update funding banks. Please try again.";
}

export default function ProviderFundingBanks({ businessId }: { businessId: string }) {
  const [selected, setSelected] = useState<Bank[]>([]);
  const [saved, setSaved] = useState<Bank[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  const generation = useRef(0);
  const lock = useRef(false);

  useEffect(() => {
    const id = ++generation.current;
    setLoading(true); setSaved(null); setSelected([]); setError(""); setNotice("");
    void (async () => {
      try {
        const result = await supabase.rpc("brandsub_owner_funding_banks_get", { p_business_id: businessId });
        if (result.error) throw result.error;
        const banks = parse(result.data, businessId);
        if (id === generation.current) { setSaved(banks); setSelected(banks); }
      } catch (cause) { if (id === generation.current) setError(message(cause)); }
      finally { if (id === generation.current) setLoading(false); }
    })();
    return () => { generation.current++; };
  }, [businessId, retry]);

  async function save() {
    if (lock.current || loading || saved === null) return;
    const id = generation.current;
    const requested = [...selected];
    lock.current = true; setSaving(true); setError(""); setNotice("");
    try {
      const result = await supabase.rpc("brandsub_owner_funding_banks_save", { p_business_id: businessId, p_allowed_banks: requested });
      if (result.error) throw result.error;
      const banks = parse(result.data, businessId);
      if (result.data?.success !== true || banks.join() !== requested.join()) throw new Error("The server did not confirm your selected banks.");
      if (id === generation.current) { setSaved(banks); setSelected(banks); setNotice("Customer funding banks saved."); }
    } catch (cause) { if (id === generation.current) setError(message(cause)); }
    finally { lock.current = false; if (id === generation.current) setSaving(false); }
  }

  return <section className="pc-panel" aria-label="Customer funding banks">
    <h2>Customer Funding Banks</h2>
    <p>Select the Billstack banks customers can use to request a new account. Your Billstack key must be saved above.</p>
    {loading ? <p role="status">Loading funding settings…</p> : <fieldset disabled={saving || saved === null}>
      <legend>Available banks</legend>
      <div className="pc-bank-options">{BANKS.map((bank) => <label key={bank}>
        <input type="checkbox" checked={selected.includes(bank)} onChange={(event) => {
          const enabled = event.target.checked;
          setSelected((current) => BANKS.filter((item) => item === bank ? enabled : current.includes(item)));
          setNotice("");
        }} /> <span>{labels[bank]}</span>
      </label>)}</div>
    </fieldset>}
    <p className="pc-note">Existing customer accounts stay visible and continue to receive transfers. Selecting no banks pauses new account requests. Bank availability also depends on your Billstack account.</p>
    {error && <p className="pc-error" role="alert">{error}</p>}
    {notice && <p className="pc-success" role="status">{notice}</p>}
    <div className="pc-actions">
      <button type="button" disabled={loading || saving || saved === null || selected.join() === saved.join()} onClick={() => void save()}>{saving ? "Saving…" : "Save Funding Banks"}</button>
      <button type="button" disabled={loading || saving} onClick={() => setRetry((value) => value + 1)}>Refresh</button>
    </div>
  </section>;
}
