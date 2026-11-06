import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

const authOptions = {persistSession:false,autoRefreshToken:false,detectSessionInUrl:false};
function getKey(modernName:string,legacyName:string):string {
  try {const values=JSON.parse(Deno.env.get(modernName)??"{}");if(typeof values.default==="string"&&values.default.length>0)return values.default;}catch{/* Legacy keys remain supported. */}
  return Deno.env.get(legacyName)??"";
}
async function hashText(value:string):Promise<string>{
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map(byte=>byte.toString(16).padStart(2,"0")).join("");
}
async function readBody(req:Request):Promise<Record<string,unknown>>{
  if(!req.body)throw new Error("Missing request body");
  const reader=req.body.getReader(),chunks:Uint8Array[]=[];let size=0;
  try{while(true){const{done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();throw new Error("Request too large");}chunks.push(value);}}finally{reader.releaseLock();}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  const parsed=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
  if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))throw new Error("Invalid request body");
  return parsed;
}

Deno.serve(async(req:Request)=>{
  const origin=req.headers.get("origin");
  const allowedOrigins=(Deno.env.get("BRANDSUB_ALLOWED_ORIGINS")??"").split(",").map(value=>value.trim().replace(/\/+$/,"" )).filter(Boolean);
  const headers:Record<string,string>={"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Expose-Headers":"Retry-After"};
  if(origin&&allowedOrigins.includes(origin))headers["Access-Control-Allow-Origin"]=origin;
  const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers});
  const fail=(status:number,message:string)=>reply(status,{success:false,message});
  const invalidLogin=()=>fail(401,"Could not sign in. Check your login details and account verification.");
  const limited=(reason:string,seconds:number)=>{
    const retry=Math.max(1,Math.min(600,Math.ceil(seconds)));
    headers["Retry-After"]=String(retry);
    return reply(429,{success:false,code:reason==="locked"?"login_locked":"login_in_progress",retry_after_seconds:retry,message:reason==="locked"?"Too many incorrect login attempts. Please wait before trying again.":"Another sign-in is being checked. Please try again shortly."});
  };
  if(origin&&!allowedOrigins.includes(origin))return fail(403,"This app origin is not allowed.");
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
  if(req.method!=="POST")return fail(405,"Method not allowed.");

  let body:Record<string,unknown>|undefined;
  let loginClient:SupabaseClient|undefined;
  let keepSession=false;
  try{
    const url=Deno.env.get("SUPABASE_URL"),publicKey=getKey("SUPABASE_PUBLISHABLE_KEYS","SUPABASE_ANON_KEY"),serviceKey=getKey("SUPABASE_SECRET_KEYS","SUPABASE_SERVICE_ROLE_KEY");
    if(!url||!publicKey||!serviceKey)return fail(503,"Login configuration unavailable.");
    try{body=await readBody(req);}catch{return fail(400,"Invalid login request.");}
    if(typeof body.identifier!=="string"||body.identifier.trim().length<1||body.identifier.trim().length>254||/[\u0000-\u001f\u007f]/.test(body.identifier)||typeof body.password!=="string"||body.password.length<1||body.password.length>4096||(body.captcha_token!==undefined&&(typeof body.captcha_token!=="string"||body.captcha_token.length>4096)))return fail(400,"Enter your username, phone number or email and password.");
    const identifier=body.identifier.trim();
    const admin=createClient(url,serviceKey,{auth:authOptions});
    const{data:identity,error:identityError}=await admin.rpc("brandsub_customer_login_identity",{p_identifier:identifier});
    if(identityError)return fail(503,"Login is temporarily unavailable.");
    const identityValid=identity&&typeof identity.user_id==="string"&&typeof identity.email==="string";
    const bucket=await hashText(identityValid?`brandsub-login:user:${identity.user_id}`:`brandsub-login:unknown:${identifier.toLowerCase()}`);
    const{data:gate,error:gateError}=await admin.rpc("brandsub_customer_login_begin_v2",{p_bucket_key:bucket});
    if(gateError||!gate||typeof gate.allowed!=="boolean")return fail(503,"Login is temporarily unavailable.");
    if(!gate.allowed){
      if(!["locked","busy"].includes(gate.reason)||!Number.isFinite(gate.retry_after_seconds))return fail(503,"Login is temporarily unavailable.");
      return limited(gate.reason,gate.retry_after_seconds);
    }
    if(typeof gate.lease_id!=="string"||!/^[0-9a-f-]{36}$/i.test(gate.lease_id))return fail(503,"Login is temporarily unavailable.");
    let finished=false;
    const finish=async(outcome:"success"|"invalid_credentials"|"neutral")=>{
      const result=await admin.rpc("brandsub_customer_login_finish_v2",{p_bucket_key:bucket,p_lease_id:gate.lease_id,p_outcome:outcome});
      if(result.error||result.data?.accepted!==true)throw new Error("Login result could not be confirmed");
      finished=true;return result.data;
    };
    try{
      // Timeout keeps password checks within the database lease. No credential is logged.
      loginClient=createClient(url,publicKey,{auth:authOptions,global:{fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.timeout(20000)})}});
      const{data:signedIn,error:loginError}=await loginClient.auth.signInWithPassword({email:identityValid?identity.email:`${crypto.randomUUID()}@invalid.example`,password:body.password,options:{...(typeof body.captcha_token==="string"?{captchaToken:body.captcha_token}:{})}});
      delete body.password;delete body.captcha_token;
      if(loginError){
        // CAPTCHA failures, Auth throttles, email verification and outages are not wrong passwords.
        const outcome=loginError.code==="invalid_credentials"?"invalid_credentials":"neutral";
        const result=await finish(outcome);
        if(result.locked===true)return limited("locked",result.retry_after_seconds);
        if(outcome==="invalid_credentials"||loginError.code==="email_not_confirmed"||loginError.code==="user_banned")return invalidLogin();
        if(loginError.status===429)return limited("busy",60);
        return fail(503,"Login could not be completed. Please try again shortly.");
      }
      if(!identityValid||!signedIn.user||!signedIn.session||signedIn.user.id!==identity.user_id||!signedIn.user.email_confirmed_at){await finish("neutral");return invalidLogin();}
      // A correct password resets consecutive failures even if provider access is unavailable.
      await finish("success");
      const{data:provider,error:providerError}=await loginClient.rpc("brandsub_customer_login_provider");
      if(providerError||provider?.success!==true||typeof provider.business_id!=="string")return fail(403,"Your customer provider could not be confirmed. Please contact support.");
      const response=reply(200,{success:true,business_id:provider.business_id,user_id:signedIn.user.id,session:{access_token:signedIn.session.access_token,refresh_token:signedIn.session.refresh_token,expires_at:signedIn.session.expires_at,token_type:signedIn.session.token_type}});
      keepSession=true;return response;
    }finally{
      if(!finished){try{await finish("neutral");}catch{/* A failed or expired lease cannot authorize a returned session. */}}
    }
  }catch{return fail(503,"Login is temporarily unavailable. Please try again.");}
  finally{
    if(body){delete body.password;delete body.captcha_token;}
    if(loginClient&&!keepSession){try{await loginClient.auth.signOut({scope:"local"});}catch{/* No session is returned after failure. */}}
  }
});
