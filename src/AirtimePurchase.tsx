import {archivePurchase} from "./CustomerPurchaseHistory";
import {useEffect,useRef,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {formatKobo} from "./BrandSubWallet";

type Network="mtn"|"airtel"|"glo"|"9mobile";
type Attempt={id:string;network:Network;phone:string;amount:string;submitted:boolean};
type Settings={is_enabled:boolean;min_amount_kobo:string;max_amount_kobo:string};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NETWORKS:Network[]=["mtn","airtel","glo","9mobile"];
const STATES=["created","queued","processing","successful","review","refunded"];
const labels:Record<Network,string>={mtn:"MTN",airtel:"Airtel",glo:"Glo","9mobile":"9mobile"};
function object(value:unknown):value is Record<string,unknown>{return !!value&&typeof value==="object"&&!Array.isArray(value);}
function kobo(value:unknown):value is string{return typeof value==="string"&&/^[1-9][0-9]{0,7}$/.test(value)&&BigInt(value)>=100n&&BigInt(value)<=10000000n&&BigInt(value)%100n===0n;}
function parseAttempt(value:unknown):Attempt{
  if(!object(value)||typeof value.id!=="string"||!UUID.test(value.id)||!NETWORKS.includes(value.network as Network)||typeof value.phone!=="string"||!/^0[789][0-9]{9}$/.test(value.phone)||!kobo(value.amount)||typeof value.submitted!=="boolean")throw new Error("Saved airtime details need review. Contact your provider before starting another order.");
  return value as Attempt;
}
function normalizePhone(value:string){const phone=value.trim();if(/^0[789][0-9]{9}$/.test(phone))return phone;if(/^\+?234[789][0-9]{9}$/.test(phone))return "0"+phone.replace(/^\+/,"").slice(3);throw new Error("Enter a valid Nigerian phone number.");}
function errorText(cause:unknown){return cause&&typeof cause==="object"&&"message"in cause?String(cause.message):"Could not confirm your airtime purchase. Keep the same request.";}

export default function AirtimePurchase(props:{db:SupabaseClient;businessId:string;network:string;phone:string;amount:string;onRefresh:()=>void;onBusy:(value:boolean)=>void}){
  const[attempt,setAttempt]=useState<Attempt|null>(null),[settings,setSettings]=useState<Settings|null>(null),[status,setStatus]=useState(""),[pin,setPin]=useState(""),[busy,setBusy]=useState(false),[ready,setReady]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[reload,setReload]=useState(0);
  const generation=useRef(0),storageKey=useRef(""),lock=useRef(false),refresh=useRef(props.onRefresh),onBusy=useRef(props.onBusy);
  refresh.current=props.onRefresh;onBusy.current=props.onBusy;
  const terminal=status==="successful"||status==="rejected"||status==="refunded";
  function markBusy(value:boolean){setBusy(value);onBusy.current(value);}
  async function check(item:Attempt,id:number){
    const result=await props.db.rpc("brandsub_customer_airtime_purchase_status",{p_business_id:props.businessId,p_client_request_id:item.id});
    if(result.error)throw result.error;
    const row=result.data;
    if(!object(row)||row.success!==true||row.business_id!==props.businessId||row.client_request_id!==item.id||typeof row.found!=="boolean")throw new Error("Airtime status could not be verified.");
    if(row.found&&(typeof row.purchase_id!=="string"||!UUID.test(row.purchase_id)||row.phone_number!==item.phone||row.network_code!==item.network||row.amount_kobo!==item.amount||!STATES.includes(String(row.status))))throw new Error("Recorded purchase details require provider review.");
    if(id!==generation.current)return;
    if(row.found){setStatus(String(row.status));setNotice(row.status==="successful"?"Airtime purchase successful.":row.status==="review"?"Your provider needs to review this purchase. Do not place another order for this attempt.":"Your purchase is awaiting confirmation. Check this saved request again.");refresh.current();}
    else{setStatus(item.submitted?"unconfirmed":"prepared");setNotice("No recorded purchase was found yet. Keep this request when checking or retrying.");}
  }
  useEffect(()=>{
    const id=++generation.current;setReady(false);setSettings(null);setAttempt(null);setStatus("");setPin("");setError("");setNotice("");
    void(async()=>{
      try{
        const auth=await props.db.auth.getUser();if(auth.error||!auth.data.user)throw new Error("Please sign in again.");
        if(id!==generation.current)return;
        storageKey.current=`brandsub-airtime-attempt:${props.businessId}:${auth.data.user.id}`;
        const stored=sessionStorage.getItem(storageKey.current);
        if(stored){const saved=parseAttempt(JSON.parse(stored));setAttempt(saved);setStatus(saved.submitted?"unconfirmed":"prepared");await check(saved,id);}
        if(id!==generation.current)return;
        setReady(true);
        const result=await props.db.rpc("brandsub_customer_airtime_settings",{p_business_id:props.businessId});if(result.error)throw result.error;
        const row=result.data;
        if(!object(row)||row.business_id!==props.businessId||typeof row.is_enabled!=="boolean"||!kobo(row.min_amount_kobo)||!kobo(row.max_amount_kobo)||BigInt(row.min_amount_kobo)>BigInt(row.max_amount_kobo))throw new Error("Your provider airtime settings could not be verified.");
        if(id===generation.current)setSettings(row as Settings);
      }catch(cause){if(id===generation.current)setError(errorText(cause));}
    })();
    return()=>{generation.current++;onBusy.current(false);};
  },[props.db,props.businessId,reload]);

  async function run(action:"prepare"|"send"|"check"|"clear"){
    if(lock.current||!ready)return;
    const id=generation.current;
    lock.current=true;markBusy(true);setError("");
    try{
      if(action==="clear"){
        if(!attempt)return;
        archivePurchase(storageKey.current,attempt,"airtime",labels[attempt.network]+" VTU",status);
        sessionStorage.removeItem(storageKey.current);setAttempt(null);setStatus("");setNotice("");return;
      }
      if(action==="prepare"){
        if(attempt)return;if(!settings?.is_enabled)throw new Error("Airtime purchases are not available from your provider yet.");
        const network=props.network.toLowerCase() as Network;if(!NETWORKS.includes(network))throw new Error("Select a valid network.");
        if(!/^[1-9][0-9]{0,5}$/.test(props.amount.trim()))throw new Error("Enter a whole-naira amount.");
        const amount=(BigInt(props.amount.trim())*100n).toString();
        if(!kobo(amount)||BigInt(amount)<BigInt(settings.min_amount_kobo)||BigInt(amount)>BigInt(settings.max_amount_kobo))throw new Error(`Choose an amount between ${formatKobo(settings.min_amount_kobo)} and ${formatKobo(settings.max_amount_kobo)}.`);
        const item:Attempt={id:crypto.randomUUID(),network,phone:normalizePhone(props.phone),amount,submitted:false};
        sessionStorage.setItem(storageKey.current,JSON.stringify(item));setAttempt(item);setStatus("prepared");setNotice("Check the network, recipient and total before confirming.");return;
      }
      if(!attempt)return;
      if(action==="check"){await check(attempt,id);return;}
      if(!["prepared","unconfirmed","queued"].includes(status))return;
      if(!/^[0-9]{4}$/.test(pin))throw new Error("Enter your four-digit transaction PIN.");
      const saved={...attempt,submitted:true};sessionStorage.setItem(storageKey.current,JSON.stringify(saved));setAttempt(saved);
      const result=await props.db.functions.invoke("brandsub-airtime-purchase",{timeout:45000,body:{business_id:props.businessId,client_request_id:attempt.id,network_code:attempt.network,phone_number:attempt.phone,amount_kobo:attempt.amount,pin}});
      if(id!==generation.current)return;
      if(result.error){
        let text="The result is unconfirmed. Check status or retry this same saved request.";
        setStatus("unconfirmed");
        if(result.error.context instanceof Response){try{const body=await result.error.context.clone().json();if(typeof body.message==="string")text=body.message;
          if(["incorrect_pin","pin_locked"].includes(body.code))setStatus("prepared");
          else if(["purchases_disabled","supplier_unavailable","amount_out_of_range","insufficient_balance","service_disabled","pin_required"].includes(body.code))setStatus("rejected");
        }catch{/* Keep the same saved request when a response is uncertain. */}}
        throw new Error(text);
      }
      const row=result.data;
      if(!object(row)||row.success!==true||row.client_request_id!==attempt.id||typeof row.purchase_id!=="string"||!UUID.test(row.purchase_id)||row.amount_kobo!==attempt.amount||!STATES.includes(String(row.status))){setStatus("unconfirmed");throw new Error("The result could not be verified. Check this saved purchase status.");}
      setStatus(String(row.status));setNotice(typeof row.message==="string"?row.message:"Check purchase status.");refresh.current();
    }catch(cause){if(id===generation.current)setError(errorText(cause));}
    finally{lock.current=false;if(id===generation.current){markBusy(false);setPin("");}}
  }
  return <div className="cd-fields">
    {!ready&&<p role="status">Loading airtime purchase…</p>}
    {settings&&!attempt&&<p>{settings.is_enabled?`Enter a whole-naira amount between ${formatKobo(settings.min_amount_kobo)} and ${formatKobo(settings.max_amount_kobo)}. The airtime amount is the total charged to your wallet.`:"Your provider has paused airtime purchases."}</p>}
    {attempt&&<dl className="cd-details"><div><dt>Network</dt><dd>{labels[attempt.network]}</dd></div><div><dt>Recipient</dt><dd>{attempt.phone}</dd></div><div><dt>Airtime amount</dt><dd>{formatKobo(attempt.amount)}</dd></div><div><dt>Total</dt><dd>{formatKobo(attempt.amount)}</dd></div><div><dt>Status</dt><dd>{status}</dd></div><div><dt>Order reference</dt><dd style={{overflowWrap:"anywhere"}}>{attempt.id}</dd></div></dl>}
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
    {!attempt&&<button type="button" className="cd-primary" disabled={busy||!ready||!settings?.is_enabled} onClick={()=>void run("prepare")}>Continue to PIN</button>}
    {attempt&&["prepared","unconfirmed","queued"].includes(status)&&<><label>Transaction PIN<input type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={pin} onChange={event=>setPin(event.target.value.replace(/[^0-9]/g,""))} disabled={busy}/></label><button type="button" className="cd-primary" disabled={busy||pin.length!==4} onClick={()=>void run("send")}>{busy?"Please wait…":status==="prepared"?"Confirm Airtime Purchase":"Retry Same Request"}</button></>}
    {attempt&&<button type="button" className="cd-link" disabled={busy||!ready} onClick={()=>void run("check")}>Check Purchase Status</button>}
    {attempt&&<p>You can start another purchase. This order remains in Purchase history and may still complete; the new order has a separate confirmation and charge.</p>}
    {attempt&&<button type="button" className="cd-link" disabled={busy} onClick={()=>void run("clear")}>{terminal||attempt.submitted?"Start New Purchase":"Change Details"}</button>}
    {!settings&&<button type="button" className="cd-link" disabled={busy} onClick={()=>setReload(value=>value+1)}>Reload Airtime Setup</button>}
  </div>;
}
