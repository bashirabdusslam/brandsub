import {createContext,useContext,useEffect,useRef,useState} from "react";
import type {ReactNode} from "react";
import {formatKobo} from "./BrandSubWallet";
export const PurchaseBrand = createContext({name:"BrandSub",logo:null as string|null});
export function purchaseState(status:string){
 if(status==="successful")return {label:"Successful",title:"Purchase successful",tone:"success",icon:"✓",text:"Your purchase has been confirmed."};
 if(status==="refunded")return {label:"Refunded",title:"Payment refunded",tone:"refund",icon:"↶",text:"This purchase was refunded to your wallet."};
 if(["failed","rejected"].includes(status))return {label:status==="failed"?"Failed":"Not completed",title:"Purchase not completed",tone:"failed",icon:"!",text:"Check the details below before starting a new purchase."};
 if(status==="prepared")return {label:"Ready to confirm",title:"Confirm your purchase",tone:"prepared",icon:"→",text:"Review the recipient and amount before paying."};
 return {label:status==="review"?"Under review":"Awaiting confirmation",title:status==="review"?"Purchase under review":"Awaiting confirmation",tone:"pending",icon:"◷",text:"Delivery is not confirmed yet. Check this order's status before buying the same item again."};
}
export function PurchaseStatus({status}:{status:string}){const state=purchaseState(status);return <span className={`cp-status cp-${state.tone}`}>{state.label}</span>;}
export function PurchaseReceipt({status,amount,phone,description,reference,network,date,verified=false}:{status:string;amount:string;phone:string;description:string;reference:string;network?:string;date?:string;verified?:boolean}){
 const receipt=useRef<HTMLElement>(null);
 useEffect(()=>{const panel=receipt.current?.closest(".cp-purchase-dialog")?.querySelector(".cd-sheet-body");if(panel)panel.scrollTop=0;},[status]);
 const brand=useContext(PurchaseBrand),state=purchaseState(status);const[feedback,setFeedback]=useState("");
 const[failedLogo,setFailedLogo]=useState("");
 const formattedDate=date&&!Number.isNaN(Date.parse(date))?new Intl.DateTimeFormat("en-NG",{dateStyle:"medium",timeStyle:"short"}).format(new Date(date)):null;
 async function share(){
  if(status!=="successful"||!verified)return;
  const text=[brand.name,"Transaction receipt","Status: Successful",`Amount: ${formatKobo(amount)}`,`Purchase: ${description}`,network?`Network: ${network}`:"",`Recipient: ${phone}`,formattedDate?`Date: ${formattedDate}`:"",`Order reference: ${reference}`].filter(Boolean).join("\n");
  try{if(navigator.share)await navigator.share({title:`${brand.name} receipt`,text});else if(navigator.clipboard){await navigator.clipboard.writeText(text);setFeedback("Receipt details copied.");}else setFeedback("Sharing is unavailable on this device.");}
  catch(e){if(!(e instanceof DOMException&&e.name==="AbortError"))setFeedback("Could not share. Please try again.");}
 }
 return <section ref={receipt} className={`cp-receipt cp-${state.tone}`} aria-label="Purchase receipt">
  <div className="cp-receipt-brand">{brand.logo&&brand.logo!==failedLogo?<img src={brand.logo} alt="" onError={()=>setFailedLogo(brand.logo??"")}/>:<span aria-hidden="true">{brand.name.slice(0,1)}</span>}<strong>{brand.name}</strong></div>
  <div className="cp-result-icon" aria-hidden="true">{state.icon}</div><h3>{state.title}</h3><p className="cp-result-help">{state.text}</p>
  <strong className="cp-receipt-amount">{formatKobo(amount)}</strong><PurchaseStatus status={status}/>
  <dl className="cp-receipt-details"><div><dt>Purchase</dt><dd>{description}</dd></div>{network&&<div><dt>Network</dt><dd>{network}</dd></div>}<div><dt>Recipient</dt><dd>{phone}</dd></div>{formattedDate&&<div><dt>Date & time</dt><dd>{formattedDate}</dd></div>}<div className="cp-reference"><dt>Order reference</dt><dd>{reference}</dd></div></dl>
  {status==="successful"&&verified&&<button type="button" className="cd-primary cp-share" onClick={()=>void share()}>Share receipt</button>}
  {feedback&&<p role="status">{feedback}</p>}
 </section>;
}
export function PurchasePin({value,onChange,busy,onPay,buttonLabel}:{value:string;onChange:(value:string)=>void;busy:boolean;onPay:()=>void;buttonLabel:string}){
 const[open,setOpen]=useState(false);
 return <div className="cp-pin-step">{!open?<button type="button" className="cd-primary" disabled={busy} onClick={()=>setOpen(true)}>Enter transaction PIN</button>:<>
  <h3>Enter your PIN</h3><p>Use your four-digit transaction PIN to confirm this payment.</p>
  <label className="cp-pin-label">Transaction PIN<input aria-label="Transaction PIN" type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={value} disabled={busy} onChange={e=>onChange(e.target.value.replace(/[^0-9]/g,""))}/></label>
  <div className="cp-keypad">{["1","2","3","4","5","6","7","8","9","clear","0","delete"].map(digit=><button type="button" key={digit} aria-label={digit==="delete"?"Delete last PIN digit":digit==="clear"?"Clear PIN":`PIN digit ${digit}`} disabled={busy} onClick={()=>onChange(digit==="clear"?"":digit==="delete"?value.slice(0,-1):value.length<4?value+digit:value)}>{digit==="delete"?"⌫":digit==="clear"?"Clear":digit}</button>)}</div>
  <button type="button" className="cd-primary" disabled={busy||value.length!==4} onClick={onPay}>{busy?"Confirming…":buttonLabel}</button><button type="button" className="cd-link" disabled={busy} onClick={()=>{onChange("");setOpen(false);}}>Back to details</button>
 </>}</div>;
}
export function PurchaseActions({children}:{children:ReactNode}){return <div className="cp-order-actions">{children}</div>;}
