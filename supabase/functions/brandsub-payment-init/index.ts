import {
  configuration,
  cors,
  reply,
  readJson,
  verifiedUser,
  uuid,
  checkoutUrl,
  rpc,
  failure,
  BillingError,
} from "../_shared/brandsub-platform-billing.ts";
Deno.serve(async (req: Request) => {
  let headers: Record<string, string> = {};
  let claim: string | null = null;
  let paymentId: string | null = null;
  let db: ReturnType<typeof configuration>["db"] | null = null;
  try {
    headers = cors(req);
    if (req.method === "OPTIONS")
      return new Response(null, { status: 204, headers });
    if (req.method !== "POST")
      throw new BillingError("Method not allowed.", 405);
    const config = configuration();
    db = config.db;
    const user = await verifiedUser(req, db);
    const { value: body } = await readJson(req);
    if (
      !uuid(body.business_id) ||
      !uuid(body.plan_id) ||
      !["registration", "renewal"].includes(body.payment_type)
    )
      throw new BillingError("Choose a business and subscription plan.");
    const prepared = await rpc(db, "brandsub_platform_prepare_checkout", {
      p_business_id: body.business_id,
      p_user_id: user.id,
      p_plan_id: body.plan_id,
      p_payment_type: body.payment_type,
    });
    const amount = Number(prepared?.amount_kobo);
    if (
      !uuid(prepared?.payment_id) ||
      !Number.isSafeInteger(amount) ||
      amount <= 0 ||
      prepared.currency !== "NGN" ||
      typeof prepared.reference !== "string"
    )
      throw new BillingError("Prepared payment could not be confirmed.", 503);
    paymentId = prepared.payment_id;
    if (
      prepared.init_state === "ready" &&
      checkoutUrl(prepared.authorization_url)
    )
      return reply(
        {
          success: true,
          payment_id: paymentId,
          reference: prepared.reference,
          amount_kobo: amount,
          authorization_url: prepared.authorization_url,
          already_initialized: true,
        },
        200,
        headers,
      );
    if (prepared.init_state !== "new")
      throw new BillingError(
        "This checkout is being prepared or requires review. Refresh; do not create another payment.",
        409,
      );
    claim = await rpc(db, "brandsub_platform_claim_checkout", {
      p_payment_id: paymentId,
    });
    if (!claim)
      throw new BillingError(
        "Checkout preparation is already in progress. Refresh to check it.",
        409,
      );
    const response = await fetch(
      "https://api.paystack.co/transaction/initialize",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: prepared.payer_email,
          amount: String(amount),
          currency: "NGN",
          reference: prepared.reference,
          metadata: {
            purpose: "brandsub_provider_subscription",
            business_id: body.business_id,
            payment_id: paymentId,
          },
        }),
        signal: AbortSignal.timeout(15000),
      },
    );
    const result = await response.json().catch(() => null);
    if (
      !response.ok ||
      result?.status !== true ||
      result.data?.reference !== prepared.reference ||
      !checkoutUrl(result.data?.authorization_url)
    )
      throw new BillingError(
        "Paystack checkout could not be confirmed. This attempt requires review before another checkout.",
        502,
      );
    const saved = await rpc(db, "brandsub_platform_save_checkout", {
      p_payment_id: paymentId,
      p_claim_token: claim,
      p_url: result.data.authorization_url,
    });
    if (saved !== true)
      throw new BillingError(
        "Checkout was created but could not be saved. Refresh or contact support before retrying.",
        409,
      );
    claim = null;
    return reply(
      {
        success: true,
        payment_id: paymentId,
        reference: prepared.reference,
        amount_kobo: amount,
        authorization_url: result.data.authorization_url,
        already_initialized: false,
      },
      200,
      headers,
    );
  } catch (error) {
    if (db && claim && paymentId) {
      try {
        await rpc(db, "brandsub_platform_save_checkout", {
          p_payment_id: paymentId,
          p_claim_token: claim,
          p_url: null,
        });
      } catch {}
    }
    return failure(error, headers);
  }
});
