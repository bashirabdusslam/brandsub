import brandSubMark from "./assets/brandsub-mark-navy.png";
import ProviderNotifications from "./ProviderNotifications";
import ProviderCustomerQr from "./ProviderCustomerQr";
import ProviderCustomerManagement from "./ProviderCustomerManagement";
import {useOwnerViewHistory,type OwnerPage} from "./useOwnerViewHistory";
import {workspacePages,workspaceGroups} from "./providerWorkspacePages";
import "./ProviderWorkspace.css";
import ProviderAirtimeSettings from "./ProviderAirtimeSettings";
import ProviderDataReadiness from "./ProviderDataReadiness";
import ProviderAppThemeSettings from "./ProviderAppThemeSettings";
import ProviderContactSettings from "./ProviderContactSettings";
import ProviderDownloadLinks from "./ProviderDownloadLinks";

import {
  useCallback,
  useEffect,
  useState,
  useRef,
} from "react";

import type { FormEvent, CSSProperties } from "react";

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

type Page = OwnerPage;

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

function OwnerBusinessDashboardBody({
  businessId,
  onBack,
  onLogout,
}: Props) {
  const [managementBusy,setManagementBusy]=useState(false);
  const [managementRefresh,setManagementRefresh]=useState(0);

  const [menuOpen, setMenuOpen] = useState(false);
  const [linkNotice, setLinkNotice] = useState("");
  const [logoutBusy, setLogoutBusy] = useState(false);
  const menuDialog = useRef<HTMLDialogElement>(null);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const dialog = menuDialog.current;
    if (!dialog || !menuOpen) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.showModal();
    return () => { dialog.close(); document.body.style.overflow = overflow; menuTrigger.current?.focus(); };
  }, [menuOpen]);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 821px)");
    const closeOnDesktop = () => { if (media.matches) setMenuOpen(false); };
    media.addEventListener("change", closeOnDesktop);
    return () => media.removeEventListener("change", closeOnDesktop);
  }, []);
  function navigate(next: Page) {
    if(managementBusy||logoutBusy||saving)return;
    changePage(next); setMenuOpen(false); setLinkNotice("");
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  async function signOut() {
    if (logoutBusy||managementBusy) return;
    setLogoutBusy(true);
    try { await onLogout(); }
    catch { setOverviewError("Could not sign out. Please try again."); }
    finally { setLogoutBusy(false); }
  }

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
  const {page:storedPage,navigate:changePage}=useOwnerViewHistory(businessId,{blocked:managementBusy||logoutBusy||saving,menuOpen,closeMenu:()=>setMenuOpen(false),onBack});
  const page:Page=storedPage === "management" ? "customers" : storedPage;
  const [openGroup,setOpenGroup]=useState<string|null>(null);
  useEffect(()=>{setOpenGroup(workspaceGroups.find(group=>group.pages.includes(page))?.id??null);},[page]);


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
      (page === "branding" || page === "appearance") &&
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
    if(managementBusy)return;
    if(!overview){void loadOverview();return;}
    if(page==="appearance"){void loadBranding();setManagementRefresh(v=>v+1);return;}
    if(["customers","wallet","orders","pending","ledger","tiers","audit","notifications","appearance","contacts","data-setup"].includes(page)){setManagementRefresh(v=>v+1);return;}
    if (page === "overview" || page === "app") {
      void loadOverview();
    } else if (page === "branding") {
      void loadBranding();
    } else if (page === "services" || page === "airtime-settings") {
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

  const pageTitles = Object.fromEntries(Object.entries(workspacePages).map(([key,value])=>[key,value.title])) as Record<Page,string>;
  const pageDescriptions = Object.fromEntries(Object.entries(workspacePages).map(([key,value])=>[key,value.description])) as Record<Page,string>;
  const customerLink = overview ? `https://brandsub.vercel.app/customer?provider=${encodeURIComponent(overview.business_slug)}&screen=register` : "";
  async function copyLink() {
    try { await navigator.clipboard.writeText(customerLink); setLinkNotice("Customer link copied."); }
    catch { setLinkNotice("Select the link above and copy it manually."); }
  }
  async function shareLink() {
    if (!navigator.share) { await copyLink(); return; }
    try { await navigator.share({title:overview?.business_name ?? "Customer App",url:customerLink});setLinkNotice("Share window opened."); }
    catch (err) { if (!(err instanceof Error && err.name === "AbortError")) setLinkNotice("Could not share. Use Copy Link instead."); }
  }
  function renderMenu(mobile: boolean) {
    const item=(id:Page)=><button type="button" key={id} className={`bo-menu-button ${page===id?"bo-menu-active":""}`} aria-current={page===id?"page":undefined} disabled={managementBusy||logoutBusy||saving} onClick={()=>navigate(id)}><span>{workspacePages[id].title}</span></button>;
    return <>
      <div className="bo-brand"><span className="bo-logo bo-logo-mark"><img src={brandSubMark} alt="" /></span><div><strong>BrandSub</strong><small>Provider account</small></div>{mobile&&<button type="button" className="bo-menu-close" aria-label="Close business menu" onClick={()=>setMenuOpen(false)}>×</button>}</div>
      <div className="bo-business-chip"><span>{(overview?.business_name??"B").slice(0,1).toUpperCase()}</span><div><strong>{overview?.business_name??"Loading…"}</strong><small>{overview?.business_slug??"Your business"}</small></div></div>
      <nav className="bo-workspace-nav" aria-label="Business navigation">
        {item("overview")}
        {workspaceGroups.map(group=><section className="bo-nav-group" key={group.id}><button type="button" className="bo-group-toggle" aria-expanded={openGroup===group.id} onClick={()=>setOpenGroup(openGroup===group.id?null:group.id)}><span>{group.label}</span><span aria-hidden="true">{openGroup===group.id?"−":"+"}</span></button>{openGroup===group.id&&<div className="bo-group-items">{group.pages.map(item)}</div>}</section>)}
      </nav>
      <div className="bo-sidebar-bottom"><button type="button" className="bo-back-sidebar" disabled={managementBusy||logoutBusy||saving} onClick={onBack}>← My Businesses</button><button type="button" className="bo-logout" disabled={logoutBusy||managementBusy||saving} onClick={()=>void signOut()}>{logoutBusy?"Signing out…":"Logout"}</button></div>
    </>;
  }

  // =====================================
  // DASHBOARD
  // =====================================

  return (
    <div className="bo-layout bo-simple-workspace" style={{"--bo-accent": previewPrimary} as CSSProperties}>

      <aside className="bo-sidebar">{renderMenu(false)}</aside>
      <dialog ref={menuDialog} className="bo-mobile-menu" onCancel={event => {event.preventDefault();setMenuOpen(false);}} onClick={event => {if(event.target === event.currentTarget)setMenuOpen(false);}}>
        <aside className="bo-mobile-menu-content">{renderMenu(true)}</aside>
      </dialog>

      {/* MAIN CONTENT */}

      <main className="bo-main">

        {/* HEADER */}

        <header className="bo-header">
          <button ref={menuTrigger} type="button" className="bo-mobile-toggle" aria-label="Open business menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 6h18M3 12h18M3 18h18"/></svg></button>
          <div>
            <span className="bo-eyebrow">
              BUSINESS WORKSPACE
            </span>

            <h1>{page === "overview" ? overview?.business_name ?? "Business Dashboard" : pageTitles[page]}</h1>
            <p>{pageDescriptions[page]}</p>
          </div>

          {["overview","branding","appearance","contacts","store","app"].includes(page) && <button
            type="button"
            className="bo-refresh"
            disabled={
              overviewLoading ||
              brandingLoading ||
              saving || managementBusy || page === "notifications"
            }
            onClick={refreshCurrentPage}
          >
            Refresh
          </button>}
        </header>

        {overview && page!=="overview" && <details className="bo-page-help"><summary>How to use this page</summary><ol>{workspacePages[page].steps.map(step=><li key={step}>{step}</li>)}</ol></details>}

        {overview && page === "app" && <section className="bo-panel bo-customer-link">
          <div className="bo-link-badge">CUSTOMER ACCESS</div><h2>Your customer app link</h2>
          <p className="bo-description">Share this link with your customers. It opens your branded customer portal with your provider selected for registration.</p>
          <label className="bo-link-label" htmlFor="bo-customer-url">Customer link</label>
          <input id="bo-customer-url" readOnly value={customerLink} onFocus={event => event.target.select()}/>
          <div className="bo-link-actions"><button type="button" className="bo-branding-save" onClick={() => void copyLink()}>Copy Link</button><button type="button" className="bo-refresh" onClick={() => void shareLink()}>Share Link</button><a href={customerLink} target="_blank" rel="noopener noreferrer">Open Customer App ↗</a></div>
          {linkNotice && <p role="status" className="bo-link-notice">{linkNotice}</p>}
          <p className="bo-setup-note">This web link opens your customer portal with your provider selected.</p>
          <ProviderCustomerQr businessSlug={overview.business_slug} businessName={overview.business_name}/>
          <ProviderDownloadLinks businessSlug={overview.business_slug}/>
        </section>}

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
                  BUSINESS WORKSPACE
                </span>

                <h2>
                  Welcome to {overview.business_name}
                </h2>

                <p>
                  Manage your services, pricing and customer experience.
                </p>
              </div>

              <span className="bo-active-badge">
                {overview.business_status}
              </span>
            </section>

            <section className="bo-quick-grid" aria-label="Quick actions">
              {([ ["customers","Customers","Find or manage a customer"], ["wallet","Add Money","Credit a customer wallet"], ["pending","Pending Sales","Check unfinished purchases"], ["notifications","Send a Message","Reach your customers"] ] as const).map(([id,title,detail]) => <button key={id} type="button" onClick={() => navigate(id)}><span className="bo-quick-symbol">{title.slice(0,1)}</span><strong>{title}</strong><small>{detail}</small><span className="bo-quick-arrow" aria-hidden="true">↗</span></button>)}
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

            <details className="bo-panel bo-business-details">
              <summary>Business details</summary>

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
            </details>

            <details className="bo-panel bo-first-setup"><summary>First time? Set up your business</summary><ol>{([ ["branding","Add your logo and colors"],["providers","Connect your API supplier"],["plans","Add data plans and prices"],["services","Choose customer services"],["payments","Set up customer payments"],["store","Preview and publish your app"],["data-setup","Enable data sales"],["app","Share your app link"] ] as const).map(([id,label])=><li key={id}><button type="button" onClick={()=>navigate(id)}>{label} <span aria-hidden="true">→</span></button></li>)}</ol></details>
          </>
        )}

        {/* =================================
            VTU SERVICES PAGE
        ================================= */}

        {overview && (["customers","wallet","orders","pending","ledger","tiers","audit"] as string[]).includes(page) && <ProviderCustomerManagement key={`${businessId}:${page}:${managementRefresh}`} businessId={businessId} onBusy={setManagementBusy} view={page as "customers"|"wallet"|"orders"|"pending"|"ledger"|"tiers"|"audit"} onOpenView={next=>navigate(next)}/>}
        {overview && page === "notifications" && <ProviderNotifications key={`messages:${businessId}`} businessId={businessId}/>}
        {overview && page === "appearance" && brandingError && <p className="bo-error" role="alert">{brandingError}</p>}
        {overview && page === "appearance" && !branding && !brandingError && <p role="status">Loading your business design…</p>}
        {overview && page === "appearance" && branding && <ProviderAppThemeSettings key={`theme:${businessId}:${managementRefresh}`} businessId={businessId} businessName={branding?.display_name || overview.business_name} primaryColor={branding?.primary_color || DEFAULT_PRIMARY} secondaryColor={branding?.secondary_color || DEFAULT_SECONDARY}/>}
        {overview && page === "contacts" && <ProviderContactSettings key={`contacts:${businessId}:${managementRefresh}`} businessId={businessId}/>}
        {overview && page === "data-setup" && <ProviderDataReadiness key={`readiness:${businessId}:${managementRefresh}`} businessId={businessId}/>}
        {overview && page === "airtime-settings" && <ProviderAirtimeSettings key={`airtime:${businessId}:${servicesRefreshKey}`} businessId={businessId}/>}


          {overview && page === "services" && (
          <>
          <BusinessServices
            key={`${businessId}:${servicesRefreshKey}`}
            businessId={businessId}
          />
          </>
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
          <>
          <BusinessDataPlans
            key={`${businessId}:${plansRefreshKey}`}
            businessId={businessId}
          />
          </>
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

export default function BusinessOwnerDashboard(props:Props){return <OwnerBusinessDashboardBody key={props.businessId} {...props}/>;}
