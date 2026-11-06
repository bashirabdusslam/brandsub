import {useEffect,useState} from "react";
const storageKey="brandsub-login-cooldown-v1";
function savedDeadline(){
 try{const value=Number(sessionStorage.getItem(storageKey));const now=Date.now();if(Number.isFinite(value)&&value>now&&value<=now+600000)return value;}catch{/* Backend remains authoritative if storage is unavailable. */}
 return 0;
}
export function useLoginCooldown(){
 const[until,setUntil]=useState(savedDeadline),[now,setNow]=useState(Date.now);
 useEffect(()=>{
  if(!until)return;
  const update=()=>setNow(Date.now());
  update();const timer=window.setInterval(update,1000);window.addEventListener("focus",update);
  return()=>{window.clearInterval(timer);window.removeEventListener("focus",update);};
 },[until]);
 useEffect(()=>{
  try{if(until>Date.now())sessionStorage.setItem(storageKey,String(until));else sessionStorage.removeItem(storageKey);}catch{/* UI storage is optional; server enforcement is mandatory. */}
 },[until,now]);
 const remaining=Math.max(0,Math.ceil((until-now)/1000));
 function apply(value:unknown){
  if(!value||typeof value!=="object")return;
  const item=value as {code?:unknown;retry_after_seconds?:unknown};
  if(!["login_locked","login_in_progress"].includes(String(item.code))||typeof item.retry_after_seconds!=="number"||!Number.isFinite(item.retry_after_seconds))return;
  const seconds=Math.min(600,Math.max(1,Math.ceil(item.retry_after_seconds)));
  const time=Date.now();setNow(time);setUntil(time+seconds*1000);
 }
 const label=`${Math.floor(remaining/60)}:${String(remaining%60).padStart(2,"0")}`;
 return {remaining,label,apply};
}
