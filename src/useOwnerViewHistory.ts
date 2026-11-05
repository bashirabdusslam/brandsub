import {useLayoutEffect,useRef,useState} from "react";
import {App} from "@capacitor/app";
import {Capacitor} from "@capacitor/core";
import type {PluginListenerHandle} from "@capacitor/core";
const pages=["overview","branding","services","providers","payments","plans","store","app","management","customers","wallet","orders","pending","ledger","tiers","audit","notifications","appearance","contacts","data-setup","airtime-settings"] as const;
export type OwnerPage=typeof pages[number];
type Frame={id:string;page:OwnerPage;x:number;y:number};
type State={frames:Frame[];index:number};
function read(key:string):State{try{const v=JSON.parse(sessionStorage.getItem(key)??"null") as State|null;if(v&&Array.isArray(v.frames)){for(const frame of v.frames)if(frame&&frame.page==="management")frame.page="customers";}if(v&&Array.isArray(v.frames)&&v.frames.length>0&&v.frames.length<=200&&Number.isInteger(v.index)&&v.index>=0&&v.index<v.frames.length&&v.frames.every(f=>typeof f.id==="string"&&pages.includes(f.page)&&Number.isFinite(f.x)&&Number.isFinite(f.y)))return v;}catch{/* Use a fresh navigation frame. */}return{frames:[{id:crypto.randomUUID(),page:"overview",x:0,y:0}],index:0};}
export function useOwnerViewHistory(businessId:string,options:{blocked:boolean;menuOpen:boolean;closeMenu:()=>void;onBack:()=>void}){
 const key=`brandsub-owner-navigation:${businessId}`;
 const state=useRef<State|null>(null);if(!state.current)state.current=read(key);
 const[page,setPage]=useState<OwnerPage>(()=>state.current!.frames[state.current!.index].page);
 const latest=useRef(options);latest.current=options;const moving=useRef(false),restore=useRef(false);
 const current=()=>state.current!.frames[state.current!.index];
 const save=()=>{try{sessionStorage.setItem(key,JSON.stringify(state.current));}catch{/* Browser navigation still works for this session. */}};
 const capture=()=>{if(restore.current)return;current().x=window.scrollX;current().y=window.scrollY;save();};
 const marker=(f:Frame)=>({...window.history.state,__brandsubOwner:{businessId,id:f.id}});
 const go=(next:OwnerPage)=>{if(latest.current.blocked||moving.current||next===current().page)return;capture();const s=state.current!;s.frames=s.frames.slice(0,s.index+1);const f={id:crypto.randomUUID(),page:next,x:0,y:0};s.frames.push(f);s.index++;if(s.frames.length>200){s.frames.shift();s.index--;}window.history.pushState(marker(f),"");save();setPage(next);window.scrollTo(0,0);};
 useLayoutEffect(()=>{
  let disposed=false,handle:PluginListenerHandle|undefined,first=0,second=0;
  const scroll=()=>{restore.current=true;first=requestAnimationFrame(()=>{second=requestAnimationFrame(()=>{if(!disposed){window.scrollTo(current().x,current().y);restore.current=false;}});});};
  window.history.replaceState(marker(current()),"");const old=window.history.scrollRestoration;window.history.scrollRestoration="manual";scroll();
  const pop=(e:PopStateEvent)=>{const m=e.state?.__brandsubOwner;const s=state.current!;const index=m?.businessId===businessId?s.frames.findIndex(f=>f.id===m.id):-1;if(index<0){if(latest.current.blocked){window.history.go(1);return;}latest.current.onBack();return;}
   if(latest.current.blocked){if(index!==s.index)window.history.go(s.index-index);return;}
   moving.current=false;latest.current.closeMenu();s.index=index;save();setPage(current().page);scroll();};
  const back=()=>{if(latest.current.blocked||moving.current)return;if(latest.current.menuOpen){latest.current.closeMenu();return;}if(state.current!.index>0){capture();moving.current=true;window.history.back();}else latest.current.onBack();};
  window.addEventListener("popstate",pop);window.addEventListener("scroll",capture,{passive:true});window.addEventListener("pagehide",capture);document.addEventListener("click",capture,true);
  if(Capacitor.getPlatform()==="android")void App.addListener("backButton",back).then(h=>{if(disposed)void h.remove();else handle=h;}).catch(()=>{});
  return()=>{capture();disposed=true;cancelAnimationFrame(first);cancelAnimationFrame(second);window.history.scrollRestoration=old;window.removeEventListener("popstate",pop);window.removeEventListener("scroll",capture);window.removeEventListener("pagehide",capture);document.removeEventListener("click",capture,true);if(handle)void handle.remove();};
 // A dashboard is keyed by its business. Refs keep action guards current without rebuilding history.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[businessId]);
 return{page,navigate:go};
}
