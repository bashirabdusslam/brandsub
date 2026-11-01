
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { supabase } from "./lib/supabase";
import "./BusinessPortal.css";
import BusinessOwnerDashboard from "./BusinessOwnerDashboard";

type Business = {
  id: string;
  business_name: string;
  business_slug: string;
  status: string;
  created_at: string;
};

type Props = {
  userId: string;
  email: string;
  onLogout: () => void | Promise<void>;
};

type Checkout = {
  payment_id: string;
  reference: string;
  amount_kobo: number;
  authorization_url: string;
};

type InitResponse = {
  success?: boolean;
  payment_id?: string;
  reference?: string;
  amount_kobo?: number;
  authorization_url?: string;
  error?: string;
};

type VerifyResponse = {
  success?: boolean;
  payment_status?: string;
  subscription_status?: string;
  expires_at?: string;
  error?: string;
};

type Feedback = {
  type: "success" | "error" | "info";
  text: string;
};

function makeSlug(value: string) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

function formatDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Unknown date";
  }

  return date.toLocaleDateString("en-NG", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatMoney(kobo: number) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
  }).format(kobo / 100);
}

function storageKey(userId: string, businessId: string) {
  return `brandsub:registration:${userId}:${businessId}`;
}

function validPaystackUrl(value: string) {
  try {
    const url = new URL(value);

    return (
      url.protocol === "https:" &&
      ["checkout.paystack.com", "standard.paystack.co"].includes(
        url.hostname
      )
    );
  } catch {
    return false;
  }
}

