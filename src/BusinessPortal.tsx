import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { supabase } from "./lib/supabase";
import BusinessOwnerDashboard from "./admin-koli/ProviderAdmin";
import ProviderApplicationWizard, {
  onboardingError,
} from "./ProviderApplicationWizard";
import ProviderBilling from "./ProviderBilling";
import "./BusinessPortal.css";
import "./ProviderOnboarding.css";
type Business = {
  id: string;
  business_name: string;
  business_slug: string;
  status: string;
  created_at: string;
};
export default function BusinessPortal({
  userId,
  email,
  onLogout,
}: {
  userId: string;
  email: string;
  onLogout: () => void | Promise<void>;
}) {
  const [businesses, setBusinesses] = useState<Business[]>([]),
    [opened, setOpened] = useState<string | null>(null),
    [loading, setLoading] = useState(true),
    [restoring, setRestoring] = useState(true),
    [error, setError] = useState(""),
    [success, setSuccess] = useState(""),
    [opening, setOpening] = useState<string | null>(null);
  const generation = useRef(0),
    restored = useRef(false);
  const key = `brandsub-owner-business:${userId}`,
    scrollKey = `brandsub-owner-business-list-scroll:${userId}`;
  const verifyAccess = useCallback(async (id: string) => {
    const { data, error: e } = await supabase.rpc(
      "get_brandsub_owner_overview",
      { p_business_id: id },
    );
    if (e) throw e;
    if (
      data?.business_id !== id ||
      data.business_status !== "active" ||
      data.subscription_status !== "active"
    )
      throw new Error("An active approved business subscription is required.");
  }, []);
  const load = useCallback(async () => {
    const ticket = ++generation.current;
    setLoading(true);
    setError("");
    try {
      const { data, error: e } = await supabase
        .from("businesses")
        .select("id,business_name,business_slug,status,created_at")
        .eq("owner_id", userId)
        .order("created_at", { ascending: false });
      if (e) throw e;
      if (
        !Array.isArray(data) ||
        !data.every(
          (b: Business) =>
            typeof b?.id === "string" &&
            typeof b.business_name === "string" &&
            typeof b.business_slug === "string" &&
            typeof b.status === "string",
        )
      )
        throw new Error("Invalid business list.");
      if (ticket !== generation.current) return;
      setBusinesses(data as Business[]);
      if (!restored.current) {
        let saved: string | null = null;
        try {
          saved = sessionStorage.getItem(key);
        } catch {}
        const candidate = data.find(
          (b: Business) => b.id === saved && b.status === "active",
        );
        if (candidate) {
          try {
            await verifyAccess(candidate.id);
            if (ticket !== generation.current) return;
            setOpened(candidate.id);
          } catch (e) {
            if (ticket !== generation.current) return;
            if ((e as { code?: string })?.code !== "42501") throw e;
            try {
              sessionStorage.removeItem(key);
            } catch {}
            setError(onboardingError(e));
          }
        } else {
          try {
            sessionStorage.removeItem(key);
          } catch {}
        }
        restored.current = true;
      }
    } catch (e) {
      if (ticket === generation.current) setError(onboardingError(e));
    } finally {
      if (ticket === generation.current) {
        setLoading(false);
        setRestoring(false);
      }
    }
  }, [userId, key, verifyAccess]);
  useEffect(() => {
    void load();
    return () => {
      generation.current++;
    };
  }, [load]);
  useLayoutEffect(() => {
    if (opened || loading || restoring) return;
    let y = 0;
    try {
      y = Number(sessionStorage.getItem(scrollKey) || 0);
      if (!Number.isFinite(y) || y < 0) y = 0;
    } catch {}
    const frame = requestAnimationFrame(() => window.scrollTo(0, y));
    return () => cancelAnimationFrame(frame);
  }, [opened, loading, restoring, scrollKey]);
  async function openBusiness(id: string) {
    if (opening) return;
    setOpening(id);
    setError("");
    try {
      await verifyAccess(id);
      try {
        sessionStorage.setItem(key, id);
        sessionStorage.setItem(scrollKey, String(window.scrollY));
      } catch {}
      setOpened(id);
    } catch (e) {
      setError(onboardingError(e));
    } finally {
      setOpening(null);
    }
  }
  function back() {
    try {
      sessionStorage.removeItem(key);
    } catch {}
    setOpened(null);
    void load();
  }
  if (opened)
    return (
      <BusinessOwnerDashboard
        key={opened}
        businessId={opened}
        email={email}
        onBack={back}
        onLogout={onLogout}
      />
    );
  if (restoring)
    return (
      <main className="bp-page">
        <section className="bp-panel">
          <h1>BrandSub</h1>
          <p>Restoring your workspace…</p>
        </section>
      </main>
    );
  const hasPending = businesses.some((b) => b.status === "pending");
  return (
    <div className="bp-page">
      <header className="bp-header">
        <div>
          <h1>My Businesses</h1>
          <p>{email}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            void Promise.resolve()
              .then(onLogout)
              .catch((e) => setError(onboardingError(e)));
          }}
        >
          Log Out
        </button>
      </header>
      {error && (
        <p className="po-error" role="alert">
          {error}
        </p>
      )}
      {success && (
        <p className="po-success" role="status">
          {success}
        </p>
      )}
      <div className="bp-grid">
        <section className="bp-panel">
          <h2>Register Your Business</h2>
          <p>
            Submit your business details for review. After approval, pay
            securely through Paystack Live to activate your business.
          </p>
          {hasPending ? (
            <p>
              Complete the application or payment for your pending business
              below.
            </p>
          ) : (
            <ProviderApplicationWizard
              email={email}
              onSubmitted={async () => {
                setSuccess(
                  "Application submitted. Your business will become available after admin approval and verified payment.",
                );
                await load();
              }}
            />
          )}
        </section>
        <section className="bp-panel">
          <div className="bp-list-header">
            <h2>My Businesses</h2>
            <button
              type="button"
              disabled={loading}
              onClick={() => void load()}
            >
              Refresh
            </button>
          </div>
          {loading && <p>Loading…</p>}
          {!loading && !businesses.length && (
            <p>No businesses yet. Submit your application to get started.</p>
          )}
          {businesses.map((b) => (
            <article className="bp-business" key={b.id}>
              <div className="bp-business-top">
                <strong>{b.business_name}</strong>
                <span className={`bp-status bp-${b.status}`}>
                  {b.status === "disabled" ? "blocked" : b.status}
                </span>
              </div>
              <p>{b.business_slug}</p>
              {b.status === "active" && (
                <button
                  type="button"
                  disabled={!!opening || loading}
                  onClick={() => void openBusiness(b.id)}
                >
                  {opening === b.id
                    ? "Checking access…"
                    : "Open Business Dashboard"}
                </button>
              )}
              <details open={b.status !== "active"}>
                <summary>Application & Subscription</summary>
                <ProviderBilling
                  key={b.id}
                  business={b}
                  email={email}
                  onChanged={load}
                />
              </details>
            </article>
          ))}
        </section>
      </div>
    </div>
  );
}
