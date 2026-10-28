
import {
  useCallback,
  useEffect,
  useState,
} from "react";

import type { FormEvent } from "react";

import { supabase } from "./lib/supabase";

import BusinessLogoUpload from "./BusinessLogoUpload";
import BusinessServices from "./BusinessServices";
import BusinessProviders from "./BusinessProviders";
import BusinessPaystackSettings from "./BusinessPaystackSettings";
import BusinessDataPlans from "./BusinessDataPlans";
import BusinessCustomerStore from "./BusinessCustomerStore";

import "./BusinessOwnerDashboard.css";

type OwnerOverview = {
  business_id: string;
  business_name: string;
  business_slug: string;
  business_status: string;
  subscription_status: string;
  subscription_started_at: string;
  subscription_expires_at: string;
};

type Branding = {
  business_id: string;
  display_name: string;
  tagline: string;
  primary_color: string;
  secondary_color: string;
};

type Props = {
  businessId: string;
  onBack: () => void;
  onLogout: () => void | Promise<void>;
};

type Page =
  | "overview"
  | "branding"
  | "services"
  | "providers"
  | "payments"
  | "plans"
  | "store";

type BrandingField =
  | "display_name"
  | "tagline"
  | "primary_color"
  | "secondary_color";

const DEFAULT_PRIMARY = "#2563EB";
const DEFAULT_SECONDARY = "#0F172A";
const hexPattern = /^#[0-9A-Fa-f]{6}$/;

function formatDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Not available";
  }

  return date.toLocaleDateString("en-NG", {
    timeZone: "Africa/Lagos",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function isValidBranding(
  value: unknown
): value is Branding {
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    return false;
  }

  const data = value as Partial<Branding>;

  return (
    typeof data.business_id === "string" &&
    typeof data.display_name === "string" &&
    typeof data.tagline === "string" &&
    typeof data.primary_color === "string" &&
    typeof data.secondary_color === "string"
  );
}

export default function BusinessOwnerDashboard({
  businessId,
  onBack,
  onLogout,
}: Props) {
  const [page, setPage] =
    useState<Page>("overview");

  const [servicesRefreshKey, setServicesRefreshKey] =
    useState(0);

  const [providersRefreshKey, setProvidersRefreshKey] =
    useState(0);

  const [plansRefreshKey, setPlansRefreshKey] =
    useState(0);

  const [storeRefreshKey, setStoreRefreshKey] =
    useState(0);

  const [overview, setOverview] =
    useState<OwnerOverview | null>(null);

  const [overviewLoading, setOverviewLoading] =
    useState(true);

  const [overviewError, setOverviewError] =
    useState("");

  const [branding, setBranding] =
    useState<Branding | null>(null);

  const [brandingLoaded, setBrandingLoaded] =
    useState(false);

  const [brandingLoading, setBrandingLoading] =
    useState(false);

  const [saving, setSaving] = useState(false);

  const [brandingError, setBrandingError] =
    useState("");

  const [brandingSuccess, setBrandingSuccess] =
    useState("");

  const [logoUrl, setLogoUrl] =
    useState<string | null>(null);

  const handleLogoUrlChange = useCallback(
    (url: string | null) => {
      setLogoUrl(url);
    },
    []
  );

  // =====================================
  // LOAD BUSINESS OVERVIEW
  // =====================================

  const loadOverview = useCallback(async () => {
    setOverviewLoading(true);
    setOverviewError("");

    try {
      const { data, error } = await supabase.rpc(
        "get_brandsub_owner_overview",
        { p_business_id: businessId }
      );

      if (error) {
        throw error;
      }

      if (
        !data ||
        typeof data !== "object" ||
        Array.isArray(data)
      ) {
        throw new Error(
          "Invalid business overview response."
        );
      }

      const result = data as unknown as OwnerOverview;

      if (
        result.business_id !== businessId ||
        result.business_status !== "active" ||
        result.subscription_status !== "active"
      ) {
        throw new Error(
          "Business access verification failed."
        );
      }

      setOverview(result);
    } catch (err) {
      setOverview(null);

      setOverviewError(
        err instanceof Error
          ? err.message
          : "Unable to load business dashboard."
      );
    } finally {
      setOverviewLoading(false);
    }
  }, [businessId]);

  // =====================================
  // LOAD BRANDING
  // =====================================

  const loadBranding = useCallback(async () => {
    setBrandingLoading(true);
    setBrandingError("");
    setBrandingSuccess("");

    try {
      const { data, error } = await supabase.rpc(
        "get_brandsub_owner_branding",
        { p_business_id: businessId }
      );

      if (error) {
        throw error;
      }

      if (
        !isValidBranding(data) ||
        data.business_id !== businessId
      ) {
        throw new Error(
          "Invalid branding response."
        );
      }

      setBranding(data);
      setBrandingLoaded(true);
    } catch (err) {
      setBrandingError(
        err instanceof Error
          ? err.message
          : "Unable to load branding."
      );
    } finally {
      setBrandingLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (
      page === "branding" &&
      overview &&
      !brandingLoaded
    ) {
      void loadBranding();
    }
  }, [
    page,
    overview,
    brandingLoaded,
    loadBranding,
  ]);

  // =====================================
  // UPDATE BRANDING FORM
  // =====================================

  function updateBranding(
    field: BrandingField,
    value: string
  ) {
    setBranding((previous) => {
      if (!previous) {
        return previous;
      }

      return {
        ...previous,
        [field]: value,
      };
    });

    setBrandingSuccess("");
  }

  // =====================================
  // SAVE BRANDING
  // =====================================

  async function saveBranding(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!branding || saving || !overview) {
      return;
    }

    setSaving(true);
    setBrandingError("");
    setBrandingSuccess("");

    const displayName =
      branding.display_name.trim();

    const tagline =
      branding.tagline.trim();

    const primary =
      branding.primary_color.toUpperCase();

    const secondary =
      branding.secondary_color.toUpperCase();

    try {
      if (
        displayName.length < 3 ||
        displayName.length > 80
      ) {
        throw new Error(
          "Display name must be between 3 and 80 characters."
        );
      }

      if (tagline.length > 160) {
        throw new Error(
          "Tagline cannot exceed 160 characters."
        );
      }

      if (
        !hexPattern.test(primary) ||
        !hexPattern.test(secondary)
      ) {
        throw new Error(
          "Colors must use valid 6-digit HEX codes."
        );
      }

      const { data, error } = await supabase.rpc(
        "save_brandsub_owner_branding",
        {
          p_business_id: businessId,
          p_display_name: displayName,
          p_tagline: tagline,
          p_primary_color: primary,
          p_secondary_color: secondary,
        }
      );

      if (error) {
        throw error;
      }

      if (
        !isValidBranding(data) ||
        data.business_id !== businessId
      ) {
        throw new Error(
          "Invalid branding save response."
        );
      }

      setBranding(data);

      setBrandingSuccess(
        "Branding settings saved successfully!"
      );
    } catch (err) {
      setBrandingError(
        err instanceof Error
          ? err.message
          : "Unable to save branding."
      );
    } finally {
      setSaving(false);
    }
  }

  // =====================================
  // REFRESH CURRENT PAGE
  // =====================================

  const [paymentsRefreshKey, setPaymentsRefreshKey] = useState(0);

  function refreshCurrentPage() {
    if (page === "overview") {
      void loadOverview();
    } else if (page === "branding") {
      void loadBranding();
    } else if (page === "services") {
      setServicesRefreshKey(
        (current) => current + 1
      );
    } else if (page === "providers") {
      setProvidersRefreshKey(
        (current) => current + 1
      );
    } else if (page === "payments") {
      setPaymentsRefreshKey(current => current + 1);
    } else if (page === "plans") {
      setPlansRefreshKey(
        (current) => current + 1
      );
    } else if (page === "store") {
      setStoreRefreshKey(
        (current) => current + 1
      );
    }
  }

  // =====================================
  // BRAND COLORS
  // =====================================

  const previewPrimary =
    branding &&
    hexPattern.test(branding.primary_color)
      ? branding.primary_color
      : DEFAULT_PRIMARY;

  const previewSecondary =
    branding &&
    hexPattern.test(branding.secondary_color)
      ? branding.secondary_color
      : DEFAULT_SECONDARY;

  // =====================================
  // DASHBOARD
  // =====================================

  return (
    <div className="bo-layout">

      {/* SIDEBAR */}

      <aside className="bo-sidebar">

        <div className="bo-brand">
          <span className="bo-logo">B</span>

          <div>
            <strong>BrandSub</strong>
            <small>Business Management</small>
          </div>
        </div>

        <div className="bo-menu-label">
          BUSINESS MENU
        </div>

        <button
          type="button"
          className={`bo-menu-button ${
            page === "overview"
              ? "bo-menu-active"
              : ""
          }`}
          onClick={() => setPage("overview")}
        >
          ▦ Overview
        </button>

        <button
          type="button"
          className={`bo-menu-button ${
            page === "branding"
              ? "bo-menu-active"
              : ""
          }`}
          onClick={() => setPage("branding")}
        >
          ◈ Branding
        </button>

        <button
          type="button"
          className={`bo-menu-button ${
            page === "services"
              ? "bo-menu-active"
              : ""
          }`}
          onClick={() => setPage("services")}
        >
          ◉ VTU Services
        </button>

        <button
          type="button"
          className={`bo-menu-button ${
            page === "providers"
              ? "bo-menu-active"
              : ""
          }`}
          onClick={() => setPage("providers")}
        >
          API Providers
        </button>

        <button
          type="button"
          className={`bo-menu-button ${
            page === "plans"
              ? "bo-menu-active"
              : ""
          }`}
          onClick={() => setPage("plans")}
        >
          Data Plans
        </button>

        <button
          type="button"
          className={`bo-menu-button ${
            page === "store"
              ? "bo-menu-active"
              : ""
          }`}
          onClick={() => setPage("store")}
        >
          Customer Store Preview
        </button>

        <div className="bo-menu-label">
          COMING NEXT
        </div>

        <div className="bo-menu-placeholder">
          Customers
        </div>

        <div className="bo-menu-placeholder">
          Transactions
        </div>

        <div className="bo-menu-placeholder">
          Wallet
        </div>

        <button
          type="button"
          className={`bo-menu-button ${page === "payments" ? "bo-menu-active" : ""}`}
          onClick={() => setPage("payments")}
        >
          Payment Gateway
        </button>

        <div className="bo-sidebar-bottom">
          <button
            type="button"
            className="bo-back-sidebar"
            onClick={onBack}
          >
            ← My Businesses
          </button>

          <button
            type="button"
            className="bo-logout"
            onClick={() => void onLogout()}
          >
            Logout
          </button>
        </div>

      </aside>

      {/* MAIN CONTENT */}

      <main className="bo-main">

        {/* HEADER */}

        <header className="bo-header">
          <div>
            <span className="bo-eyebrow">
              BUSINESS WORKSPACE
            </span>

            <h1>
              {page === "overview"
                ? overview?.business_name ??
                  "Business Dashboard"
                : page === "branding"
                  ? "Branding Settings"
                  : page === "services"
                    ? "VTU Services"
                    : page === "providers"
                      ? "API Providers"
                      : page === "payments"
                        ? "Payment Gateway"
                      : page === "plans"
                        ? "Data Plans"
                        : "Customer Store Preview"}
            </h1>

            <p>
              {page === "overview"
                ? "Manage your VTU business from one place."
                : page === "branding"
                  ? "Customize your business appearance."
                  : page === "services"
                    ? "Manage available VTU services."
                    : page === "providers"
                      ? "Configure your preferred API providers."
                      : page === "payments"
                        ? "Manage your business's payment gateway connections."
                      : page === "plans"
                        ? "Manage data plans and selling prices."
                        : "Preview your branded customer storefront."}
            </p>
          </div>

          <button
            type="button"
            className="bo-refresh"
            disabled={
              overviewLoading ||
              brandingLoading ||
              saving
            }
            onClick={refreshCurrentPage}
          >
            Refresh
          </button>
        </header>

        {/* OVERVIEW ERRORS */}

        {overviewError && (
          <div
            className="bo-error"
            role="alert"
          >
            {overviewError}

            <p>
              Return to My Businesses
              and try again.
            </p>
          </div>
        )}

        {overviewLoading && !overview && (
          <div className="bo-panel">
            Loading business details...
          </div>
        )}

        {/* =================================
            OVERVIEW PAGE
        ================================= */}

        {overview && page === "overview" && (
          <>
            <section className="bo-welcome">
              <div>
                <span className="bo-welcome-label">
                  YOUR BUSINESS IS ACTIVE
                </span>

                <h2>
                  Welcome to {overview.business_name}
                </h2>

                <p>
                  Your subscription is active.
                  Continue setting up your VTU business.
                </p>
              </div>

              <span className="bo-active-badge">
                ● Active
              </span>
            </section>

            <section className="bo-stats">
              <article className="bo-stat">
                <span>Business Status</span>
                <strong>
                  {overview.business_status}
                </strong>
              </article>

              <article className="bo-stat">
                <span>Subscription</span>
                <strong>
                  {overview.subscription_status}
                </strong>
              </article>

              <article className="bo-stat">
                <span>Subscription Expiry</span>
                <strong>
                  {formatDate(
                    overview.subscription_expires_at
                  )}
                </strong>
              </article>
            </section>

            <section className="bo-panel">
              <h2>Business Information</h2>

              <div className="bo-info-row">
                <span>Business Name</span>
                <strong>
                  {overview.business_name}
                </strong>
              </div>

              <div className="bo-info-row">
                <span>Business Slug</span>
                <strong>
                  {overview.business_slug}
                </strong>
              </div>

              <div className="bo-info-row">
                <span>Subscription Started</span>
                <strong>
                  {formatDate(
                    overview.subscription_started_at
                  )}
                </strong>
              </div>

              <div className="bo-info-row">
                <span>Subscription Expires</span>
                <strong>
                  {formatDate(
                    overview.subscription_expires_at
                  )}
                </strong>
              </div>
            </section>

            <section className="bo-panel">
              <h2>Business Setup</h2>

              <p className="bo-description">
                Customize your branding and
                configure the services your
                customers will see.
              </p>

              <button
                type="button"
                className="bo-refresh"
                onClick={() => setPage("branding")}
              >
                Customize Branding
              </button>

              <div className="bo-setup-note">
                Your subscription is active.
                Configure VTU Services and Data Plans
                before previewing your customer store.
                Live purchases require additional
                payment and wallet integration.
              </div>
            </section>
          </>
        )}

        {/* =================================
            VTU SERVICES PAGE
        ================================= */}

        {overview && page === "services" && (
          <BusinessServices
            key={`${businessId}:${servicesRefreshKey}`}
            businessId={businessId}
          />
        )}

        {/* =================================
            API PROVIDERS PAGE
        ================================= */}

        {overview && page === "providers" && (
          <>
          <BusinessProviders
            key={`${businessId}:${providersRefreshKey}`}
            businessId={businessId}
          />

          </>
        )}

        {overview && page === "payments" && (
          <BusinessPaystackSettings
            key={`paystack:${businessId}:${paymentsRefreshKey}`}
            businessId={businessId}
          />
        )}

        {/* =================================
            DATA PLANS PAGE
        ================================= */}

        {overview && page === "plans" && (
          <BusinessDataPlans
            key={`${businessId}:${plansRefreshKey}`}
            businessId={businessId}
          />
        )}

        {/* =================================
            CUSTOMER STORE PREVIEW PAGE
        ================================= */}

        {overview && page === "store" && (
          <BusinessCustomerStore
            key={`${businessId}:${storeRefreshKey}`}
            businessId={businessId}
          />
        )}

        {/* =================================
            BRANDING PAGE
        ================================= */}

        {overview && page === "branding" && (
          <>
            {brandingError && (
              <div
                className="bo-error"
                role="alert"
              >
                {brandingError}
              </div>
            )}

            {brandingSuccess && (
              <div
                className="bo-branding-success"
                role="status"
              >
                {brandingSuccess}
              </div>
            )}

            {brandingLoading && (
              <div className="bo-panel">
                Loading branding settings...
              </div>
            )}

            {/* LOGO UPLOAD */}

            {branding && (
              <BusinessLogoUpload
                businessId={businessId}
                onLogoUrlChange={
                  handleLogoUrlChange
                }
              />
            )}

            {/* BRANDING FORM AND LIVE PREVIEW */}

            {branding && (
              <div className="bo-branding-grid">

                {/* FORM */}

                <section className="bo-panel">
                  <h2>Customize Your Brand</h2>

                  <p className="bo-description">
                    Update your display name,
                    tagline and brand colors.
                  </p>

                  <form
                    className="bo-branding-form"
                    onSubmit={saveBranding}
                  >
                    <label htmlFor="bo-display-name">
                      Display Name
                    </label>

                    <input
                      id="bo-display-name"
                      type="text"
                      value={branding.display_name}
                      minLength={3}
                      maxLength={80}
                      required
                      onChange={(event) =>
                        updateBranding(
                          "display_name",
                          event.target.value
                        )
                      }
                    />

                    <label htmlFor="bo-tagline">
                      Business Tagline
                    </label>

                    <textarea
                      id="bo-tagline"
                      value={branding.tagline}
                      rows={3}
                      maxLength={160}
                      placeholder="Fast and reliable VTU services"
                      onChange={(event) =>
                        updateBranding(
                          "tagline",
                          event.target.value
                        )
                      }
                    />

                    <label htmlFor="bo-primary">
                      Primary Color
                    </label>

                    <div className="bo-color-field">
                      <input
                        id="bo-primary"
                        type="color"
                        value={previewPrimary}
                        onChange={(event) =>
                          updateBranding(
                            "primary_color",
                            event.target.value.toUpperCase()
                          )
                        }
                      />

                      <input
                        type="text"
                        aria-label="Primary HEX color"
                        value={branding.primary_color}
                        maxLength={7}
                        pattern="#[0-9A-Fa-f]{6}"
                        required
                        onChange={(event) =>
                          updateBranding(
                            "primary_color",
                            event.target.value
                          )
                        }
                      />
                    </div>

                    <label htmlFor="bo-secondary">
                      Secondary Color
                    </label>

                    <div className="bo-color-field">
                      <input
                        id="bo-secondary"
                        type="color"
                        value={previewSecondary}
                        onChange={(event) =>
                          updateBranding(
                            "secondary_color",
                            event.target.value.toUpperCase()
                          )
                        }
                      />

                      <input
                        type="text"
                        aria-label="Secondary HEX color"
                        value={branding.secondary_color}
                        maxLength={7}
                        pattern="#[0-9A-Fa-f]{6}"
                        required
                        onChange={(event) =>
                          updateBranding(
                            "secondary_color",
                            event.target.value
                          )
                        }
                      />
                    </div>

                    <button
                      type="submit"
                      className="bo-branding-save"
                      disabled={saving || brandingLoading}
                    >
                      {saving
                        ? "Saving Changes..."
                        : "Save Branding Changes"}
                    </button>
                  </form>
                </section>

                {/* LIVE BRAND PREVIEW */}

                <section className="bo-panel">
                  <h2>Live Brand Preview</h2>

                  <p className="bo-description">
                    Preview your future customer app
                    using your brand colors and logo.
                  </p>

                  <div className="bo-app-preview">
                    <div
                      className="bo-preview-header"
                      style={{
                        backgroundColor: previewSecondary,
                      }}
                    >
                      <div className="bo-preview-logo">
                        {logoUrl ? (
                          <img
                            src={logoUrl}
                            alt={`${branding.display_name} logo`}
                            className="bo-live-logo"
                          />
                        ) : (
                          branding.display_name
                            .trim()
                            .charAt(0)
                            .toUpperCase() || "B"
                        )}
                      </div>

                      <strong>
                        {branding.display_name ||
                          "My Business"}
                      </strong>
                    </div>

                    <div className="bo-preview-content">
                      <h3>
                        Welcome to{" "}
                        {branding.display_name ||
                          "My Business"}
                      </h3>

                      <p>
                        {branding.tagline ||
                          "Your trusted VTU platform"}
                      </p>

                      <div className="bo-preview-services">
                        <div>Data</div>
                        <div>Airtime</div>
                        <div>Cable TV</div>
                        <div>Electricity</div>
                      </div>

                      <div
                        className="bo-preview-action"
                        style={{
                          backgroundColor: previewPrimary,
                        }}
                      >
                        Get Started
                      </div>
                    </div>
                  </div>

                  <div className="bo-preview-note">
                    This is a visual preview only.
                    Customer purchases are not
                    operational yet.
                  </div>
                </section>

              </div>
            )}
          </>
        )}

      </main>
    </div>
  );
}
