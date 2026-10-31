import {useEffect,useRef,useState} from "react";
import {supabase} from "./lib/supabase";
import "./ProviderCommerce.css";
type Setup={business_id:string;is_enabled:boolean;min_amount_kobo:string;max_amount_kobo:string;provider_code:string|null;connection_ready:boolean;service_enabled:boolean;published:boolean};
function parse(value:unknown,businessId:string):Setup{
 if(!value||typeof value!=="object"||Array.isArray(value))throw new Error("Invalid airtime setup response.");
 const row=value as Record<string,unknown>;
 const amount=(v:unknown)=>typeof v==="string"&&/^[1-9][0-9]{0,7}$/.test(v)&&BigInt(v)>=100n&&BigInt(v)<=10000000n&&BigInt(v)%100n===0n;
 if(row.business_id!==businessId||typeof row.is_enabled!=="boolean"||!amount(row.min_amount_kobo)||!amount(row.max_amount_kobo)||BigInt(String(row.min_amount_kobo))>BigInt(String(row.max_amount_kobo))||
   !(row.provider_code===null||typeof row.provider_code==="string")||typeof row.connection_ready!=="boolean"||typeof row.service_enabled!=="boolean"||typeof row.published!=="boolean")throw new Error("Could not verify airtime settings.");
 return row as Setup;
}
function message(error:unknown){return error&&typeof error==="object"&&"message"in error?String(error.message):"Unable to save airtime settings.";}
export default function ProviderAirtimeSettings({businessId}:{businessId:string}){
 const[setup,setSetup]=useState<Setup|null>(null),[enabled,setEnabled]=useState(false),[minimum,setMinimum]=useState("100"),[maximum,setMaximum]=useState("5000"),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[retry,setRetry]=useState(0);
 const generation=useRef(0),lock=useRef(false);
 function apply(row:Setup){setSetup(row);setEnabled(row.is_enabled);setMinimum(String(Number(row.min_amount_kobo)/100));setMaximum(String(Number(row.max_amount_kobo)/100));}
 useEffect(()=>{
  const id=++generation.current;setLoading(true);setSetup(null);setError("");setNotice("");
  void(async()=>{try{const result=await supabase.rpc("brandsub_owner_airtime_settings_get",{p_business_id:businessId});if(result.error)throw result.error;const next=parse(result.data,businessId);if(id===generation.current)apply(next);}catch(cause){if(id===generation.current)setError(message(cause));}finally{if(id===generation.current)setLoading(false);}})();
  return()=>{generation.current++;};
 },[businessId,retry]);
 const ready=setup?.provider_code==="mkkdata"&&setup.connection_ready&&setup.service_enabled&&setup.published;
 const dirty=!!setup&&(enabled!==setup.is_enabled||minimum!==String(Number(setup.min_amount_kobo)/100)||maximum!==String(Number(setup.max_amount_kobo)/100));
 async function save(){
  if(!setup||loading||lock.current)return;
  if(!/^[1-9][0-9]{0,5}$/.test(minimum)||!/^[1-9][0-9]{0,5}$/.test(maximum)||Number(maximum)>100000||Number(minimum)>Number(maximum)){setError("Enter whole-naira limits between 1 and 100000, with minimum no higher than maximum.");return;}
  const id=generation.current,expectedEnabled=enabled,expectedMin=Number(minimum),expectedMax=Number(maximum);
  lock.current=true;setSaving(true);setError("");setNotice("");
  try{const result=await supabase.rpc("brandsub_owner_airtime_settings_save",{p_business_id:businessId,p_is_enabled:expectedEnabled,p_min_naira:expectedMin,p_max_naira:expectedMax,p_expected_provider_code:setup.provider_code});if(result.error)throw result.error;const row=parse(result.data,businessId);
   if(result.data?.success!==true||row.is_enabled!==expectedEnabled||Number(row.min_amount_kobo)!==expectedMin*100||Number(row.max_amount_kobo)!==expectedMax*100)throw new Error("The server did not confirm your airtime settings.");
   if(id===generation.current){apply(row);setNotice(row.is_enabled?"Airtime purchases enabled.":"New airtime purchases paused.");}
  }catch(cause){if(id===generation.current)setError(message(cause));}finally{lock.current=false;if(id===generation.current)setSaving(false);}
 }
 return <section className="pc-panel" aria-label="Airtime purchase settings">
  <div className="pc-heading"><div><h2>Airtime Purchases</h2><p>Offer MKKdata VTU airtime to your customers. ₦100 airtime costs ₦100 from the customer wallet.</p></div><button type="button" disabled={loading||saving} onClick={()=>setRetry(value=>value+1)}>Refresh Airtime Setup</button></div>
  {loading&&<p role="status">Loading airtime setup…</p>}
  {setup&&<><dl className="pc-summary"><div><dt>Airtime supplier</dt><dd>{setup.provider_code==="mkkdata"?"MKKdata":setup.provider_code?"Choose MKKdata in API Providers":"Not selected"}</dd></div><div><dt>New purchases</dt><dd>{setup.is_enabled?"Enabled":"Paused"}</dd></div></dl>
   {!ready&&<p className="pc-note">Complete setup: {setup.provider_code!=="mkkdata"?"select MKKdata for Airtime in API Providers; ":""}{!setup.connection_ready?"connect your supplier; ":""}{!setup.service_enabled?"enable Airtime above; ":""}{!setup.published?"publish your store.":""}</p>}
   <div className="pc-summary"><label>Minimum airtime (₦)<input type="number" min="1" max="100000" step="1" value={minimum} onChange={event=>setMinimum(event.target.value)} disabled={saving} style={{width:"100%",minHeight:44,boxSizing:"border-box",marginTop:8,padding:10}}/></label><label>Maximum airtime (₦)<input type="number" min="1" max="100000" step="1" value={maximum} onChange={event=>setMaximum(event.target.value)} disabled={saving} style={{width:"100%",minHeight:44,boxSizing:"border-box",marginTop:8,padding:10}}/></label></div>
   <label style={{display:"flex",gap:10,alignItems:"center",marginBottom:20}}><input type="checkbox" checked={enabled} disabled={saving||(!ready&&!enabled)} onChange={event=>setEnabled(event.target.checked)}/>Enable customer airtime purchases</label>
   <div className="pc-actions"><button type="button" disabled={saving||!dirty||(enabled&&!ready)} onClick={()=>void save()}>{saving?"Saving…":"Save Airtime Settings"}</button></div>
   <p className="pc-note">Keep your MKKdata wallet funded. An uncertain delivery result is held for review; retrying the same order does not send another recharge.</p>
  </>}
  {error&&<p className="pc-error" role="alert">{error}</p>}{notice&&<p className="pc-success" role="status">{notice}</p>}
 </section>;
}
