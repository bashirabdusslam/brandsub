import {
  configuration,
  reply,
  readBytes,
  parseBytes,
  rpc,
  verifyPayment,
  failure,
  BillingError,
} from "../_shared/brandsub-platform-billing.ts";
async function validHmac(key: string, message: Uint8Array, signature: string) {
  if (!/^[a-f0-9]{128}$/i.test(signature)) return false;
  const secret = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(key),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["verify"],
  );
  return await crypto.subtle.verify(
    "HMAC",
    secret,
    Uint8Array.from(signature.match(/../g)!.map((x) => parseInt(x, 16))),
    new Uint8Array(message).buffer,
  );
}
Deno.serve(async (req: Request) => {
  try {
    if (req.method !== "POST")
      throw new BillingError("Method not allowed.", 405);
    const { db, key } = configuration();
    const bytes = await readBytes(req, 65536);
    const signingSecret = Deno.env
      .get("BRANDSUB_PLATFORM_PAYSTACK_WEBHOOK_SECRET")
      ?.trim();
    let valid = false;
    if (signingSecret) {
      const header = req.headers.get("paystack-signature") || "";
      const parts = header.split(",").map((p) => p.trim());
      const timestamps = parts
        .filter((p) => p.startsWith("t="))
        .map((p) => p.slice(2));
      const stamp = timestamps[0];
      if (
        timestamps.length === 1 &&
        /^\d+$/.test(stamp) &&
        Math.abs(Date.now() / 1000 - Number(stamp)) <= 300
      ) {
        const prefix = new TextEncoder().encode(stamp + ".");
        const signed = new Uint8Array(prefix.length + bytes.length);
        signed.set(prefix);
        signed.set(bytes, prefix.length);
        for (const part of parts.filter((p) => p.startsWith("v1="))) {
          const value = part.slice(3);
          const colon = value.indexOf(":");
          if (
            colon >= 0 &&
            (await validHmac(signingSecret, signed, value.slice(colon + 1)))
          ) {
            valid = true;
            break;
          }
        }
      }
    } else
      valid = await validHmac(
        key,
        bytes,
        req.headers.get("x-paystack-signature") || "",
      );
    if (!valid) throw new BillingError("Invalid webhook signature.", 401);
    const { value: event } = parseBytes(bytes);
    if (event.event !== "charge.success") return reply({ received: true });
    const reference = event.data?.reference;
    if (
      typeof reference !== "string" ||
      !/^bs(reg|renew)live-[a-f0-9]{32}$/.test(reference)
    )
      return reply({ received: true });
    const payment = await rpc(db, "brandsub_platform_payment_context", {
      p_payment_id: null,
      p_reference: reference,
      p_user_id: null,
    });
    if (!payment) return reply({ received: true });
    const result = await verifyPayment(db, key, payment);
    if (result.success !== true)
      throw new BillingError("Payment confirmation is not ready.", 503);
    return reply({ received: true });
  } catch (error) {
    return failure(error);
  }
});
