import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import brandSubMark from "../assets/brandsub-mark-navy.png";
import { Icon } from "./icons";
import "./KoliAdmin.css";

export type ShellItem = { id: string; title: string; icon: string; badge?: number };
export type ShellGroup = { label: string; items: ShellItem[] };

type Props = {
  product: string;
  groups: ShellGroup[];
  active: string;
  onNavigate: (id: string) => void;
  title: string;
  subtitle: ReactNode;
  avatar: string;
  onAvatar: () => void;
  onBell?: () => void;
  bellDot?: boolean;
  onLogout: () => void;
  logoutBusy?: boolean;
  disabled?: boolean;
  collapseKey: string;
  narrow?: boolean;
  children: ReactNode;
};

/** KoliData-style admin shell: grouped sidebar, collapsible icon rail on desktop, drawer on phones. */
export default function Shell(p: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem(p.collapseKey) === "1"; } catch { return false; } });
  const drawer = useRef<HTMLDialogElement>(null);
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
  function go(id: string) { if (p.disabled) return; setMenuOpen(false); p.onNavigate(id); }
  function toggle() { setCollapsed((c) => { try { localStorage.setItem(p.collapseKey, c ? "0" : "1"); } catch { /* ignore */ } return !c; }); }
  const badge = (n?: number) => n && n > 0 ? <em className="ka-badge" style={{ fontStyle: "normal" }}>{n >= 50 ? "50+" : n}</em> : null;

  const side = (mobile: boolean) => <aside className="ka-side" aria-label="Admin navigation">
    <div className="ka-brand">
      <img src={brandSubMark} alt="" />
      <div><strong>BrandSub</strong><small>{p.product}</small></div>
      {mobile && <button type="button" className="ka-icon-btn ka-drawer-close" aria-label="Close menu" onClick={() => setMenuOpen(false)}><Icon name="close" /></button>}
    </div>
    <nav className="ka-nav">
      {p.groups.map((g) => <div key={g.label}>
        <div className="ka-nav-label">{g.label}</div>
        {g.items.map((it) => <button key={it.id} type="button" title={it.title} className={`ka-nav-item${p.active === it.id ? " is-active" : ""}`} aria-current={p.active === it.id ? "page" : undefined} disabled={p.disabled} onClick={() => go(it.id)}>
          <Icon name={it.icon} /><span>{it.title}</span>{badge(it.badge)}
        </button>)}
      </div>)}
    </nav>
    <div className="ka-side-foot">
      {!mobile && <button type="button" className="ka-nav-item ka-collapse" title={collapsed ? "Expand" : "Collapse"} onClick={toggle}><Icon name={collapsed ? "chevR" : "chevL"} /><span>Collapse</span></button>}
      <button type="button" className="ka-nav-item ka-logout" title="Logout" disabled={p.disabled || p.logoutBusy} onClick={p.onLogout}><Icon name="logout" /><span>{p.logoutBusy ? "Signing out…" : "Logout"}</span></button>
    </div>
  </aside>;

  return <div className="ka">
    <div className={`ka-shell${collapsed ? " is-collapsed" : ""}`}>
      {side(false)}
      <dialog ref={drawer} className="ka-drawer" onCancel={(e) => { e.preventDefault(); setMenuOpen(false); }} onClick={(e) => { if (e.target === e.currentTarget) setMenuOpen(false); }}>
        {side(true)}
      </dialog>
      <div className="ka-main">
        <header className="ka-top">
          <button type="button" className="ka-icon-btn ka-burger" aria-label="Open menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Icon name="menu" /></button>
          <div className="ka-top-title"><strong>{p.title}</strong><small>{p.subtitle}</small></div>
          {p.onBell && <button type="button" className="ka-icon-btn" aria-label="Needs attention" onClick={p.onBell}><Icon name="bell" />{p.bellDot && <span className="ka-dot" />}</button>}
          <button type="button" className="ka-avatar" aria-label="Settings" onClick={p.onAvatar}>{p.avatar}</button>
        </header>
        <main className={`ka-content${p.narrow ? " is-narrow" : ""}`}>{p.children}</main>
      </div>
    </div>
  </div>;
}
