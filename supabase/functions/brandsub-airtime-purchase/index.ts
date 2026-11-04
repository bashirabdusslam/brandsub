import { createClient } from "npm:@supabase/supabase-js@2";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const encoder = new TextEncoder();

const authOptions = {
  persistSession: false,
  autoRefreshToken: false,
  detectSessionInUrl: false,
};

function getKey(modernName: string, legacyName: string): string {
  try {
    const value = JSON.parse(Deno.env.get(modernName) ?? "{}");
    if (typeof value.default === "string" && value.default) {
      return value.default;
    }
  } catch {
    // Fall back to the legacy environment variable.
  }
  return Deno.env.get(legacyName) ?? "";
}

async function readJson(
  stream: ReadableStream<Uint8Array> | null,
  limit: number,
): Promise<Record<string, unknown>> {
  if (!stream) throw new Error("Missing body");

  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new Error("Body too large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(size);
  let offset = 0;

  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const value = JSON.parse(
    new TextDecoder("utf-8", { fatal: true }).decode(bytes),
  );

  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Invalid JSON object");
  }

  return value;
}

function normalizePhone(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const phone = value.trim();

  if (/^0[789][0-9]{9}$/.test(phone)) return phone;
  if (/^234[789][0-9]{9}$/.test(phone)) {
    return `0${phone.slice(3)}`;
  }
  if (/^\+234[789][0-9]{9}$/.test(phone)) {
    return `0${phone.slice(4)}`;
  }
  return null;
}

function nairaToKobo(value: unknown): string | null {
  if (typeof value !== "number" && typeof value !== "string") {
    return null;
  }

  if (typeof value === "number" && !Number.isFinite(value)) {
    return null;
  }

  const text = String(value).trim();
  if (!/^(0|[1-9][0-9]{0,13})(?:\.[0-9]{1,2})?$/.test(text)) {
    return null;
  }

  const [whole, decimal = ""] = text.split(".");
  const amount =
    BigInt(whole) * 100n + BigInt(decimal.padEnd(2, "0"));

  if (amount < 0n || amount > 9000000000000000n) return null;

  return amount.toString();
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value.trim()), (c) => c.charCodeAt(0));
}

async function decryptToken(
  context: Record<string, unknown>,
): Promise<string> {
  const encodedKey = Deno.env.get(
    "BRANDSUB_CREDENTIAL_ENCRYPTION_KEY_V1",
  );

  if (
    !encodedKey ||
    context.key_version !== 1 ||
    !["mkkdata", "smeplug"].includes(String(context.provider_code)) ||
    typeof context.business_id !== "string" ||
    !UUID.test(context.business_id) ||
    typeof context.encryption_iv !== "string" ||
    typeof context.encrypted_token !== "string"
  ) {
    throw new Error("Invalid credential configuration");
  }

  const keyBytes = fromBase64(encodedKey);
  const iv = fromBase64(context.encryption_iv);

  if (keyBytes.length !== 32 || iv.length !== 12) {
    throw new Error("Invalid encryption configuration");
  }

  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "AES-GCM" },
    false,
    ["decrypt"],
  );

  const decrypted = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv,
      additionalData: encoder.encode(
        `brandsub:v1:${context.business_id}:${context.provider_code}`,
      ),
      tagLength: 128,
    },
    key,
    fromBase64(context.encrypted_token),
  );

  const bytes = new Uint8Array(decrypted);
  let token: string;

  try {
    token = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } finally {
    bytes.fill(0);
    keyBytes.fill(0);
  }

  if (!/^[\x21-\x7e]{1,4096}$/.test(token)) {
    throw new Error("Invalid access token");
  }

  return token;
}

