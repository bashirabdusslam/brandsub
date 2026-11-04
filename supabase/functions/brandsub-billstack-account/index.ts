import { createClient } from "npm:@supabase/supabase-js@2";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const banks = new Set([
  "9PSB",
  "SAFEHAVEN",
  "PROVIDUS",
]);

function bytes(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
}

function validText(value: unknown, max: number): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value.trim().length <= max
  );
}

async function readJson(
  stream: ReadableStream<Uint8Array> | null,
  limit: number,
) {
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

  const result = new Uint8Array(size);
  let offset = 0;

  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return JSON.parse(new TextDecoder().decode(result));
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");

  const allowedOrigins = new Set(
    (Deno.env.get("BRANDSUB_ALLOWED_ORIGINS") ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean),
  );

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Vary": "Origin",
    "Access-Control-Allow-Headers":
      "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };

  if (origin && allowedOrigins.has(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }

  const reply = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers });

  if (origin && !allowedOrigins.has(origin)) {
    return reply(403, {
      success: false,
      message: "Origin not allowed.",
    });
  }

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers });
  }

  if (req.method !== "POST") {
    return reply(405, {
      success: false,
      message: "Method not allowed.",
    });
  }

  try {
    const authorization = req.headers.get("authorization") ?? "";
    const match = /^Bearer\s+(\S+)$/i.exec(authorization);

    if (!match) {
      return reply(401, {
        success: false,
        message: "Please sign in again.",
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceKey) {
      return reply(503, {
        success: false,
        message: "Service configuration is unavailable.",
      });
    }

    const db = createClient(supabaseUrl, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const {
      data: { user },
      error: authError,
    } = await db.auth.getUser(match[1]);

    if (authError || !user) {
      return reply(401, {
        success: false,
        message: "Please sign in again.",
      });
    }

    if (!user.email_confirmed_at) {
      return reply(403, {
        success: false,
        message: "Please verify your email address.",
      });
    }

    if (
      Deno.env.get("BRANDSUB_BILLSTACK_FUNDING_ENABLED") !== "true"
    ) {
      return reply(503, {
        success: false,
        code: "BILLSTACK_DISABLED",
        message: "Bank account funding is not enabled yet.",
      });
    }

    let body;

    try {
      body = await readJson(req.body, 4096);
    } catch {
      return reply(400, {
        success: false,
        message: "Invalid request body.",
      });
    }

    const businessId = typeof body?.business_id === "string"
      ? body.business_id.toLowerCase()
      : body?.business_id;
    const bank = typeof body?.bank === "string"
      ? body.bank.trim().toUpperCase()
      : "";

    if (
      typeof businessId !== "string" ||
      !uuid.test(businessId) ||
      !banks.has(bank)
    ) {
      return reply(400, {
        success: false,
        message: "Select a valid business and bank.",
      });
    }

    // Validate the encryption configuration before creating a request.
    let encryptionKey: CryptoKey;

    try {
      const encodedKey = Deno.env.get(
        "BRANDSUB_BILLSTACK_ENCRYPTION_KEY_V1",
      );

      if (!encodedKey) throw new Error("Missing encryption key");

      const rawKey = bytes(encodedKey.trim());

      if (rawKey.byteLength !== 32) {
        throw new Error("Invalid encryption key");
      }

      encryptionKey = await crypto.subtle.importKey(
        "raw",
        rawKey,
        { name: "AES-GCM" },
        false,
        ["decrypt"],
      );
    } catch {
      return reply(503, {
        success: false,
        message: "Service configuration is unavailable.",
      });
    }

    const { data: context, error: prepareError } = await db.rpc(
      "brandsub_billstack_account_prepare",
      {
        p_business_id: businessId,
        p_user_id: user.id,
        p_bank: bank,
      },
    );

    if (prepareError || !context) {
      const publicMessages = new Set([
        "Complete your full name and a valid Nigerian phone number in Profile first",
        "Reconnect Billstack in your provider Payment Gateway settings",
        "This bank is not enabled by your provider",
        "Provider has not configured Billstack",
        "Account request changed. Refresh and try again",
      ]);
      const detail = typeof prepareError?.message === "string" ? prepareError.message : "";
      return reply(409, {
        success: false,
        message: publicMessages.has(detail)
          ? detail
          : "Unable to prepare your bank account. Check your profile and provider connection.",
      });
    }

    // Existing requests never cause another provider request.
    if (context.create_required === false) {
      if (context.status === "active") {
        return reply(200, {
          success: true,
          status: "active",
          virtual_account_id: context.virtual_account_id,
          bank_code: context.bank_code,
          account_number: context.account_number,
          account_name: context.account_name,
          bank_name: context.bank_name,
        });
      }

      return reply(202, {
        success: false,
        status: context.status,
        virtual_account_id: context.virtual_account_id,
        message:
          "Your account request is pending or requires review. No duplicate request was sent.",
      });
    }

    const review = async (reason: string) => {
      try {
        await db.rpc("brandsub_billstack_account_review", {
          p_virtual_account_id: context.virtual_account_id,
          p_user_id: user.id,
          p_provision_token: context.provision_token,
          p_reason: reason,
        });
      } catch {
        // The existing request remains blocked from automatic retries.
      }
    };

    const reviewReply = async (
      reason: string,
      message: string,
    ) => {
      await review(reason);

      return reply(409, {
        success: false,
        code: "ACCOUNT_REQUIRES_REVIEW",
        virtual_account_id: context.virtual_account_id,
        message,
      });
    };

    const validContext =
      context.create_required === true &&
      context.business_id === businessId &&
      context.bank_code === bank &&
      context.key_version === 1 &&
      typeof context.virtual_account_id === "string" &&
      uuid.test(context.virtual_account_id) &&
      typeof context.credential_id === "string" &&
      uuid.test(context.credential_id) &&
      typeof context.provision_token === "string" &&
      uuid.test(context.provision_token) &&
      typeof context.request_reference === "string" &&
      /^bsva_[0-9a-f]{32}$/i.test(context.request_reference);

    if (!validContext) {
      return await reviewReply(
        "LOCAL_VALIDATION_FAILED",
        "Account request configuration requires review.",
      );
    }

    const nameParts = typeof context.display_name === "string"
      ? context.display_name.trim().split(/\s+/).filter(Boolean)
      : [];

    const email = typeof context.email === "string"
      ? context.email.trim()
      : "";

    let phone = typeof context.phone_number === "string"
      ? context.phone_number.replace(/[\s()-]/g, "")
      : "";

    // Normalize Nigerian international numbers to local format.
    if (/^\+?234[789]\d{9}$/.test(phone)) {
      phone = "0" + phone.replace(/^\+?234/, "");
    }

    if (
      nameParts.length < 2 ||
      nameParts.join(" ").length > 200 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 254 ||
      !/^0[789]\d{9}$/.test(phone)
    ) {
      return await reviewReply(
        "LOCAL_VALIDATION_FAILED",
        "Your profile needs a first name, last name, valid email and Nigerian phone number. This request requires review before retrying.",
      );
    }

    let secret: string;

    try {
      const iv = bytes(context.encryption_iv);

      if (iv.byteLength !== 12) {
        throw new Error("Invalid encryption IV");
      }

      const aad = new TextEncoder().encode(
        `brandsub:${businessId}:billstack:${context.credential_id}:v1`,
      );

      const decrypted = await crypto.subtle.decrypt(
        {
          name: "AES-GCM",
          iv,
          additionalData: aad,
          tagLength: 128,
        },
        encryptionKey,
        bytes(context.encrypted_secret),
      );

      secret = new TextDecoder().decode(decrypted);

      if (!/^[\x21-\x7e]{16,512}$/.test(secret)) {
        throw new Error("Invalid credential");
      }
    } catch {
      return await reviewReply(
        "LOCAL_VALIDATION_FAILED",
        "Your provider's payment connection requires review.",
      );
    }

    let providerResponse: Response;
    let payload;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);

    try {
      providerResponse = await fetch(
        "https://api.billstack.co/v2/thirdparty/generateVirtualAccount/",
        {
          method: "POST",
          redirect: "error",
          signal: controller.signal,
          headers: {
            "Authorization": `Bearer ${secret}`,
            "Content-Type": "application/json",
            "Accept": "application/json",
          },
          body: JSON.stringify({
            reference: context.request_reference,
            email,
            phone,
            firstName: nameParts[0],
            lastName: nameParts.slice(1).join(" "),
            bank,
          }),
        },
      );

      payload = await readJson(providerResponse.body, 65536);
    } catch {
      return await reviewReply(
        "OUTCOME_UNKNOWN",
        "The bank account result could not be confirmed. Your request requires review before another attempt.",
      );
    } finally {
      clearTimeout(timer);
    }

    if (!providerResponse.ok || payload?.status !== true) {
      return await reviewReply(
        "PROVIDER_REJECTED",
        "The provider did not confirm account creation. Your request requires review.",
      );
    }

    const result = payload?.data;
    const accounts = result?.account;

    const account = Array.isArray(accounts) && accounts.length === 1
      ? accounts[0]
      : null;

    const responseBank = typeof account?.bank_id === "string"
      ? account.bank_id.trim().toUpperCase()
      : "";

    const responseEmail = result?.meta?.email;

    const validResponse =
      validText(result?.reference, 200) &&
      account &&
      responseBank === bank &&
      typeof account.account_number === "string" &&
      /^[0-9]{10}$/.test(account.account_number) &&
      validText(account.account_name, 500) &&
      validText(account.bank_name, 200) &&
      (
        responseEmail === undefined ||
        (
          typeof responseEmail === "string" &&
          responseEmail.trim().toLowerCase() === email.toLowerCase()
        )
      );

    if (!validResponse) {
      return await reviewReply(
        "RESPONSE_MISMATCH",
        "The returned bank account details require review.",
      );
    }

    // Store both references: Billstack's reference may differ
    // from the reference originally sent.
    const { data: saved, error: saveError } = await db.rpc(
      "brandsub_billstack_account_save",
      {
        p_virtual_account_id: context.virtual_account_id,
        p_user_id: user.id,
        p_provision_token: context.provision_token,
        p_request_reference: context.request_reference,
        p_credential_id: context.credential_id,
        p_bank_code: bank,
        p_provider_reference: result.reference.trim(),
        p_account_number: account.account_number,
        p_account_name: account.account_name.trim(),
        p_bank_name: account.bank_name.trim(),
      },
    );

    if (saveError || saved?.success !== true) {
      return await reviewReply(
        "SAVE_FAILED",
        "Account creation could not be recorded. Your request requires review before another attempt.",
      );
    }

    return reply(200, {
      success: true,
      status: saved.status,
      virtual_account_id: saved.virtual_account_id,
      bank_code: saved.bank_code,
      account_number: saved.account_number,
      account_name: saved.account_name,
      bank_name: saved.bank_name,
    });
  } catch {
    return reply(503, {
      success: false,
      message:
        "Unable to complete the request. An existing account request will not be automatically repeated.",
    });
  }
});