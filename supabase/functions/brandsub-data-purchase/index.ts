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

// Contract: SMEPlug's official Postman collection, linked from smeplug.ng.
// POST acceptance alone is not delivery confirmation. Requery by our saved reference.
async function deliverSmeplug(
  context: Record<string, unknown>,
  purchaseId: string,
  businessId: string,
  phone: string,
  finish: (result: "successful" | "pending" | "review", code: string) => Promise<Response>,
): Promise<Response> {
  // SMEPlug uses 3=9mobile and 4=Glo; MKKdata uses the reverse mapping.
  const networks: Record<string, number> = { mtn: 1, airtel: 2, "9mobile": 3, glo: 4 };
  const networkId = networks[String(context.network_code).toLowerCase()];
  const planText = String(context.provider_plan_id);
  const reference = context.provider_request_reference;
  if (context.purchase_id !== purchaseId || context.business_id !== businessId ||
    context.provider_code !== "smeplug" || !networkId ||
    !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(planText) ||
    typeof reference !== "string" || !/^bsdata_[0-9a-f]{32}$/.test(reference) ||
    normalizePhone(context.phone_number) !== phone) {
    return finish("review", "invalid_delivery_context");
  }
  let token: string;
  try { token = await decryptToken(context); }
  catch { return finish("review", "credential_unavailable"); }

  async function supplierRequest(url: string, body?: unknown) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), body === undefined ? 10000 : 20000);
    try {
      const response = await fetch(url, {
        method: body === undefined ? "GET" : "POST", redirect: "error", signal: controller.signal,
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "Content-Type": "application/json" },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const result = await readJson(response.body, 65536);
      return { ok: response.ok, result };
    } finally { clearTimeout(timer); }
  }
  try {
    // Exactly one delivery POST. A timeout must never trigger another POST.
    try {
      await supplierRequest("https://smeplug.ng/api/v1/data/purchase", {
        network_id: networkId,
        plan_id: /^[1-9][0-9]{0,14}$/.test(planText) ? Number(planText) : planText,
        phone, customer_reference: reference,
      });
    } catch {
      // The supplier might have received the POST. Only a read-only requery follows.
    }
    let queried: { ok: boolean; result: Record<string, unknown> };
    try {
      queried = await supplierRequest(`https://smeplug.ng/api/v1/transactions/${encodeURIComponent(reference)}`);
    } catch { return await finish("review", "provider_result_unknown"); }
    if (!queried.ok) return await finish("review", "provider_lookup_unconfirmed");
    const result = queried.result;
    const status = typeof result.status === "string" ? result.status.trim().toLowerCase() : "";
    if (status !== "success") return await finish("review", "provider_status_unconfirmed");
    if (result.customer_reference !== reference || normalizePhone(result.beneficiary) !== phone ||
      typeof result.reference !== "string" || !/^[A-Za-z0-9_-]{1,200}$/.test(result.reference) ||
      typeof result.type !== "string" || result.type.trim().toLowerCase() !== "data purchase") {
      return await finish("review", "provider_details_mismatch");
    }
    const price = nairaToKobo(result.price);
    if (price === null || price !== String(context.provider_cost_kobo)) {
      return await finish("review", "provider_cost_unconfirmed");
    }
    return await finish("successful", "provider_success");
  } finally { token = ""; }
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");

  const allowedOrigins = (
    Deno.env.get("BRANDSUB_ALLOWED_ORIGINS") ?? ""
  )
    .split(",")
    .map((value) => value.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Vary": "Origin",
    "Access-Control-Allow-Headers":
      "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };

  if (origin && allowedOrigins.includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }

  const reply = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers });

  const fail = (status: number, message: string) =>
    reply(status, { success: false, message });

  if (origin && !allowedOrigins.includes(origin)) {
    return fail(403, "This app origin is not allowed.");
  }

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers });
  }

  if (req.method !== "POST") {
    return fail(405, "Method not allowed.");
  }

  try {
    const url = Deno.env.get("SUPABASE_URL");

    const publicKey = getKey(
      "SUPABASE_PUBLISHABLE_KEYS",
      "SUPABASE_ANON_KEY",
    );

    const serviceKey = getKey(
      "SUPABASE_SECRET_KEYS",
      "SUPABASE_SERVICE_ROLE_KEY",
    );

    if (!url || !publicKey || !serviceKey) {
      return fail(503, "Purchase configuration unavailable.");
    }

    const authorization = req.headers.get("authorization") ?? "";
    const bearer = authorization.length <= 8192
      ? /^Bearer\s+(\S+)$/i.exec(authorization)
      : null;

    if (!bearer) return fail(401, "Please sign in again.");

    const userClient = createClient(url, publicKey, {
      auth: authOptions,
    });

    const { data: identity, error: identityError } =
      await userClient.auth.getUser(bearer[1]);

    if (
      identityError ||
      !identity.user ||
      !identity.user.email_confirmed_at
    ) {
      return fail(401, "A verified customer login is required.");
    }

    let body: Record<string, unknown>;

    try {
      body = await readJson(req.body, 8192);
    } catch {
      return fail(400, "Invalid request body.");
    }

    const phone = normalizePhone(body.phone_number);

    if (
      typeof body.business_id !== "string" ||
      !UUID.test(body.business_id) ||
      typeof body.plan_id !== "string" ||
      !UUID.test(body.plan_id) ||
      typeof body.client_request_id !== "string" ||
      !UUID.test(body.client_request_id) ||
      typeof body.pin !== "string" ||
      !/^[0-9]{4}$/.test(body.pin) ||
      !phone ||
      typeof body.expected_amount_kobo !== "string" ||
      !/^[1-9][0-9]{0,15}$/.test(body.expected_amount_kobo) ||
      BigInt(body.expected_amount_kobo) > 9000000000000000n
    ) {
      return fail(400, "Invalid purchase details.");
    }

    body.business_id = body.business_id.toLowerCase();
    body.plan_id = body.plan_id.toLowerCase();
    body.client_request_id = body.client_request_id.toLowerCase();

    const db = createClient(url, serviceKey, {
      auth: authOptions,
    });

    const { data: preflight, error: preflightError } = await db.rpc(
      "brandsub_data_purchase_preflight", {
        p_user_id: identity.user.id, p_business_id: body.business_id,
        p_plan_id: body.plan_id, p_client_request_id: body.client_request_id,
      },
    );
    if (preflightError) return fail(503, "Supplier setup could not be checked. Try again using the same request ID.");
    if (preflight?.success !== true) return reply(409, {
      success: false, code: "supplier_unavailable",
      message: "Your provider needs to connect the selected data supplier and enable this plan.",
    });
    if (preflight.existing !== true) {
      try {
        if (preflight.business_id !== body.business_id) throw new Error("Supplier mismatch");
        // Validate the stored encryption format before a new purchase can debit the wallet.
        let checkedToken = await decryptToken(preflight);
        checkedToken = "";
        void checkedToken;
      } catch {
        return reply(409, { success: false, code: "supplier_unavailable",
          message: "Your provider needs to reconnect this data supplier. Your wallet has not been charged." });
      }
    }

    const { data: purchase, error: beginError } = await db.rpc(
      "brandsub_data_purchase_begin_v2",
      {
        p_user_id: identity.user.id,
        p_business_id: body.business_id,
        p_plan_id: body.plan_id,
        p_phone_number: phone,
        p_pin: body.pin,
        p_client_request_id: body.client_request_id,
        p_expected_amount_kobo: body.expected_amount_kobo,
      },
    );

    // Do not retain the submitted PIN for later processing.
    delete body.pin;

    if (beginError || !purchase) {
      return fail(
        503,
        "Purchase could not be confirmed. Retry using the same request ID.",
      );
    }

    if (purchase.success !== true) {
      return reply(409, {
        success: false,
        code: purchase.code,
        message: purchase.message,
        amount_kobo: purchase.amount_kobo,
        attempts_remaining: purchase.attempts_remaining,
        locked_until: purchase.locked_until,
      });
    }

    if (
      typeof purchase.purchase_id !== "string" ||
      !UUID.test(purchase.purchase_id)
    ) {
      return fail(503, "Invalid purchase confirmation.");
    }

    const report = (status: string) =>
      reply(
        status === "successful" || status === "refunded" ? 200 : 202,
        {
          success: true,
          purchase_id: purchase.purchase_id,
          client_request_id: body.client_request_id,
          status,
          amount_kobo: purchase.amount_kobo,
          message: status === "successful"
            ? "Data purchase successful."
            : status === "refunded"
            ? "This purchase was refunded."
            : status === "review"
            ? "Your purchase needs provider review. Contact your provider and do not start another purchase for this attempt."
            : "Purchase is awaiting confirmation. Do not start another purchase for this attempt.",
        },
      );

    if (purchase.status !== "queued") {
      return report(purchase.status);
    }

    const { data: context, error: claimError } = await db.rpc(
      "brandsub_data_purchase_claim",
      {
        p_purchase_id: purchase.purchase_id,
        p_user_id: identity.user.id,
      },
    );

    if (claimError || context?.success !== true) {
      return fail(
        503,
        "Purchase is recorded but delivery could not be confirmed. Retry using the same request ID.",
      );
    }

    if (context.claimed !== true) {
      return report(context.status);
    }

    const finish = async (
      result: "successful" | "pending" | "review",
      resultCode: string,
    ) => {
      const { data: saved, error } = await db.rpc(
        "brandsub_data_purchase_finish",
        {
          p_purchase_id: purchase.purchase_id,
          p_processing_token: context.processing_token,
          p_result: result,
          p_result_code: resultCode,
        },
      );

      if (error || saved?.success !== true) {
        return reply(202, {
          success: true,
          purchase_id: purchase.purchase_id,
          client_request_id: body.client_request_id,
          status: "processing",
          amount_kobo: purchase.amount_kobo,
          message:
            "Delivery result could not be recorded. Do not submit a new purchase for this attempt.",
        });
      }

      return report(saved.status);
    };

    if (typeof context.processing_token !== "string" || !UUID.test(context.processing_token) ||
      String(context.amount_kobo) !== String(purchase.amount_kobo) ||
      typeof context.provider_cost_kobo !== "string" || !/^[1-9][0-9]{0,15}$/.test(context.provider_cost_kobo) ||
      !["mkkdata", "smeplug"].includes(String(context.provider_code))) {
      return await finish("review", "invalid_delivery_context");
    }

    if (context.provider_code === "smeplug") {
      return await deliverSmeplug(context, purchase.purchase_id, body.business_id as string, phone, finish);
    }

    const networks: Record<string, number> = {
      mtn: 1,
      airtel: 2,
      glo: 3,
      "9mobile": 4,
      etisalat: 4,
    };

    const networkCode = String(context.network_code).toLowerCase();
    const networkId = networks[networkCode];
    const planText = String(context.provider_plan_id);
    const requestReference = context.provider_request_reference;

    if (
      context.purchase_id !== purchase.purchase_id ||
      context.business_id !== body.business_id ||
      !networkId ||
      !/^[1-9][0-9]{0,14}$/.test(planText) ||
      !Number.isSafeInteger(Number(planText)) ||
      typeof requestReference !== "string" ||
      requestReference.length < 8 ||
      requestReference.length > 200 ||
      normalizePhone(context.phone_number) !== phone
    ) {
      return await finish("review", "invalid_delivery_context");
    }

    let accessToken: string;

    try {
      accessToken = await decryptToken(context);
    } catch {
      return await finish("review", "credential_unavailable");
    }

    let response: Response;
    let result: Record<string, unknown>;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);

    try {
      response = await fetch("https://mkkdata.com/api/data", {
        method: "POST",
        redirect: "error",
        signal: controller.signal,
        headers: {
          "Authorization": `Token ${accessToken}`,
          "Content-Type": "application/json",
          "Accept": "application/json",
        },
        body: JSON.stringify({
          network: networkId,
          phone,
          data_plan: Number(planText),
          bypass: false,
          "request-id": requestReference,
        }),
      });

      result = response.ok
        ? await readJson(response.body, 65536)
        : await readJson(response.body, 65536).catch(() => ({}));
    } catch {
      // The supplier may have received the request before the timeout.
      // Never automatically resend or refund an uncertain transaction.
      return await finish("review", "provider_result_unknown");
    } finally {
      clearTimeout(timer);
      accessToken = "";
    }

    if (!response.ok) {
      // brandsub_mkk_http_diagnostics_v1: hints only, never a refund decision.
      const diagnosticText = [result.message, result.error, result.detail]
        .filter((value): value is string => typeof value === "string")
        .join(" ").slice(0,4000).toLowerCase();
      const category = /insufficient.*(balance|fund)|low.*balance|not enough.*(balance|fund)/.test(diagnosticText)
        ? "balance_hint"
        : /invalid.*plan|plan.*(invalid|not found|unavailable|not available)/.test(diagnosticText)
        ? "plan_hint"
        : /unauthori[sz]ed|invalid.*(token|api.?key)|authentication/.test(diagnosticText)
        ? "auth_hint"
        : /invalid.*(phone|number)|phone.*invalid/.test(diagnosticText)
        ? "phone_hint"
        : /rate.?limit|too many requests/.test(diagnosticText)
        ? "rate_hint"
        : "unknown";
      const diagnosticCode = `provider_http_${response.status}_${category}`;
      // Do not log supplier messages, balances, API keys, PINs or phone numbers.
      console.error("brandsub_supplier_http_error", JSON.stringify({
        purchase_id: purchase.purchase_id,
        supplier: "mkkdata",
        http_status: response.status,
        category,
      }));
      return await finish("review", diagnosticCode);
    }

    const status = typeof result.status === "string"
      ? result.status.trim().toLowerCase()
      : "";

    // The supplied documentation only confirms the "success" format.
    // Other response shapes require reconciliation before any refund.
    if (status !== "success") {
      return await finish("review", "provider_status_unconfirmed");
    }

    const returnedNetwork = typeof result.network === "string"
      ? networks[result.network.trim().toLowerCase()]
      : undefined;

    const bindingMatches =
      result["request-id"] === requestReference &&
      normalizePhone(result.phone_number) === phone &&
      returnedNetwork === networkId;

    if (!bindingMatches) {
      return await finish("review", "provider_details_mismatch");
    }

    const providerAmount = nairaToKobo(result.amount);

    if (
      providerAmount === null ||
      providerAmount !== String(context.provider_cost_kobo)
    ) {
      return await finish("review", "provider_cost_mismatch");
    }

    return await finish("successful", "provider_success");
  } catch {
    return fail(
      503,
      "Purchase could not be confirmed. Retry using the same request ID; do not create a new one.",
    );
  }
});
// END OF FILE