Deno.serve(async (req: Request) => {
  const origin=req.headers.get("origin");
  const allowed=(Deno.env.get("BRANDSUB_ALLOWED_ORIGINS")??"").split(",").map(value=>value.trim().replace(/\/+$/,""));
  const headers:Record<string,string>={"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS"};
  if(origin&&allowed.includes(origin))headers["Access-Control-Allow-Origin"]=origin;
  const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers});
  const fail=(status:number,message:string)=>reply(status,{success:false,message});
  if(origin&&!allowed.includes(origin))return fail(403,"This app origin is not allowed.");
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
  if(req.method!=="POST")return fail(405,"Method not allowed.");
  try {
    const url=Deno.env.get("SUPABASE_URL"),publicKey=getKey("SUPABASE_PUBLISHABLE_KEYS","SUPABASE_ANON_KEY"),serviceKey=getKey("SUPABASE_SECRET_KEYS","SUPABASE_SERVICE_ROLE_KEY");
    if(!url||!publicKey||!serviceKey)return fail(503,"Purchase configuration unavailable.");
    const authorization=req.headers.get("authorization")??"";
    const bearer=authorization.length<=8192?/^Bearer\s+(\S+)$/i.exec(authorization):null;
    if(!bearer)return fail(401,"Please sign in again.");
    const userClient=createClient(url,publicKey,{auth:authOptions});
    const {data:identity,error:identityError}=await userClient.auth.getUser(bearer[1]);
    if(identityError||!identity.user||!identity.user.email_confirmed_at)return fail(401,"Verified customer login required.");
    let body:Record<string,unknown>;
    try{body=await readJson(req.body,8192);}catch{return fail(400,"Invalid purchase request.");}
    const phone=normalizePhone(body.phone_number);
    if(typeof body.business_id!=="string"||!UUID.test(body.business_id)||typeof body.client_request_id!=="string"||!UUID.test(body.client_request_id)||
      typeof body.network_code!=="string"||!["mtn","airtel","glo","9mobile"].includes(body.network_code)||!phone||
      typeof body.pin!=="string"||!/^[0-9]{4}$/.test(body.pin)||typeof body.amount_kobo!=="string"||!/^[1-9][0-9]{0,7}$/.test(body.amount_kobo)||
      BigInt(body.amount_kobo)<100n||BigInt(body.amount_kobo)>10000000n||BigInt(body.amount_kobo)%100n!==0n)return fail(400,"Enter a valid network, phone number, whole-naira amount and four-digit PIN.");
    const businessId=body.business_id.toLowerCase(),requestId=body.client_request_id.toLowerCase(),network=body.network_code,amount=body.amount_kobo;
    const db=createClient(url,serviceKey,{auth:authOptions});
    const {data:preflight,error:preflightError}=await db.rpc("brandsub_airtime_purchase_preflight",{p_user_id:identity.user.id,p_business_id:businessId,p_client_request_id:requestId});
    if(preflightError)return fail(503,"Supplier setup could not be checked. Retry this same request ID.");
    if(preflight?.success!==true)return reply(409,{success:false,code:"supplier_unavailable",message:"Your provider needs to connect MKKdata and select it for Airtime."});
    if(preflight.existing!==true){
      try{
        if(preflight.business_id!==businessId||preflight.provider_code!=="mkkdata")throw new Error("Supplier mismatch");
        let checked=await decryptToken(preflight);checked="";void checked;
      }catch{return reply(409,{success:false,code:"supplier_unavailable",message:"Your provider needs to reconnect MKKdata. Your wallet has not been charged."});}
    }
    const {data:purchase,error:beginError}=await db.rpc("brandsub_airtime_purchase_begin",{
      p_user_id:identity.user.id,p_business_id:businessId,p_network_code:network,p_phone_number:phone,p_pin:body.pin,p_client_request_id:requestId,p_amount_kobo:amount});
    delete body.pin;
    if(beginError||!purchase)return fail(503,"The purchase could not be confirmed. Check status or retry the same request ID.");
    if(purchase.success!==true)return reply(409,{success:false,code:purchase.code,message:purchase.message,attempts_remaining:purchase.attempts_remaining,locked_until:purchase.locked_until});
    if(typeof purchase.purchase_id!=="string"||!UUID.test(purchase.purchase_id)||String(purchase.amount_kobo)!==amount)return fail(503,"Purchase details could not be confirmed. Keep the same request ID.");
    const states=["created","queued","processing","successful","review","refunded"];
    const report=(status:string)=>{
      if(!states.includes(status))return fail(503,"Purchase status could not be confirmed. Keep the same request ID.");
      return reply(status==="successful"||status==="refunded"?200:202,{success:true,purchase_id:purchase.purchase_id,client_request_id:requestId,status,amount_kobo:purchase.amount_kobo,
        message:status==="successful"?"Airtime purchase successful.":status==="refunded"?"This purchase was refunded.":status==="review"?"This purchase needs provider review. Do not place another order for this attempt.":"Purchase is awaiting confirmation. Check status using this saved request."});
    };
    if(purchase.status!=="queued")return report(purchase.status);
    const {data:context,error:claimError}=await db.rpc("brandsub_airtime_purchase_claim",{p_purchase_id:purchase.purchase_id,p_user_id:identity.user.id});
    if(claimError||context?.success!==true)return fail(503,"Purchase is recorded but delivery is unconfirmed. Keep the same request ID.");
    if(context.claimed!==true)return report(context.status);
    const finish=async(result:"successful"|"review",code:string,cost:string|null=null)=>{
      const {data:saved,error}=await db.rpc("brandsub_airtime_purchase_finish",{p_purchase_id:purchase.purchase_id,p_processing_token:context.processing_token,p_result:result,p_result_code:code,p_provider_cost_kobo:cost});
      if(error||saved?.success!==true||saved.purchase_id!==purchase.purchase_id)return report("processing");
      return report(saved.status);
    };
    const networks:Record<string,number>={mtn:1,airtel:2,glo:3,"9mobile":4};
    const reference=context.provider_request_reference;
    if(context.purchase_id!==purchase.purchase_id||context.business_id!==businessId||context.provider_code!=="mkkdata"||
      context.network_code!==network||context.airtime_type!=="VTU"||normalizePhone(context.phone_number)!==phone||String(context.amount_kobo)!==amount||
      typeof context.processing_token!=="string"||!UUID.test(context.processing_token)||typeof reference!=="string"||!/^bsair_[0-9a-f]{32}$/.test(reference))return await finish("review","invalid_delivery_context");
    let token:string;
    try{token=await decryptToken(context);}catch{return await finish("review","credential_unavailable");}
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
    let response:Response,result:Record<string,unknown>;
    try{
      response=await fetch("https://mkkdata.com/api/topup",{method:"POST",redirect:"error",signal:controller.signal,
        headers:{Authorization:`Token ${token}`,"Content-Type":"application/json",Accept:"application/json"},
        body:JSON.stringify({network:networks[network],phone,plan_type:"VTU",amount:Number(BigInt(amount)/100n),bypass:false,"request-id":reference})});
      result=await readJson(response.body,65536);
    }catch{return await finish("review","provider_result_unknown");}
    finally{clearTimeout(timer);token="";}
    if(!response.ok)return await finish("review","provider_http_error");
    if(typeof result.status!=="string"||result.status.trim().toLowerCase()!=="success")return await finish("review","provider_status_unconfirmed");
    const returnedNetwork=typeof result.network==="string"?networks[result.network.trim().toLowerCase()]:undefined;
    if(result["request-id"]!==reference||normalizePhone(result.phone_number)!==phone||returnedNetwork!==networks[network]||
      typeof result.plan_type!=="string"||result.plan_type.trim().toUpperCase()!=="VTU"||nairaToKobo(result.amount)!==amount)return await finish("review","provider_details_mismatch");
    // Record supplier cost only when its response supplies a coherent balance delta.
    // Do not interpret the ambiguously named `discount` field as a percentage.
    const before=nairaToKobo(result.oldbal),after=nairaToKobo(result.newbal);
    let cost:string|null=null;
    if(before!==null&&after!==null){const delta=BigInt(before)-BigInt(after);if(delta>=0n&&delta<=BigInt(amount))cost=delta.toString();}
    return await finish("successful","provider_success",cost);
  }catch{return fail(503,"Purchase could not be confirmed. Check status and keep the same request ID.");}
});
