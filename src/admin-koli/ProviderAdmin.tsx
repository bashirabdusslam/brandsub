import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import brandSubMark from "../assets/brandsub-mark-navy.png";
import { supabase } from "../lib/supabase";
import { Icon } from "./icons";
import { initials } from "./ui";
import { errText, useRpc } from "./data";
import type { Overview, TxResult } from "./data";
import { navGroups, pageInfo, useAdminNav } from "./nav";
import type { AdminPage } from "./nav";
import type { AdminCtx, Branding } from "./ctx";
import Dashboard from "./pages/Dashboard";
import Business from "./pages/Business";
import Analytics from "./pages/Analytics";
import Wallet from "./pages/Wallet";
import Customers from "./pages/Customers";
import Subscription from "./pages/Subscription";
import BrandingPage from "./pages/Branding";
import Vtu from "./pages/Vtu";
import Referrals from "./pages/Referrals";
import PaymentGateway from "./pages/PaymentGateway";
import Settlement from "./pages/Settlement";
import ErrorLogs from "./pages/ErrorLogs";
import Kyc from "./pages/Kyc";
import Profile from "./pages/Profile";
import Notifications from "./pages/Notifications";
import "../BusinessOwnerDashboard.css";
import "./KoliAdmin.css";

const HEX = /^#[0-9A-Fa-f]{6}$/;
const narrowPages: AdminPage[] = ["business", "branding", "kyc", "notifications", "settlement", "referrals", "payments"];

type Props = { businessId: string; email?: string; onBack: () => void; onLogout: () => void | Promise<void> };

