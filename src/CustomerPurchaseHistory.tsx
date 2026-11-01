import {useEffect,useRef,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {formatKobo} from "./BrandSubWallet";
type Saved={id:string;service:"data"|"airtime";phone:string;amount:string;description:string;status:string;created_at:string};
export function archivePurchase(key:string,item:{id:string;phone:string;amount:string},service:"data"|"airtime",description:string,status:string){
 // Scope archive to the same business and authenticated user as the active request.
 const archiveKey=key.replace(/^brandsub-(data|airtime)-attempt:/,"brandsub-purchase-archive:");
 if(archiveKey===key)throw new Error("Purchase archive unavailable.");
 const rows:Saved[]=JSON.parse(sessionStorage.getItem(archiveKey)??"[]");
 if(!Array.isArray(rows))throw new Error("Saved purchase history needs review.");
 sessionStorage.setItem(archiveKey,JSON.stringify([...rows.filter(r=>r.id!==item.id||r.service!==service),{id:item.id,service,phone:item.phone,amount:item.amount,description,status,created_at:new Date().toISOString()}]));
}
export default function CustomerPurchaseHistory({db,businessId}:{db:SupabaseClient;businessId:string}){
 const[rows,setRows]=useState<Saved[]>([]),[error,setError]=useState(""),[busy,setBusy]=useState(false),[offset,setOffset]=useState(0),[reload,setReload]=useState(0),[more,setMore]=useState(false);const generation=useRef(0);
 useEffect(()=>{const id=++generation.current;setBusy(true);setError("");void(async()=>{try{
  const auth=await db.auth.getUser();if(auth.error||!auth.data.user)throw new Error("Please sign in again.");
  const r=await db.rpc("brandsub_customer_purchase_history",{p_business_id:businessId,p_offset:offset});if(r.error)throw r.error;if(!Array.isArray(r.data?.orders))throw new Error("Invalid purchase history.");
  const list:Saved[]=r.data.orders.map((x:{client_request_id:string;service:"data"|"airtime";phone_number:string;amount_kobo:string;description:string;status:string;created_at:string})=>({id:x.client_request_id,service:x.service,phone:x.phone_number,amount:x.amount_kobo,description:x.description,status:x.status,created_at:x.created_at}));
  if(offset===0){const stored:Saved[]=JSON.parse(sessionStorage.getItem(`brandsub-purchase-archive:${businessId}:${auth.data.user.id}`)??"[]");for(const x of stored)if(!list.some(r=>r.id===x.id&&r.service===x.service))list.push(x);}
  if(id===generation.current){setRows(list);setMore(r.data.orders.length===50);}
 }catch(e){if(id===generation.current)setError(e&&typeof e==="object"&&"message"in e?String(e.message):"Could not load purchase history.");}finally{if(id===generation.current)setBusy(false);}})();return()=>{generation.current++;};},[db,businessId,offset,reload]);
 async function check(row:Saved){setBusy(true);setError("");try{const r=await db.rpc(row.service==="data"?"brandsub_customer_data_purchase_status":"brandsub_customer_airtime_purchase_status",{p_business_id:businessId,p_client_request_id:row.id});if(r.error)throw r.error;if(r.data?.success!==true||r.data.client_request_id!==row.id||r.data.business_id!==businessId)throw new Error("Could not verify purchase.");if(!r.data.found)throw new Error("No server record found for this reference yet. It remains saved here.");setRows(v=>v.map(x=>x.id===row.id&&x.service===row.service?{...x,status:r.data.status}:x));}catch(e){setError(e&&typeof e==="object"&&"message"in e?String(e.message):"Could not check purchase.");}finally{setBusy(false);}}
 return <section className="cd-card"><div className="cd-section-title"><h2>Purchase history</h2><button className="cd-link" disabled={busy} onClick={()=>setReload(v=>v+1)}>Refresh Purchases</button></div><p>Delivery status is shown separately from wallet activity. Pending orders remain here when you start another purchase.</p>{error&&<p role="alert">{error}</p>}{busy&&<p role="status">Loading…</p>}{!busy&&!rows.length&&!error&&<p>No purchases yet.</p>}{rows.map(r=><article key={r.service+r.id} style={{padding:"14px 0",borderBottom:"1px solid currentColor",overflowWrap:"anywhere"}}><strong>{r.description} · {formatKobo(r.amount)}</strong><p>{r.phone} · {r.status}</p><small>{r.service} · {r.id}</small><br/><button className="cd-link" disabled={busy} onClick={()=>void check(r)}>Check This Order</button></article>)}<div className="cd-section-title"><button disabled={busy||offset===0} onClick={()=>setOffset(v=>Math.max(0,v-50))}>Previous</button><button disabled={busy||!more} onClick={()=>setOffset(v=>v+50)}>Next</button></div></section>;
}
