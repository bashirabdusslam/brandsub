import { platformMoney as money } from "./platformMoney";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./lib/supabase";
import ProviderApplicationWizard, {
  onboardingError,
} from "./ProviderApplicationWizard";
import type { ApplicationBusiness } from "./ProviderApplicationWizard";
type Plan = {
  id: string;
  name: string;
  registration_price_kobo: string;
  renewal_price_kobo: string;
  duration_months: number;
};
type Payment = {
  id: string;
  payment_type: string;
  payment_reference: string;
  amount_kobo: string;
  status: string;
  authorization_url: string | null;
  mode: string | null;
  init_state: string | null;
  applied_at: string | null;
};
type Context = {
  application: {
    review_status: string;
    moderation_status: string;
    completed_at: string | null;
    legacy_approved: boolean;
    review_reason: string | null;
    moderation_reason: string | null;
    contact_name?: string;
    contact_phone?: string;
    contact_email?: string;
    business_address?: string;
    description?: string;
  };
  expires_at: string | null;
  payment_type: "registration" | "renewal";
  plans: Plan[];
  payments: Payment[];
};

function validUrl(value: string | null): value is string {
  try {
    if (!value) return false;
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
export default function ProviderBilling({
  business,
  email,
  onChanged,
}: {
  business: ApplicationBusiness;
  email: string;
  onChanged: () => void | Promise<void>;
}) {
  const [context, setContext] = useState<Context | null>(null),
    [planId, setPlanId] = useState(""),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const lock = useRef(false),
    generation = useRef(0);
  const load = useCallback(async () => {
    const ticket = ++generation.current;
    setLoading(true);
    setError("");
    try {
      const { data, error: e } = await supabase.rpc(
        "brandsub_owner_billing_context",
        { p_business_id: business.id },
      );
      if (e) throw e;
      if (
        !data?.application ||
        !Array.isArray(data.plans) ||
        !Array.isArray(data.payments)
      )
        throw new Error("Invalid billing setup.");
      if (ticket === generation.current) {
        setContext(data as Context);
        setPlanId((old) =>
          data.plans.some((p: Plan) => p.id === old)
            ? old
            : data.plans[0]?.id || "",
        );
      }
    } catch (e) {
      if (ticket === generation.current) setError(onboardingError(e));
    } finally {
      if (ticket === generation.current) setLoading(false);
    }
  }, [business.id]);
  useEffect(() => {
    void load();
    return () => {
      generation.current++;
    };
  }, [load]);
  async function call(name: string, body: Record<string, unknown>) {
    const { data: auth, error: authError } = await supabase.auth.getSession();
    if (authError || !auth.session) throw new Error("Please sign in again.");
    const { data, error: e } = await supabase.functions.invoke(name, {
      body,
      headers: { Authorization: `Bearer ${auth.session.access_token}` },
    });
    if (e) {
      let text = "Billing request failed.";
      if (e.context instanceof Response) {
        try {
          const v = await e.context.clone().json();
          if (typeof v?.error === "string") text = v.error;
        } catch {}
      }
      throw new Error(text);
    }
    return data;
  }
  async function action(payment?: Payment) {
    if (lock.current || !context) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (payment) {
        const data = await call("brandsub-payment-verify", {
          payment_id: payment.id,
        });
        if (data?.success === true) {
          setNotice(
            data.subscription_status === "held"
              ? "Payment received. Activation is held pending admin access review."
              : "Payment verified. Your subscription status is shown below.",
          );
          await onChanged();
        } else
          setNotice(
            "Payment is not confirmed yet. Refresh or verify again after paying.",
          );
      } else {
        if (!planId) throw new Error("Choose an available plan.");
        const data = await call("brandsub-payment-init", {
          business_id: business.id,
          plan_id: planId,
          payment_type: context.payment_type,
        });
        if (data?.success !== true || !validUrl(data.authorization_url))
          throw new Error(
            "Checkout was not confirmed. Refresh before retrying.",
          );
        setNotice(
          "Checkout is ready. Open Paystack below, then verify your payment.",
        );
      }
      await load();
    } catch (e) {
      const text = onboardingError(e);
      await load();
      setError(text);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const app = context?.application;
  const allowed =
    app?.review_status === "approved" && app.moderation_status === "normal";
  const selected = context?.plans.find((p) => p.id === planId);
  return (
    <div className="po-billing">
      {error && (
        <p className="po-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="po-success" role="status">
          {notice}
        </p>
      )}
      {loading && !context && <p>Loading application and billing…</p>}
      {context && app && (
        <>
          <p>
            <strong>Application: {app.review_status}</strong> · Access:{" "}
            {app.moderation_status}
          </p>
          {app.review_reason && <p>Review: {app.review_reason}</p>}
          {app.moderation_reason && app.moderation_status !== "normal" && (
            <p>{app.moderation_reason}</p>
          )}
          {app.moderation_status === "normal" &&
            ((!app.completed_at && !app.legacy_approved) ||
              app.review_status === "rejected") && (
              <ProviderApplicationWizard
                key={business.id + app.review_status}
                email={email}
                business={business}
                initial={app}
                onSubmitted={async () => {
                  await load();
                  await onChanged();
                }}
              />
            )}
          {app.review_status === "pending_review" && app.completed_at && (
            <p>
              Your application is awaiting Super Admin review. Payment becomes
              available after approval.
            </p>
          )}
          {context.expires_at && (
            <p>
              Subscription expires:{" "}
              {new Date(context.expires_at).toLocaleString("en-NG", {
                timeZone: "Africa/Lagos",
              })}
            </p>
          )}
          {allowed && (
            <>
              <h3>
                {context.payment_type === "registration"
                  ? "Registration Payment"
                  : "Renew Subscription"}
              </h3>
              <span className="po-live">PAYSTACK LIVE</span>
              <label>
                Subscription Plan
                <select
                  value={planId}
                  disabled={busy}
                  onChange={(e) => setPlanId(e.target.value)}
                >
                  {context.plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {p.duration_months} months
                    </option>
                  ))}
                </select>
              </label>
              {selected && (
                <p>
                  New checkout price:{" "}
                  {money(
                    context.payment_type === "registration"
                      ? selected.registration_price_kobo
                      : selected.renewal_price_kobo,
                  )}
                </p>
              )}
              <button
                type="button"
                disabled={busy || !planId || loading}
                onClick={() => void action()}
              >
                {busy ? "Processing…" : "Prepare Secure Checkout"}
              </button>
            </>
          )}
          {context.payments.map((p) => (
            <section className="po-payment" key={p.id}>
              <strong>
                {p.payment_type}: {money(p.amount_kobo)}
              </strong>
              <p>
                {p.status} ·{" "}
                {p.mode === "live" ? "Live payment" : "Legacy payment"}
                {p.init_state ? ` · ${p.init_state}` : ""}
              </p>
              <small>Reference: {p.payment_reference}</small>
              {p.mode === "live" && p.status === "pending" && (
                <div className="po-actions">
                  {allowed && validUrl(p.authorization_url) && (
                    <a
                      href={p.authorization_url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open Paystack Checkout
                    </a>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void action(p)}
                  >
                    Verify Payment
                  </button>
                </div>
              )}
              {p.mode === "live" &&
                p.status === "verified" &&
                !p.applied_at && (
                  <p>Payment received; activation is held for admin review.</p>
                )}
              {p.status === "pending" && p.mode !== "live" && (
                <p>
                  This older checkout requires review before a new live payment
                  can be created.
                </p>
              )}
            </section>
          ))}
        </>
      )}
      <button
        type="button"
        disabled={busy || loading}
        onClick={() => void load()}
      >
        Refresh Application & Billing
      </button>
    </div>
  );
}