function BusinessPortalBody({
  userId,
  email,
  onLogout,
}: Props) {
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);

  const [openedBusinessId, setOpenedBusinessId] = useState<string | null>(null);
  const [restoringBusiness, setRestoringBusiness] = useState(true);
  const restoredBusiness = useRef(false);
  const loadGeneration = useRef(0);
  const selectionKey = `brandsub-owner-business:${userId}`;
  const listScrollKey = `brandsub-owner-business-list-scroll:${userId}`;

  function rememberBusiness(id: string | null) {
    try {
      if (id) sessionStorage.setItem(selectionKey, id);
      else sessionStorage.removeItem(selectionKey);
    } catch { /* Navigation still works when browser storage is unavailable. */ }
  }

  function openBusiness(id: string) {
    if (loading || creating || busyBusinessId || !businesses.some(b => b.id === id && b.status === "active")) return;
    try { sessionStorage.setItem(listScrollKey, String(window.scrollY)); } catch { /* Keep navigation available. */ }
    restoredBusiness.current = true;
    rememberBusiness(id);
    setOpenedBusinessId(id);
  }

  function closeBusiness() {
    // Explicit My Businesses / root Back must stay on the list after refresh.
    restoredBusiness.current = true;
    rememberBusiness(null);
    setOpenedBusinessId(null);
    void loadBusinesses();
  }

  async function logoutOwner() {
    // Keep the current location if logout fails; isolate remembered choices by owner ID.
    await onLogout();
  }


  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [busyBusinessId, setBusyBusinessId] = useState<string | null>(
    null
  );

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [checkoutByBusiness, setCheckoutByBusiness] = useState<
    Record<string, Checkout>
  >({});

  const [paymentIds, setPaymentIds] = useState<
    Record<string, string>
  >({});

  const [feedback, setFeedback] = useState<
    Record<string, Feedback>
  >({});

  function updateFeedback(
    businessId: string,
    type: Feedback["type"],
    text: string
  ) {
    setFeedback((previous) => ({
      ...previous,
      [businessId]: { type, text },
    }));
  }

  const loadBusinesses = useCallback(async () => {
    const generation = ++loadGeneration.current;
    setLoading(true);
    setError("");

    try {
      const { data, error: dbError } = await supabase
        .from("businesses")
        .select(
          "id,business_name,business_slug,status,created_at"
        )
        .eq("owner_id", userId)
        .order("created_at", { ascending: false });

      if (generation !== loadGeneration.current) return;
      if (dbError) throw dbError;
      if (!Array.isArray(data)) throw new Error("Invalid business list response.");
      const items = data.filter((item): item is Business => !!item && typeof item.id === "string" && typeof item.business_name === "string" && typeof item.business_slug === "string" && typeof item.status === "string" && typeof item.created_at === "string");

      setBusinesses(items);

      const savedIds: Record<string, string> = {};

      for (const business of items) {
        if (business.status !== "pending") continue;

        try {
          const saved = sessionStorage.getItem(
            storageKey(userId, business.id)
          );

          if (saved) {
            savedIds[business.id] = saved;
          }
        } catch {
          // Browser storage may be unavailable.
        }
      }

      setPaymentIds(savedIds);
      if (!restoredBusiness.current) {
        let saved: string | null = null;
        try { saved = sessionStorage.getItem(`brandsub-owner-business:${userId}`); } catch { /* No remembered choice. */ }
        const candidate = items.find(item => item.id === saved && item.status === "active");
        if (!candidate) {
          try { sessionStorage.removeItem(`brandsub-owner-business:${userId}`); } catch { /* Storage unavailable. */ }
          restoredBusiness.current = true;
        } else {
          const access = await supabase.rpc("get_brandsub_owner_overview", {p_business_id: candidate.id});
          if (generation !== loadGeneration.current) return;
          if (access.error) {
            if (access.error.code === "42501") {
              try { sessionStorage.removeItem(`brandsub-owner-business:${userId}`); } catch { /* Storage unavailable. */ }
              restoredBusiness.current = true;
              setError("Your previous business is no longer accessible. Choose an available business below.");
            } else throw access.error;
          } else {
            const overview = access.data;
            if (!overview || typeof overview !== "object" || Array.isArray(overview) || overview.business_id !== candidate.id || overview.business_status !== "active" || overview.subscription_status !== "active") {
              // An unexpected response must not grant access or erase the remembered location.
              throw new Error("Could not verify your previous business. Refresh to try again.");
            }
            restoredBusiness.current = true;
            setOpenedBusinessId(candidate.id);
          }
        }
      }
    } catch (err) {
      if (generation !== loadGeneration.current) return;
      setError(
        err instanceof Error
          ? err.message
          : err && typeof err === "object" && "message" in err && typeof err.message === "string"
            ? err.message
            : "Could not load your businesses."
      );
    } finally {
      if (generation === loadGeneration.current) {
        setLoading(false);
        setRestoringBusiness(false);
      }
    }
  }, [userId]);

  useEffect(() => {
    void loadBusinesses();
    return () => { loadGeneration.current++; };
  }, [loadBusinesses]);

  useLayoutEffect(() => {
    if (openedBusinessId || loading || restoringBusiness) return;
    let y = 0;
    try { const saved = Number(sessionStorage.getItem(listScrollKey) ?? "0"); if (Number.isFinite(saved) && saved >= 0) y = saved; } catch { /* Start at the top. */ }
    const frame = requestAnimationFrame(() => window.scrollTo(0, y));
    return () => cancelAnimationFrame(frame);
  }, [openedBusinessId, loading, restoringBusiness, listScrollKey]);

  function handleNameChange(value: string) {
    setName(value);

    if (!slugEdited) {
      setSlug(makeSlug(value));
    }
  }

  async function createBusiness(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (creating || loading) return;

    setError("");
    setSuccess("");

    const cleanName = name.trim();
    const cleanSlug = makeSlug(slug);

    if (cleanName.length < 3 || cleanName.length > 80) {
      setError(
        "Business name must be between 3 and 80 characters."
      );
      return;
    }

    if (
      cleanSlug.length < 3 ||
      cleanSlug.length > 40 ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cleanSlug)
    ) {
      setError("Please enter a valid business slug.");
      return;
    }

    if (businesses.some((b) => b.status === "pending")) {
      setError(
        "You already have a pending business. Complete its registration first."
      );
      return;
    }

    setCreating(true);

    try {
      const { error: rpcError } = await supabase.rpc(
        "create_pending_business",
        {
          p_business_name: cleanName,
          p_business_slug: cleanSlug,
        }
      );

      if (rpcError) throw rpcError;

      setName("");
      setSlug("");
      setSlugEdited(false);

      setSuccess(
        "Business created successfully. You can now prepare your registration payment."
      );

      await loadBusinesses();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to create business."
      );
    } finally {
      setCreating(false);
    }
  }

  async function getAccessToken() {
    const { data, error: authError } =
      await supabase.auth.getSession();

    if (authError) throw authError;

    if (!data.session?.access_token) {
      throw new Error("Please log in again.");
    }

    if (data.session.user.id !== userId) {
      throw new Error("Your account session has changed.");
    }

    return data.session.access_token;
  }

  // ====================================
  // PAYSTACK INITIALIZE - TEST MODE
  // ====================================

  async function preparePayment(business: Business) {
    if (busyBusinessId) return;

    setBusyBusinessId(business.id);

    updateFeedback(
      business.id,
      "info",
      "Preparing secure Paystack checkout..."
    );

    try {
      const token = await getAccessToken();

      const { data, error: functionError } =
        await supabase.functions.invoke(
          "brandsub-payment-init",
          {
            body: {
              business_id: business.id,
            },
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

      if (functionError) throw functionError;

      const response = data as InitResponse | null;

      if (
        !response ||
        response.success === false ||
        typeof response.payment_id !== "string" ||
        typeof response.reference !== "string" ||
        typeof response.amount_kobo !== "number" ||
        typeof response.authorization_url !== "string"
      ) {
        throw new Error(
          response?.error ||
            "Invalid response from payment initialization."
        );
      }

      if (!validPaystackUrl(response.authorization_url)) {
        throw new Error("Invalid Paystack checkout URL.");
      }

      const checkout: Checkout = {
        payment_id: response.payment_id,
        reference: response.reference,
        amount_kobo: response.amount_kobo,
        authorization_url: response.authorization_url,
      };

      setCheckoutByBusiness((previous) => ({
        ...previous,
        [business.id]: checkout,
      }));

      setPaymentIds((previous) => ({
        ...previous,
        [business.id]: response.payment_id!,
      }));

      try {
        sessionStorage.setItem(
          storageKey(userId, business.id),
          response.payment_id
        );
      } catch {
        // The checkout will still work in this tab.
      }

      updateFeedback(
        business.id,
        "success",
        "Checkout is ready. Open Paystack, complete the test payment, then return here to verify."
      );
    } catch (err) {
      updateFeedback(
        business.id,
        "error",
        err instanceof Error
          ? err.message
          : "Unable to initialize payment."
      );
    } finally {
      setBusyBusinessId(null);
    }
  }

  // ====================================
  // VERIFY PAYMENT WITH SECURE BACKEND
  // ====================================

  async function verifyPayment(business: Business) {
    if (busyBusinessId) return;

    let paymentId = paymentIds[business.id];

    if (!paymentId) {
      try {
        paymentId =
          sessionStorage.getItem(
            storageKey(userId, business.id)
          ) ?? "";
      } catch {
        paymentId = "";
      }
    }

    if (!paymentId) {
      updateFeedback(
        business.id,
        "error",
        "Prepare checkout first, then complete payment."
      );
      return;
    }

    setBusyBusinessId(business.id);

    updateFeedback(
      business.id,
      "info",
      "Checking your payment with Paystack..."
    );

    try {
      const token = await getAccessToken();

      const { data, error: functionError } =
        await supabase.functions.invoke(
          "brandsub-payment-verify",
          {
            body: {
              payment_id: paymentId,
            },
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

      if (functionError) throw functionError;

      const response = data as VerifyResponse | null;

      if (
        response?.success === true &&
        response.payment_status === "verified"
      ) {
        try {
          sessionStorage.removeItem(
            storageKey(userId, business.id)
          );
        } catch {
          // Ignore unavailable browser storage.
        }

        setPaymentIds((previous) => {
          const next = { ...previous };
          delete next[business.id];
          return next;
        });

        setCheckoutByBusiness((previous) => {
          const next = { ...previous };
          delete next[business.id];
          return next;
        });

        updateFeedback(
          business.id,
          "success",
          "Payment verified successfully! Your business subscription has been activated."
        );

        await loadBusinesses();
      } else {
        updateFeedback(
          business.id,
          "info",
          "Payment is not confirmed yet. Complete your Paystack test checkout, then check again."
        );
      }
    } catch (err) {
      updateFeedback(
        business.id,
        "error",
        err instanceof Error
          ? err.message
          : "Payment verification failed."
      );
    } finally {
      setBusyBusinessId(null);
    }
  }

  const hasPending = businesses.some(
    (business) => business.status === "pending"
  );

  const activeCount = businesses.filter(
    (business) => business.status === "active"
  ).length;

  if (restoringBusiness) {
    return <main className="bp-content"><section className="bp-panel" role="status"><h1>BrandSub</h1><p>Restoring your business workspace…</p></section></main>;
  }

  if (openedBusinessId) {
  return (
    <BusinessOwnerDashboard
      key={openedBusinessId}
      businessId={openedBusinessId}
      onBack={closeBusiness}
      onLogout={logoutOwner}
    />
  );
}

  return (
    <div className="bp-layout">
      <header className="bp-header">
        <div className="bp-brand">
          <span className="bp-brand-icon">B</span>

          <div>
            <strong>BrandSub</strong>
            <small>Business Portal</small>
          </div>
        </div>

        <button
          className="bp-logout"
          type="button"
          onClick={() => void logoutOwner()}
        >
          Logout
        </button>
      </header>

      <main className="bp-content">
        <div className="bp-heading">
          <div>
            <span className="bp-eyebrow">
              YOUR BUSINESS WORKSPACE
            </span>

            <h1>Welcome to BrandSub</h1>
            <p>Create and manage your own VTU business.</p>
          </div>

          <div className="bp-account">
            <span>Signed in as</span>
            <strong>{email}</strong>
          </div>
        </div>

        <section className="bp-stats">
          <article className="bp-stat">
            <span>Total Businesses</span>
            <strong>{businesses.length}</strong>
          </article>

          <article className="bp-stat">
            <span>Active Businesses</span>
            <strong>{activeCount}</strong>
          </article>

          <article className="bp-stat">
            <span>Pending Registration</span>
            <strong>
              {businesses.filter(
                (b) => b.status === "pending"
              ).length}
            </strong>
          </article>
        </section>

        {error && (
          <div className="bp-error" role="alert">
            {error}
          </div>
        )}

        {success && (
          <div className="bp-success" role="status">
            {success}
          </div>
        )}

        <div className="bp-grid">
          <section className="bp-panel">
            <h2>Create Your Business</h2>

            <p>
              Choose a business name and unique slug
              to register your VTU business.
            </p>

            {hasPending ? (
              <div className="bp-notice">
                You already have a pending business.
                Complete the registration payment first.
              </div>
            ) : (
              <form
                className="bp-form"
                onSubmit={createBusiness}
              >
                <label htmlFor="bp-name">
                  Business Name
                </label>

                <input
                  id="bp-name"
                  type="text"
                  placeholder="Example: Royal Data Hub"
                  value={name}
                  onChange={(e) =>
                    handleNameChange(e.target.value)
                  }
                  minLength={3}
                  maxLength={80}
                  required
                />

                <label htmlFor="bp-slug">
                  Business Slug
                </label>

                <input
                  id="bp-slug"
                  type="text"
                  placeholder="royal-data-hub"
                  value={slug}
                  onChange={(e) => {
                    setSlugEdited(true);
                    setSlug(makeSlug(e.target.value));
                  }}
                  minLength={3}
                  maxLength={40}
                  required
                />

                <div className="bp-slug-preview">
                  Business identifier:
                  <strong> {slug || "your-business"}</strong>
                </div>

                <button
                  className="bp-primary"
                  type="submit"
                  disabled={creating || loading}
                >
                  {creating
                    ? "Creating Business..."
                    : "Create Business"}
                </button>

                <small className="bp-help">
                  Payment verification is required
                  before activation.
                </small>
              </form>
            )}
          </section>

          <section className="bp-panel">
            <div className="bp-list-header">
              <div>
                <h2>My Businesses</h2>
                <p>Your businesses and registration status.</p>
              </div>

              <button
                className="bp-refresh"
                type="button"
                onClick={() => void loadBusinesses()}
                disabled={loading}
              >
                Refresh
              </button>
            </div>

            {loading ? (
              <p>Loading businesses...</p>
            ) : businesses.length === 0 ? (
              <div className="bp-empty">
                <div className="bp-empty-icon">+</div>

                <h3>No business created yet</h3>

                <p>
                  Create your first business to get started.
                </p>
              </div>
            ) : (
              <div className="bp-business-list">
                {businesses.map((business) => {
                  const checkout =
                    checkoutByBusiness[business.id];

                  const savedPaymentId =
                    paymentIds[business.id];

                  const statusFeedback =
                    feedback[business.id];

                  const busy =
                    busyBusinessId === business.id;

                  return (
                    <article
                      className="bp-business"
                      key={business.id}
                    >
                      <div className="bp-business-top">
                        <strong>
                          {business.business_name}
                        </strong>

                        <span
                          className={`bp-status bp-${business.status}`}
                        >
                          {business.status}
                        </span>
                      </div>

                      <div className="bp-business-slug">
                        {business.business_slug}
                      </div>

                      <div className="bp-business-date">
                        Created: {formatDate(
                          business.created_at
                        )}
                      </div>

                      {business.status === "pending" && (
                        <div className="bp-payment-area">
                          <div className="bp-payment-title">
                            Registration Payment
                          </div>

                          <div className="bp-test-label">
                            PAYSTACK TEST MODE
                          </div>

                          {checkout && (
                            <>
                              <div className="bp-payment-amount">
                                {formatMoney(
                                  checkout.amount_kobo
                                )}
                              </div>

                              <div className="bp-payment-ref">
                                Reference: {checkout.reference}
                              </div>
                            </>
                          )}

                          <button
                            type="button"
                            className="bp-primary"
                            disabled={Boolean(
                              busyBusinessId
                            )}
                            onClick={() =>
                              void preparePayment(business)
                            }
                          >
                            {busy
                              ? "Processing..."
                              : checkout
                                ? "Reopen / Refresh Checkout"
                                : "Pay Registration Fee"}
                          </button>

                          {checkout && (
                            <a
                              className="bp-primary bp-payment-link"
                              href={checkout.authorization_url}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              Open Paystack Checkout
                            </a>
                          )}

                          {savedPaymentId && (
                            <button
                              type="button"
                              className="bp-verify-button"
                              disabled={Boolean(
                                busyBusinessId
                              )}
                              onClick={() =>
                                void verifyPayment(business)
                              }
                            >
                              {busy
                                ? "Checking..."
                                : "Verify Payment"}
                            </button>
                          )}

                          {statusFeedback && (
                            <div
                              className={`bp-payment-feedback bp-feedback-${statusFeedback.type}`}
                              role="status"
                            >
                              {statusFeedback.text}
                            </div>
                          )}

                          <small className="bp-help">
                            Test payment only. Keep this
                            BrandSub tab open and return
                            after completing checkout.
                          </small>
                        </div>
                      )}

                     {business.status === "active" && (
  <div className="bp-active-message">
    <strong>Business Active</strong>

    <p>
      Your business subscription is active.
      Open your dashboard to continue setup.
    </p>

    <button
      type="button"
      className="bp-primary"
      onClick={() =>
        openBusiness(business.id)
      }
    >
      Open Business Dashboard
    </button>
  </div>
)}
                      
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}

export default function BusinessPortal(props:Props){return <BusinessPortalBody key={props.userId} {...props}/>;}
