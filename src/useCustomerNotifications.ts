import {notificationImageUrl} from "./notificationMedia";
import {useCallback,useEffect,useRef,useState} from "react";
import {Capacitor} from "@capacitor/core";
import type {PluginListenerHandle} from "@capacitor/core";
import {PushNotifications} from "@capacitor/push-notifications";
import type {SupabaseClient} from "@supabase/supabase-js";
export type CustomerMessage={id:string;title:string;body:string;created_at:string;read_at:string|null;image_path?:string|null;image_url?:string|null};
function installationId(){const key="brandsub-push-installation-v1";let id=localStorage.getItem(key);if(!id||!/^[0-9a-f-]{36}$/i.test(id)){id=crypto.randomUUID();localStorage.setItem(key,id);}return id;}
let stopCurrentPush:(()=>Promise<void>)|undefined;
export async function stopCustomerPush(){await stopCurrentPush?.();}
export function useCustomerNotifications(db:SupabaseClient|undefined,businessId:string,onOpen:()=>void){
 const [items,setItems]=useState<CustomerMessage[]>([]),[unread,setUnread]=useState(0),[offset,setOffset]=useState(0),[loading,setLoading]=useState(false),[error,setError]=useState("");
 const [pushState,setPushState]=useState("off"),[pushBusy,setPushBusy]=useState(false),[pushError,setPushError]=useState("");
 const native=Capacitor.getPlatform()==="android";const live=useRef(true),request=useRef(0),openRef=useRef(onOpen);openRef.current=onOpen;
 const currentOffset=useRef(0);const registerRef=useRef<(()=>Promise<void>)|undefined>(undefined);const ownerKey=useRef("");const stopping=useRef(false);
 const refresh=useCallback(async(nextOffset=currentOffset.current)=>{if(!db)return;const version=++request.current;setLoading(true);setError("");try{
 const {data,error:rpcError}=await db.rpc("brandsub_notification_inbox",{p_business_id:businessId,p_offset:nextOffset});if(rpcError)throw rpcError;
 if(!data||!Array.isArray(data.items)||!Number.isInteger(data.unread))throw new Error("Invalid inbox response");
 if(!data.items.every((m:CustomerMessage)=>m&&typeof m.id==="string"&&typeof m.title==="string"&&typeof m.body==="string"&&typeof m.created_at==="string"&&(m.read_at===null||typeof m.read_at==="string")))throw new Error("Invalid inbox message");
 if(live.current&&version===request.current){setItems(data.items.map((item:CustomerMessage)=>({...item,image_url:notificationImageUrl(db,item.image_path)})));setUnread(data.unread);setOffset(nextOffset);currentOffset.current=nextOffset;}
 }catch{if(live.current&&version===request.current)setError("Messages could not be loaded. Please refresh.");}finally{if(live.current&&version===request.current)setLoading(false);}},[db,businessId]);
 useEffect(()=>{live.current=true;setItems([]);setUnread(0);currentOffset.current=0;void refresh(0);const update=()=>{if(document.visibilityState==="visible")void refresh();};const timer=window.setInterval(update,60000);window.addEventListener("focus",update);document.addEventListener("visibilitychange",update);return()=>{live.current=false;request.current++;clearInterval(timer);window.removeEventListener("focus",update);document.removeEventListener("visibilitychange",update);};},[refresh]);
 useEffect(()=>{if(!native||!db)return;let active=true;const handles:PluginListenerHandle[]=[];stopping.current=false;
 const add=async(p:Promise<PluginListenerHandle>)=>{const h=await p;if(active)handles.push(h);else await h.remove();};
 const register=async()=>{if(!active||stopping.current)return;setPushBusy(true);setPushError("");await PushNotifications.createChannel({id:"brandsub_messages",name:"Provider messages",description:"Messages from your provider",importance:4,visibility:0});await PushNotifications.register();};
 const stop=async()=>{stopping.current=true;registerRef.current=undefined;try{await db.rpc("brandsub_notification_device",{p_business_id:businessId,p_installation_id:installationId(),p_enabled:false});}catch{/* Session revocation also prevents queued delivery. */}try{await PushNotifications.removeAllDeliveredNotifications();}catch{/* Android may have no displayed notifications. */}};
 stopCurrentPush=stop;
 const setup=async()=>{
 const {data}=await db.auth.getSession();if(!active||!data.session)return;ownerKey.current=`brandsub-push-off:${data.session.user.id}`;
 await add(PushNotifications.addListener("registration",token=>{if(!active||stopping.current)return;void(async()=>{try{
 const {error:saveError,data:saved}=await db.rpc("brandsub_notification_device",{p_business_id:businessId,p_installation_id:installationId(),p_token:token.value,p_enabled:true});
 if(saveError||saved?.success!==true)throw new Error("registration");if(active&&!stopping.current){setPushState("on");localStorage.removeItem(ownerKey.current);}
 }catch{if(active){setPushState("error");setPushError("Could not register this phone. Try enabling notifications again.");}}finally{if(active)setPushBusy(false);}})();}));
 await add(PushNotifications.addListener("registrationError",()=>{if(active){setPushBusy(false);setPushState("error");setPushError("Push registration failed. Check your connection and try again.");}}));
 await add(PushNotifications.addListener("pushNotificationReceived",notification=>{if(active&&notification.data?.business_id===businessId)void refresh(0);}));
 await add(PushNotifications.addListener("pushNotificationActionPerformed",action=>{if(active&&action.notification.data?.business_id===businessId){openRef.current();void refresh(0);}}));
 if(!active)return;registerRef.current=register;
 const permission=await PushNotifications.checkPermissions();if(!active)return;
 if(permission.receive==="granted"&&localStorage.getItem(ownerKey.current)!=="1")await register();
 else setPushState(permission.receive==="denied"?"denied":"off");
 };
 void setup().catch(()=>{if(active){setPushBusy(false);setPushError("Push notifications are unavailable. The inbox still works.");}});
 return()=>{active=false;registerRef.current=undefined;if(stopCurrentPush===stop)stopCurrentPush=undefined;for(const handle of handles)void handle.remove();};
 },[db,businessId,native,refresh]);
 const enable=async()=>{if(!native||!db||pushBusy)return;setPushBusy(true);setPushError("");stopping.current=false;try{
 const permission=await PushNotifications.requestPermissions();if(permission.receive!=="granted"){setPushState("denied");setPushError("Allow notifications in your phone's app settings to receive push messages.");setPushBusy(false);return;}
 if(!registerRef.current)throw new Error("Not ready");await registerRef.current();
 }catch{setPushBusy(false);setPushError("Unable to enable notifications. Please try again.");}};
 const disable=async()=>{if(!db||pushBusy)return;setPushBusy(true);setPushError("");stopping.current=true;try{const {data,error:rpcError}=await db.rpc("brandsub_notification_device",{p_business_id:businessId,p_installation_id:installationId(),p_enabled:false});if(rpcError||data?.success!==true)throw new Error("disable");if(ownerKey.current)localStorage.setItem(ownerKey.current,"1");await PushNotifications.removeAllDeliveredNotifications();setPushState("off");}catch{setPushError("Could not turn off push. Try again, or use your phone's notification settings.");}finally{setPushBusy(false);}};
 const markRead=async(id:string)=>{if(!db)return;try{const {data,error:rpcError}=await db.rpc("brandsub_notification_read",{p_business_id:businessId,p_message_id:id});if(rpcError||data?.success!==true)throw new Error("read");await refresh();}catch{setError("Could not mark this message as read. Please retry.");}};
 return {items,unread,offset,loading,error,refresh,markRead,native,pushState,pushBusy,pushError,enable,disable};
}
