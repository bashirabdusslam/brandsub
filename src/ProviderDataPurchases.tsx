import { useEffect, useRef, useState } from "react";
import { supabase } from "./lib/supabase";
import "./ProviderCommerce.css";

type Setup = {business_id: string; data_enabled: boolean; provider_code: "mkkdata" | "smeplug" | null; connection_ready: boolean; service_enabled: boolean; published: boolean; eligible_plans: number};
function parse(value: unknown, businessId: string): Setup {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid purchase settings response.");
  const row = value as Record<string, unknown>;
  if (row.business_id !== businessId || typeof row.data_enabled !== "boolean" ||
    ![null, "mkkdata", "smeplug"].includes(row.provider_code as string | null) ||
    typeof row.connection_ready !== "boolean" || typeof row.service_enabled !== "boolean" ||
    typeof row.published !== "boolean" || typeof row.eligible_plans !== "number" ||
    !Number.isSafeInteger(row.eligible_plans) || row.eligible_plans < 0) throw new Error("Could not verify purchase settings.");
  return row as Setup;
}
function errorText(cause: unknown) {
  return cause && typeof cause === "object" && "message" in cause ? String(cause.message) : "Unable to update purchases. Please try again.";
}
export default function ProviderDataPurchases({ businessId }: {businessId: string}) {
  const [setup,setSetup] = useState<Setup | null>(null);
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [refresh,setRefresh] = useState(0);
  const generation = useRef(0);
  const lock = useRef(false);
  useEffect(() => {
    const id = ++generation.current;
    setLoading(true); setSetup(null); setError(""); setNotice("");
    void (async () => {
      try {
        const result = await supabase.rpc("brandsub_owner_data_purchase_settings_get", {p_business_id:businessId});
        if (result.error) throw result.error;
        const next = parse(result.data,businessId);
        if (id === generation.current) setSetup(next);
      } catch(cause) {if (id === generation.current) setError(errorText(cause));}
      finally {if (id === generation.current) setLoading(false);}
    })();
    return () => {generation.current++;};
  },[businessId,refresh]);
  const ready = !!setup?.provider_code && setup.connection_ready && setup.service_enabled && setup.published && setup.eligible_plans > 0;
  async function change() {
    if (!setup || lock.current || loading) return;
    const enabled = !setup.data_enabled;
    const supplier = setup.provider_code;
    const id = generation.current;
    lock.current=true; setBusy(true); setError(""); setNotice("");
    try {
      const result=await supabase.rpc("brandsub_owner_data_purchase_settings_save", {p_business_id:businessId,p_data_enabled:enabled,p_expected_provider_code:supplier});
      if(result.error) throw result.error;
      const next=parse(result.data,businessId);
      if(result.data?.success!==true || next.data_enabled!==enabled) throw new Error("The server did not confirm this change.");
      if(id===generation.current){setSetup(next);setNotice(enabled?"Customer data purchases enabled.":"New data purchases paused. Existing orders keep their recorded status.");}
    }catch(cause){if(id===generation.current)setError(errorText(cause));}
    finally{lock.current=false;if(id===generation.current)setBusy(false);}
  }
  async function testSmeplug() {
    if(lock.current || loading || setup?.provider_code!=="smeplug") return;
    const id=generation.current;
    lock.current=true;setBusy(true);setError("");setNotice("");
    try {
      const {data:auth,error:authError}=await supabase.auth.getSession();
      if(authError||!auth.session)throw new Error("Please sign in again.");
      const result=await supabase.functions.invoke("brandsub-smeplug-test",{body:{business_id:businessId},headers:{Authorization:`Bearer ${auth.session.access_token}`}});
      if(result.error){
        let detail="SMEPlug connection could not be verified.";
        if(result.error.context instanceof Response){try{const body=await result.error.context.json();if(typeof body.message==="string")detail=body.message;}catch{/* Keep the safe fallback. */}}
        throw new Error(detail);
      }
      if(result.data?.success!==true||result.data.business_id!==businessId||result.data.provider_code!=="smeplug"||result.data.connected!==true)throw new Error("Could not confirm your supplier connection.");
      if(id===generation.current)setRefresh(value=>value+1);
    }catch(cause){if(id===generation.current)setError(errorText(cause));}
    finally{lock.current=false;if(id===generation.current)setBusy(false);}
  }
  return <section className="pc-panel" aria-label="Live data purchases">
    <div className="pc-heading"><div><h2>Data Purchases</h2><p>Enable customers to buy confirmed plans using their wallet balance and transaction PIN.</p></div>
      <button type="button" disabled={loading||busy} onClick={()=>setRefresh(value=>value+1)}>Refresh Purchase Setup</button></div>
    {loading&&<p role="status">Checking purchase settings…</p>}
    {setup&&<>
      <dl className="pc-summary"><div><dt>Supplier</dt><dd>{setup.provider_code==="mkkdata"?"MKKdata":setup.provider_code==="smeplug"?"SMEPlug":"Not selected"}</dd></div><div><dt>New purchases</dt><dd>{setup.data_enabled?"Enabled":"Paused"}</dd></div></dl>
      {!ready&&<p className="pc-note">Complete setup: {!setup.provider_code?"choose a supplier; ":""}{!setup.connection_ready?"connect and test its API; ":""}{!setup.service_enabled?"enable Buy Data; ":""}{!setup.published?"publish your store; ":""}{setup.eligible_plans<1?"enable a confirmed plan with a valid supplier plan ID and price.":""}</p>}
      {setup.provider_code==="smeplug"&&<p><button type="button" disabled={busy} onClick={()=>void testSmeplug()}>Test SMEPlug Connection</button></p>}
      <div className="pc-actions"><button type="button" disabled={busy||(!setup.data_enabled&&!ready)} onClick={()=>void change()}>{busy?"Saving…":setup.data_enabled?"Pause Data Purchases":"Enable Data Purchases"}</button></div>
      <p className="pc-note">The server checks your supplier, plan and balance for each new order. Unconfirmed supplier responses require review; they are not automatically resent or refunded.</p>
    </>}
    {error&&<p className="pc-error" role="alert">{error}</p>}{notice&&<p className="pc-success" role="status">{notice}</p>}
  </section>;
}
