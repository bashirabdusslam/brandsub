import {
  configuration,
  cors,
  reply,
  readJson,
  verifiedUser,
  uuid,
  rpc,
  verifyPayment,
  failure,
  BillingError,
} from "../_shared/brandsub-platform-billing.ts";
Deno.serve(async (req: Request) => {
  let headers: Record<string, string> = {};
  try {
    headers = cors(req);
    if (req.method === "OPTIONS")
      return new Response(null, { status: 204, headers });
    if (req.method !== "POST")
      throw new BillingError("Method not allowed.", 405);
    const { db, key } = configuration();
    const user = await verifiedUser(req, db);
    const { value: body } = await readJson(req);
    if (!uuid(body.payment_id)) throw new BillingError("Invalid payment_id.");
    const payment = await rpc(db, "brandsub_platform_payment_context", {
      p_payment_id: body.payment_id,
      p_reference: null,
      p_user_id: user.id,
    });
    if (!payment) throw new BillingError("Payment not found.", 404);
    const result = await verifyPayment(db, key, payment);
    return reply(result, result.success === true ? 200 : 202, headers);
  } catch (error) {
    return failure(error, headers);
  }
});