function Body({ businessId, email, onBack, onLogout }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem("brandsub-admin-collapsed") === "1"; } catch { return false; } });
  const [busy, setBusy] = useState(false);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [overviewError, setOverviewError] = useState("");
  const [branding, setBranding] = useState<Branding | null>(null);
  const [userEmail, setUserEmail] = useState(email ?? "");
  const drawer = useRef<HTMLDialogElement>(null);
  const { page, navigate: go } = useAdminNav(businessId, { blocked: busy || logoutBusy, menuOpen, closeMenu: () => setMenuOpen(false), onBack });

  const loadOverview = useCallback(async () => {
    setOverviewError("");
    try {
      const { data, error } = await supabase.rpc("get_brandsub_owner_overview", { p_business_id: businessId });
      if (error) throw error;
      const o = data as Overview;
      if (!o || o.business_id !== businessId || o.business_status !== "active" || o.subscription_status !== "active") throw new Error("Business access verification failed.");
      setOverview(o);
    } catch (e) { setOverview(null); setOverviewError(errText(e)); }
  }, [businessId]);
  const loadBranding = useCallback(async () => {
    const { data, error } = await supabase.rpc("get_brandsub_owner_branding", { p_business_id: businessId });
    if (!error && data && typeof data === "object" && (data as Branding).business_id === businessId) setBranding(data as Branding);
  }, [businessId]);
  useEffect(() => { void loadOverview(); void loadBranding(); }, [loadOverview, loadBranding]);
  useEffect(() => { if (!email) void supabase.auth.getUser().then(({ data }) => setUserEmail(data.user?.email ?? "")); }, [email]);
  const pending = useRpc<TxResult>("brandsub_owner_transactions", overview ? { p_business_id: businessId, p_status: "pending", p_customer_id: null, p_offset: 0 } : null);
  const pendingCount = pending.data?.orders?.length ?? 0;

  useEffect(() => {
    const d = drawer.current;
    if (!d) return;
    if (menuOpen && !d.open) d.showModal();
    if (!menuOpen && d.open) d.close();
  }, [menuOpen]);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 901px)");
    const close = () => { if (media.matches) setMenuOpen(false); };
    media.addEventListener("change", close);
    return () => media.removeEventListener("change", close);
  }, []);

  function navigate(next: AdminPage) { if (busy || logoutBusy) return; setMenuOpen(false); go(next); }
  function toggleCollapse() { setCollapsed((c) => { try { localStorage.setItem("brandsub-admin-collapsed", c ? "0" : "1"); } catch { /* ignore */ } return !c; }); }
  async function signOut() {
    if (logoutBusy || busy) return;
    setLogoutBusy(true);
    try { await onLogout(); } catch { setOverviewError("Could not sign out. Please try again."); } finally { setLogoutBusy(false); }
  }

  const accent = branding && HEX.test(branding.primary_color) ? branding.primary_color : null;
  const style = (accent ? { "--ka-accent": accent, "--ka-accent-2": `color-mix(in srgb, ${accent} 80%, #fff)` } : {}) as CSSProperties;
  const name = branding?.display_name || overview?.business_name || "Your business";

  const ctx: AdminCtx = {
    businessId, overview, branding, email: userEmail, navigate, setBusy, pendingCount,
    reloadOverview: () => { void loadOverview(); pending.reload(); },
    reloadBranding: () => { void loadBranding(); },
  };

  const sidebar = (mobile: boolean) => <aside className="ka-side" aria-label="Business navigation">
    <div className="ka-brand">
      <img src={brandSubMark} alt="" />
      <div><strong>BrandSub</strong><small>Business</small></div>
      {mobile && <button type="button" className="ka-icon-btn ka-drawer-close" aria-label="Close menu" onClick={() => setMenuOpen(false)}><Icon name="close" /></button>}
    </div>
    <nav className="ka-nav">
      {navGroups.map((g) => <div key={g.label}>
        <div className="ka-nav-label">{g.label}</div>
        {g.pages.map((id) => <button key={id} type="button" title={pageInfo[id].title} className={`ka-nav-item${page === id ? " is-active" : ""}`} aria-current={page === id ? "page" : undefined} onClick={() => navigate(id)}>
          <Icon name={pageInfo[id].icon} /><span>{pageInfo[id].title}</span>
          {id === "errors" && pendingCount > 0 && <em className="ka-badge" style={{ fontStyle: "normal" }}>{pendingCount >= 50 ? "50+" : pendingCount}</em>}
        </button>)}
        {g.label === "Account" && <button type="button" className="ka-nav-item" title="Switch business" onClick={onBack} disabled={busy || logoutBusy}><Icon name="refresh" /><span>Switch business</span></button>}
      </div>)}
    </nav>
    <div className="ka-side-foot">
      {!mobile && <button type="button" className="ka-nav-item ka-collapse" title={collapsed ? "Expand" : "Collapse"} onClick={toggleCollapse}><Icon name={collapsed ? "chevR" : "chevL"} /><span>Collapse</span></button>}
      <button type="button" className="ka-nav-item ka-logout" title="Logout" disabled={busy || logoutBusy} onClick={() => void signOut()}><Icon name="logout" /><span>{logoutBusy ? "Signing out…" : "Logout"}</span></button>
    </div>
  </aside>;

  const pages: Record<AdminPage, () => ReactNode> = {
    dashboard: () => <Dashboard ctx={ctx} />, business: () => <Business ctx={ctx} />, analytics: () => <Analytics ctx={ctx} />,
    wallet: () => <Wallet ctx={ctx} />, customers: () => <Customers ctx={ctx} />, subscription: () => <Subscription ctx={ctx} />,
    branding: () => <BrandingPage ctx={ctx} />, vtu: () => <Vtu ctx={ctx} />, referrals: () => <Referrals ctx={ctx} />,
    payments: () => <PaymentGateway ctx={ctx} />, settlement: () => <Settlement ctx={ctx} />, errors: () => <ErrorLogs ctx={ctx} />,
    kyc: () => <Kyc ctx={ctx} />, profile: () => <Profile ctx={ctx} />, notifications: () => <Notifications ctx={ctx} />,
  };

  return <div className="ka" style={style}>
    <div className={`ka-shell${collapsed ? " is-collapsed" : ""}`}>
      {sidebar(false)}
      <dialog ref={drawer} className="ka-drawer" onCancel={(e) => { e.preventDefault(); setMenuOpen(false); }} onClick={(e) => { if (e.target === e.currentTarget) setMenuOpen(false); }}>
        {sidebar(true)}
      </dialog>
      <div className="ka-main">
        <header className="ka-top">
          <button type="button" className="ka-icon-btn ka-burger" aria-label="Open menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Icon name="menu" /></button>
          <div className="ka-top-title"><strong>{pageInfo[page].title}</strong><small>{overview ? overview.business_slug.toUpperCase() : "Loading…"}</small></div>
          <button type="button" className="ka-icon-btn" aria-label="Notifications" onClick={() => navigate("notifications")}><Icon name="bell" />{pendingCount > 0 && <span className="ka-dot" />}</button>
          <button type="button" className="ka-avatar" aria-label="Profile" onClick={() => navigate("profile")}>{initials(name)}</button>
        </header>
        <main className={`ka-content${narrowPages.includes(page) ? " is-narrow" : ""}`}>
          {overviewError && <div className="ka-note n-red" role="alert"><Icon name="alert" /><div>{overviewError}<br /><button type="button" className="ka-link" onClick={onBack}>Return to My businesses</button></div></div>}
          {!overview && !overviewError && <p className="ka-loading" role="status">Loading your business…</p>}
          {overview && <div key={page}>{pages[page]()}</div>}
        </main>
      </div>
    </div>
  </div>;
}

export default function ProviderAdmin(props: Props) { return <Body key={props.businessId} {...props} />; }
