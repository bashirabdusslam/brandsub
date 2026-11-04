import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { supabase } from "./lib/supabase";
import "./ProviderOnboarding.css";
type Details = {
  business_name: string;
  business_slug: string;
  contact_name: string;
  contact_phone: string;
  contact_email: string;
  business_address: string;
  description: string;
};
export type ApplicationBusiness = {
  id: string;
  business_name: string;
  business_slug: string;
};
export const onboardingError = (e: unknown) =>
  e instanceof Error
    ? e.message
    : typeof (e as { message?: unknown })?.message === "string"
      ? String((e as { message: string }).message)
      : "Unable to complete this request.";
export default function ProviderApplicationWizard({
  email,
  business,
  initial,
  onSubmitted,
}: {
  email: string;
  business?: ApplicationBusiness;
  initial?: Partial<Details>;
  onSubmitted: () => void | Promise<void>;
}) {
  const [form, setForm] = useState<Details>({
    business_name: business?.business_name || "",
    business_slug: business?.business_slug || "",
    contact_name: initial?.contact_name || "",
    contact_phone: initial?.contact_phone || "",
    contact_email: initial?.contact_email || email,
    business_address: initial?.business_address || "",
    description: initial?.description || "",
  });
  const [step, setStep] = useState(0),
    [accepted, setAccepted] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const lock = useRef(false),
    request = useRef<string | null>(null),
    slugEdited = useRef(!!business);
  function change(field: keyof Details, value: string) {
    request.current = null;
    setError("");
    setForm((old) => ({
      ...old,
      [field]: value,
      ...(field === "business_name" && !slugEdited.current
        ? {
            business_slug: value
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, "-")
              .replace(/^-|-$/g, "")
              .slice(0, 40),
          }
        : {}),
    }));
  }
  function valid(part: number) {
    if (
      part === 0 &&
      (form.business_name.trim().length < 3 ||
        form.business_name.length > 80 ||
        !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(form.business_slug) ||
        form.business_slug.length < 3 ||
        form.business_slug.length > 40)
    )
      return "Enter a business name and a valid unique slug.";
    if (
      part === 1 &&
      (form.contact_name.trim().length < 2 ||
        !/^\+?[0-9]{10,15}$/.test(form.contact_phone) ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.contact_email) ||
        form.business_address.trim().length < 5 ||
        form.description.trim().length < 10)
    )
      return "Complete your contact information, address and service description.";
    return "";
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    const problem = valid(0) || valid(1);
    if (problem || !accepted) {
      setError(problem || "Confirm the declaration before submitting.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    request.current ??= crypto.randomUUID();
    try {
      const { data, error: e } = await supabase.rpc(
        "brandsub_provider_application_submit",
        {
          p_request_id: request.current,
          p_business_id: business?.id ?? null,
          p_details: { ...form, terms_accepted: true },
        },
      );
      if (e) throw e;
      if (data?.success !== true)
        throw new Error("The server did not confirm your application.");
      await onSubmitted();
    } catch (e) {
      setError(onboardingError(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <form className="po-form" onSubmit={submit}>
      <div className="po-steps" aria-label="Application progress">
        {["Business", "Contact", "Review"].map((s, i) => (
          <span key={s} className={i === step ? "po-current" : ""}>
            {i + 1}. {s}
          </span>
        ))}
      </div>
      {error && (
        <p className="po-error" role="alert">
          {error}
        </p>
      )}
      {step === 0 && (
        <>
          <label>
            Business Name
            <input
              value={form.business_name}
              maxLength={80}
              disabled={busy || !!business}
              onChange={(e) => change("business_name", e.target.value)}
            />
          </label>
          <label>
            Business Slug
            <input
              value={form.business_slug}
              maxLength={40}
              disabled={busy || !!business}
              onChange={(e) => {
                slugEdited.current = true;
                change("business_slug", e.target.value.toLowerCase());
              }}
            />
          </label>
          <p>Your slug identifies your customer registration link.</p>
        </>
      )}
      {step === 1 && (
        <>
          {(
            [
              "contact_name",
              "contact_phone",
              "contact_email",
              "business_address",
              "description",
            ] as const
          ).map((field) => (
            <label key={field}>
              {
                {
                  contact_name: "Contact Name",
                  contact_phone: "Contact Phone",
                  contact_email: "Contact Email",
                  business_address: "Business Address",
                  description: "Services You Will Offer",
                }[field]
              }
              {field === "description" ? (
                <textarea
                  value={form[field]}
                  maxLength={1000}
                  disabled={busy}
                  onChange={(e) => change(field, e.target.value)}
                />
              ) : (
                <input
                  type={
                    field === "contact_email"
                      ? "email"
                      : field === "contact_phone"
                        ? "tel"
                        : "text"
                  }
                  value={form[field]}
                  maxLength={
                    field === "business_address"
                      ? 500
                      : field === "contact_email"
                        ? 254
                        : field === "contact_name"
                          ? 100
                          : 16
                  }
                  disabled={busy}
                  onChange={(e) =>
                    change(
                      field,
                      field === "contact_phone"
                        ? e.target.value.replace(/[^+0-9]/g, "")
                        : e.target.value,
                    )
                  }
                />
              )}
            </label>
          ))}
        </>
      )}
      {step === 2 && (
        <>
          <dl>
            {Object.entries(form).map(([name, value]) => (
              <div key={name}>
                <dt>{name.replaceAll("_", " ")}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <label className="po-checkbox">
            <input
              type="checkbox"
              checked={accepted}
              disabled={busy}
              onChange={(e) => {
                setAccepted(e.target.checked);
                request.current = null;
              }}
            />
            I confirm these details are accurate and understand that admin
            approval and verified payment are required before activation.
          </label>
        </>
      )}
      <div className="po-actions">
        {step > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setStep(step - 1)}
          >
            Back
          </button>
        )}
        {step < 2 ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              const e = valid(step);
              if (e) setError(e);
              else {
                setError("");
                setStep(step + 1);
              }
            }}
          >
            Continue
          </button>
        ) : (
          <button type="submit" disabled={busy || !accepted}>
            {busy ? "Submitting…" : "Submit for Review"}
          </button>
        )}
      </div>
    </form>
  );
}
