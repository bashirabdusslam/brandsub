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
  const headers:Record<string,string>={"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin",
    "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS"};
  if(origin&&allowed.includes(origin))headers["Access-Control-Allow-Origin"]=origin;
  const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers});
  const fail=(status:number,message:string)=>reply(status,{success:false,message});
  if(origin&&!allowed.includes(origin))return fail(403,"This app origin is not allowed.");
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
  if(req.method!=="POST")return fail(405,"Method not allowed.");
  try{
    const url=Deno.env.get("SUPABASE_URL"),key=getKey("SUPABASE_SECRET_KEYS","SUPABASE_SERVICE_ROLE_KEY");
    if(!url||!key)return fail(503,"Connection test configuration unavailable.");
    const authorization=req.headers.get("authorization")??"";
    const bearer=authorization.length<=8192?/^Bearer\s+(\S+)$/i.exec(authorization):null;
    if(!bearer)return fail(401,"Please sign in again.");
    const db=createClient(url,key,{auth:authOptions});
    const {data:identity,error:authError}=await db.auth.getUser(bearer[1]);
    if(authError||!identity.user||!identity.user.email_confirmed_at)return fail(401,"Verified owner login required.");
    let body:Record<string,unknown>;
    try{body=await readJson(req.body,2048);}catch{return fail(400,"Invalid test request.");}
    if(typeof body.business_id!=="string"||!UUID.test(body.business_id))return fail(400,"Select a valid business.");
    const businessId=body.business_id.toLowerCase();
    const {data:context,error:contextError}=await db.rpc("brandsub_smeplug_owner_test_context",{p_business_id:businessId,p_owner_id:identity.user.id});
    if(contextError||!context)return fail(403,"Active business owner access and a saved SMEPlug API key are required.");
    if(context.business_id!==businessId||context.provider_code!=="smeplug"||typeof context.credential_id!=="string"||!UUID.test(context.credential_id))return fail(503,"Invalid connection test context.");
    let connected=false,token="";
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);
    try{
      token=await decryptToken(context);
      const response=await fetch("https://smeplug.ng/api/v1/account/balance",{method:"GET",redirect:"error",signal:controller.signal,
        headers:{Authorization:`Bearer ${token}`,Accept:"application/json"}});
      const result=await readJson(response.body,65536);
      connected=response.ok&&nairaToKobo(result.balance)!==null;
    }catch{connected=false;}finally{clearTimeout(timer);token="";}
    const {data:saved,error:saveError}=await db.rpc("brandsub_smeplug_owner_test_finish",{
      p_business_id:businessId,p_owner_id:identity.user.id,p_credential_id:context.credential_id,
      p_encrypted_token:context.encrypted_token,p_encryption_iv:context.encryption_iv,p_connected:connected});
    if(saveError||saved?.success!==true||saved.business_id!==businessId||saved.connected!==connected)return fail(409,"The key may have changed. Refresh and test again.");
    return reply(connected?200:409,{success:connected,business_id:businessId,provider_code:"smeplug",connected,
      message:connected?"SMEPlug connection verified.":"SMEPlug could not be verified. Check your saved API key and try again."});
  }catch{return fail(503,"Connection test unavailable. Please try again.");}
});
