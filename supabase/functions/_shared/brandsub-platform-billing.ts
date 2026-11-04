import { createClient } from "npm:@supabase/supabase-js@2";
export type Db = ReturnType<typeof configuration>["db"];
export class BillingError extends Error {
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
  status: number;
}
export function configuration() {
  const key = (
    Deno.env.get("BRANDSUB_PLATFORM_PAYSTACK_SECRET_KEY") ||
    Deno.env.get("PAYSTACK_SECRET_KEY") ||
    ""
  ).trim();
  if (!key.startsWith("sk_live_"))
    throw new BillingError("Paystack Live is not configured.", 503);
  let secret = "";
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    if (typeof keys.default === "string") secret = keys.default;
  } catch {}
  secret ||= Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  const url = Deno.env.get("SUPABASE_URL");
  if (!secret || !url)
    throw new BillingError("Server configuration unavailable.", 503);
  return {
    key,
    db: createClient(url, secret, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    }),
  };
}
export function cors(req: Request) {
  const allowed = (
    Deno.env.get("BRANDSUB_ALLOWED_ORIGINS") ||
    "https://brandsub.vercel.app,https://localhost,http://localhost"
  )
    .split(",")
    .map((x) => x.trim().replace(/\/+$/, ""));
  const origin = req.headers.get("origin");
  if (origin && !allowed.includes(origin))
    throw new BillingError("App origin is not allowed.", 403);
  return {
    "Access-Control-Allow-Origin": origin || "https://brandsub.vercel.app",
    "Access-Control-Allow-Headers":
      "authorization,apikey,content-type,x-client-info",
    "Access-Control-Allow-Methods": "POST,OPTIONS",
    Vary: "Origin",
  };
}
export function reply(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...headers,
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}
export async function readBytes(req: Request, limit = 8192) {
  if (!req.body) throw new BillingError("Missing request body.");
  const reader = req.body.getReader();
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > limit) {
        await reader.cancel();
        throw new BillingError("Request too large.", 413);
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
    offset += chunk.length;
  }
  return bytes;
}
export function parseBytes(bytes: Uint8Array) {
  try {
    const value = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    );
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new Error();
    return { value, bytes };
  } catch {
    throw new BillingError("Invalid JSON.");
  }
}
export async function readJson(req: Request, limit = 8192) {
  return parseBytes(await readBytes(req, limit));
}
export async function verifiedUser(req: Request, db: Db) {
  const token = /^Bearer\s+(.+)$/i.exec(
    req.headers.get("authorization") || "",
  )?.[1];
  if (!token) throw new BillingError("Login required.", 401);
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw new BillingError("Invalid session.", 401);
  if (!data.user.email || !data.user.email_confirmed_at)
    throw new BillingError("Confirmed email required.", 403);
  return data.user;
}
export function uuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}
export function checkoutUrl(value: unknown): value is string {
  try {
    if (typeof value !== "string") return false;
    const u = new URL(value);
    return (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      ["checkout.paystack.com", "standard.paystack.co"].includes(u.hostname)
    );
  } catch {
    return false;
  }
}
export async function rpc(db: Db, name: string, args: Record<string, unknown>) {
  const { data, error } = await db.rpc(name, args);
  if (error)
    throw new BillingError(
      error.code === "42501"
        ? "Business approval or access is required."
        : error.code === "22023"
          ? error.message
          : "Billing request could not be completed.",
      error.code === "42501" ? 403 : error.code === "22023" ? 409 : 503,
    );
  return data;
}
export async function verifyPayment(
  db: Db,
  key: string,
  payment: Record<string, unknown>,
) {
  if (
    payment.mode !== "live" ||
    typeof payment.reference !== "string" ||
    !/^bs(reg|renew)live-[a-f0-9]{32}$/.test(payment.reference)
  )
    throw new BillingError(
      "This legacy payment requires review. It cannot activate a live subscription.",
      409,
    );
  const response = await fetch(
    "https://api.paystack.co/transaction/verify/" +
      encodeURIComponent(payment.reference),
    {
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    },
  );
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.status !== true || !result.data)
    throw new BillingError(
      "Paystack verification is unavailable. Refresh to check again.",
      502,
    );
  const tx = result.data;
  if (tx.status !== "success")
    return {
      success: false,
      payment_status: "awaiting_confirmation",
      provider_status: typeof tx.status === "string" ? tx.status : "unknown",
    };
  const amount = Number(payment.amount_kobo);
  let txId = "";
  if (typeof tx.id === "number" && Number.isSafeInteger(tx.id) && tx.id > 0)
    txId = String(tx.id);
  else if (typeof tx.id === "string" && /^[1-9][0-9]{0,29}$/.test(tx.id))
    txId = tx.id;
  if (
    tx.domain !== "live" ||
    tx.reference !== payment.reference ||
    tx.currency !== "NGN" ||
    payment.currency !== "NGN" ||
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    typeof tx.amount !== "number" ||
    !Number.isSafeInteger(tx.amount) ||
    tx.amount !== amount ||
    !txId ||
    typeof tx.customer?.email !== "string" ||
    tx.customer.email.trim().toLowerCase() !== payment.payer_email
  )
    throw new BillingError(
      "Payment verification mismatch. Contact support.",
      409,
    );
  return await rpc(db, "brandsub_platform_finalize_payment", {
    p_payment_id: payment.payment_id,
    p_reference: payment.reference,
    p_amount_kobo: amount,
    p_currency: "NGN",
    p_domain: "live",
    p_provider_transaction_id: txId,
    p_payer_email: tx.customer.email.trim().toLowerCase(),
  });
}
export function failure(error: unknown, headers: Record<string, string> = {}) {
  return reply(
    {
      success: false,
      error:
        error instanceof BillingError
          ? error.message
          : "Service temporarily unavailable. Please refresh before retrying.",
    },
    error instanceof BillingError ? error.status : 503,
    headers,
  );
}
