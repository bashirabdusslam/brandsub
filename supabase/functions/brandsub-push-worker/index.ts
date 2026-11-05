import {createClient} from "npm:@supabase/supabase-js@2";
type Job={job_id:string;lease_id:string;message_id:string;token:string;business_id:string;business_name:string;title?:string;body?:string;image_path?:string|null;push_preview?:boolean};
function secret(name:string,legacy:string){try{const value=JSON.parse(Deno.env.get(name)??"{}").default;if(typeof value==="string"&&value)return value;}catch{/* Legacy environment fallback. */}return Deno.env.get(legacy)??"";}
function b64url(bytes:Uint8Array){return btoa(String.fromCharCode(...bytes)).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");}
function encode(value:unknown){return b64url(new TextEncoder().encode(JSON.stringify(value)));}
async function matches(value:string,expected:string){const digest=async(s:string)=>new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)));const a=await digest(value),b=await digest(expected);let delta=0;for(let i=0;i<a.length;i++)delta|=a[i]^b[i];return delta===0;}
let cached:{access:string;expires:number;project:string}|undefined;
async function firebaseAccess(){
 if(cached&&cached.expires>Date.now()+60000)return cached;
 const source=Deno.env.get("BRANDSUB_FIREBASE_SERVICE_ACCOUNT_B64")??"";
 if(!source||source.length>50000)throw new Error("firebase_config");
 const account=JSON.parse(atob(source));
 if(typeof account.project_id!=="string"||!/^[a-z][a-z0-9-]{4,62}$/.test(account.project_id)||typeof account.client_email!=="string"||!account.client_email.endsWith(".iam.gserviceaccount.com")||typeof account.private_key!=="string")throw new Error("firebase_config");
 const pem=account.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,"");
 const key=await crypto.subtle.importKey("pkcs8",Uint8Array.from(atob(pem),c=>c.charCodeAt(0)),{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
 const now=Math.floor(Date.now()/1000);const unsigned=encode({alg:"RS256",typ:"JWT"})+"."+encode({iss:account.client_email,scope:"https://www.googleapis.com/auth/firebase.messaging",aud:"https://oauth2.googleapis.com/token",iat:now,exp:now+3600});
 const signature=await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,new TextEncoder().encode(unsigned));
 const response=await fetch("https://oauth2.googleapis.com/token",{method:"POST",redirect:"error",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:unsigned+"."+b64url(new Uint8Array(signature))}),signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw new Error("firebase_oauth");const data=await response.json();if(typeof data.access_token!=="string"||!Number.isFinite(data.expires_in))throw new Error("firebase_oauth");
 cached={access:data.access_token,expires:Date.now()+Math.min(3600,data.expires_in)*1000,project:account.project_id};return cached;
}
function reply(status:number,body:unknown){return new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});}
Deno.serve(async(req:Request)=>{
 if(req.method!=="POST")return reply(405,{error:"POST required"});
 const expected=Deno.env.get("BRANDSUB_PUSH_WORKER_TOKEN")??"";const supplied=req.headers.get("x-brandsub-push-worker")??"";
 if(expected.length<32||supplied.length>256||!await matches(supplied,expected))return reply(401,{error:"Unauthorized"});
 try{
 const url=Deno.env.get("SUPABASE_URL"),key=secret("SUPABASE_SECRET_KEYS","SUPABASE_SERVICE_ROLE_KEY");if(!url||!key)throw new Error("server_config");
 // Obtain Firebase credentials before claiming jobs. Configuration failures leave the queue intact.
 const firebase=await firebaseAccess();const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 const {data:jobs,error:claimError}=await db.rpc("brandsub_push_claim");if(claimError||!Array.isArray(jobs))throw new Error("queue_claim");
 let accepted=0,retry=0,failed=0;
 async function process(job:Job){let result="retry",code="transport_unknown";
 try{
 const preview=job.push_preview===true&&typeof job.title==="string"&&typeof job.body==="string";
 const safeImage=preview&&typeof job.image_path==="string"&&job.image_path.startsWith(job.business_id+"/")&&/^[a-f0-9-]{36}\/[a-f0-9-]{36}\.(png|jpg|webp)$/.test(job.image_path)
  ? new URL("/storage/v1/object/public/brandsub-notification-media/"+job.image_path,url).href : undefined;
 const visible={title:preview?String(job.business_name).slice(0,100)+": "+job.title!.slice(0,100):String(job.business_name).slice(0,100),body:preview?Array.from(job.body!).slice(0,240).join(""):"You have a new message. Open the app to read it."};
 const response=await fetch(`https://fcm.googleapis.com/v1/projects/${encodeURIComponent(firebase.project)}/messages:send`,{method:"POST",redirect:"error",headers:{Authorization:`Bearer ${firebase.access}`,"Content-Type":"application/json"},signal:AbortSignal.timeout(10000),body:JSON.stringify({message:{token:job.token,notification:visible,data:{type:"provider_message",business_id:job.business_id,message_id:job.message_id},android:{priority:"high",ttl:"86400s",notification:{channel_id:"brandsub_messages",icon:"ic_brandsub_notification",tag:"bsmessage_"+job.message_id,...(safeImage?{image:safeImage}:{})}}}})});
 const body=await response.json().catch(()=>null);
 if(response.ok&&typeof body?.name==="string"){result="sent";code="fcm_accepted";}
 else{
 const unregistered=Array.isArray(body?.error?.details)&&body.error.details.some((detail:{errorCode?:string})=>detail?.errorCode==="UNREGISTERED");
 if(unregistered){result="unregistered";code="token_unregistered";}
 else if(response.status===429||response.status>=500||response.status===401||response.status===403){result="retry";code="fcm_http_"+response.status;if(response.status===401)cached=undefined;}
 else{result="failed";code="fcm_http_"+response.status;}
 }
 }catch{/* Ambiguous transport failures use the same job and notification tag on retry. */}
 const {data:saved,error:saveError}=await db.rpc("brandsub_push_finish",{p_job_id:job.job_id,p_lease_id:job.lease_id,p_result:result,p_code:code});if(saveError||saved!==true)throw new Error("queue_finish");
 if(result==="sent")accepted++;else if(result==="retry")retry++;else failed++;
 }
 for(let i=0;i<jobs.length;i+=10)await Promise.all(jobs.slice(i,i+10).map(process));
 return reply(200,{success:true,claimed:jobs.length,accepted,retry,failed});
 }catch(error){const allowed=["firebase_config","firebase_oauth","server_config","queue_claim","queue_finish"];const code=error instanceof Error&&allowed.includes(error.message)?error.message:"worker_unavailable";console.error("brandsub_push_worker",code);return reply(503,{error:code});}
});
