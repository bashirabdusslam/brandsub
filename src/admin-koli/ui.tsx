import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Icon } from "./icons";

export type Tone = "indigo" | "green" | "amber" | "red" | "blue" | "violet" | "slate";

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return <header className="ka-head"><div><h1>{title}</h1>{subtitle && <p>{subtitle}</p>}</div>{actions && <div className="ka-head-actions">{actions}</div>}</header>;
}

export function Chip({ icon, tone = "indigo" }: { icon: string; tone?: Tone }) {
  return <span className={`ka-chip c-${tone}`}><Icon name={icon} /></span>;
}

export function StatCard({ label, value, sub, icon, tone = "indigo" }: { label: string; value: ReactNode; sub?: ReactNode; icon: string; tone?: Tone }) {
  return <article className="ka-card ka-stat">
    <div className="ka-stat-top"><span className="ka-stat-label">{label}</span><Chip icon={icon} tone={tone} /></div>
    <strong className="ka-stat-value">{value}</strong>
    {sub && <span className="ka-stat-sub">{sub}</span>}
  </article>;
}

export function LinkCard({ icon, tone = "indigo", title, detail, onClick }: { icon: string; tone?: Tone; title: string; detail: string; onClick: () => void }) {
  return <button type="button" className="ka-linkcard" onClick={onClick}><Chip icon={icon} tone={tone} /><div><strong>{title}</strong><small>{detail}</small></div><Icon name="chevR" className="ka-arrow" /></button>;
}

export type PillTone = "green" | "red" | "amber" | "indigo" | "blue" | "slate";
export function Pill({ tone = "slate", children }: { tone?: PillTone; children: ReactNode }) {
  return <span className={`ka-pill p-${tone}`}>{children}</span>;
}

export function statusTone(status: string): PillTone {
  const s = status.toLowerCase();
  if (["active", "successful", "success", "connected", "verified", "live", "enabled", "approved"].includes(s)) return "green";
  if (["blocked", "failed", "disabled", "rejected", "suspended", "expired", "inactive"].includes(s)) return "red";
  if (["pending", "processing", "queued", "review", "created", "not tested", "expiring"].includes(s)) return "amber";
  if (["refunded", "info", "manual"].includes(s)) return "blue";
  return "slate";
}

export function StatusPill({ status, label }: { status: string; label?: string }) {
  const text = label ?? status.replace(/_/g, " ");
  return <Pill tone={statusTone(status)}>{text.charAt(0).toUpperCase() + text.slice(1)}</Pill>;
}

export function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return <div className="ka-row"><span>{label}</span><strong>{children}</strong></div>;
}

export function Empty({ icon = "inbox", title, text, tone = "slate", children }: { icon?: string; title: string; text?: string; tone?: Tone; children?: ReactNode }) {
  return <div className="ka-empty"><Chip icon={icon} tone={tone} /><h3>{title}</h3>{text && <p>{text}</p>}{children}</div>;
}

export function Note({ tone, icon = "info", children }: { tone?: "amber" | "green" | "red"; icon?: string; children: ReactNode }) {
  return <div className={`ka-note${tone ? " n-" + tone : ""}`}><Icon name={icon} /><div>{children}</div></div>;
}

export function Soon({ children = "Coming soon" }: { children?: ReactNode }) {
  return <span className="ka-soon">{children}</span>;
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; label: string }) {
  return <div className="ka-seg" role="tablist" aria-label={label}>{options.map(([id, text]) => <button key={id} type="button" role="tab" aria-selected={value === id} className={value === id ? "is-on" : ""} onClick={() => onChange(id)}>{text}</button>)}</div>;
}

export function Tabs<T extends string>({ value, options, onChange, variant = "line" }: { value: T; options: readonly (readonly [T, string, string?])[]; onChange: (v: T) => void; variant?: "line" | "pill" }) {
  return <div className={variant === "pill" ? "ka-pilltabs" : "ka-tabs"} role="tablist">{options.map(([id, text, icon]) => <button key={id} type="button" role="tab" aria-selected={value === id} className={value === id ? "is-on" : ""} onClick={() => onChange(id)}>{icon && <Icon name={icon} />}{text}</button>)}</div>;
}

export function Switch({ on, onChange, disabled, label }: { on: boolean; onChange?: (v: boolean) => void; disabled?: boolean; label: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`ka-switch${on ? " is-on" : ""}`} disabled={disabled} onClick={() => onChange?.(!on)} />;
}

export function RefreshButton({ onClick, busy }: { onClick: () => void; busy?: boolean }) {
  return <button type="button" className="ka-btn ka-refresh" disabled={busy} aria-label={busy ? "Refreshing" : "Refresh"} onClick={onClick}><Icon name="refresh" /><span className="ka-btn-label">{busy ? "Refreshing…" : "Refresh"}</span></button>;
}

export function Sheet({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return <dialog ref={ref} className="ka-sheet" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    {open && <div className="ka-sheet-body">{children}</div>}
  </dialog>;
}

export function Card({ title, subtitle, action, children, className }: { title?: ReactNode; subtitle?: ReactNode; action?: ReactNode; children?: ReactNode; className?: string }) {
  return <section className={`ka-card${className ? " " + className : ""}`}>
    {(title || action) && <div className="ka-card-head"><div>{title && <h2>{title}</h2>}{subtitle && <p>{subtitle}</p>}</div>{action}</div>}
    {children}
  </section>;
}

export function initials(name: string | null | undefined) {
  const t = (name ?? "").trim();
  return (t ? t.charAt(0) : "B").toUpperCase();
}

/** Titled form/settings card: tinted icon chip, title, optional subtitle and right-side slot. */
export function FormCard({ icon, tone = "indigo", title, subtitle, aside, children, className, id }: { icon?: string; tone?: Tone; title: ReactNode; subtitle?: ReactNode; aside?: ReactNode; children?: ReactNode; className?: string; id?: string }) {
  return <section id={id} className={`ka-card ka-fcard${className ? " " + className : ""}`}>
    <div className="ka-fcard-head">{icon && <Chip icon={icon} tone={tone} />}<div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{aside && <div className="ka-fcard-aside">{aside}</div>}</div>
    {children}
  </section>;
}

/** Label above the control, optional hint below. */
export function Field({ label, hint, children, counter, group }: { label: ReactNode; hint?: ReactNode; children: ReactNode; counter?: ReactNode; group?: boolean }) {
  const inner = <><span className="ka-field-label">{label}{counter != null && <em className="ka-counter">{counter}</em>}</span>{children}{hint && <small>{hint}</small>}</>;
  return group ? <div className="ka-field" role="group">{inner}</div> : <label className="ka-field">{inner}</label>;
}

/** Password/secret input with a show/hide toggle. */
export function SecretInput({ value, onChange, placeholder, disabled, label, autoComplete = "off" }: { value: string; onChange: (v: string) => void; placeholder?: string; disabled?: boolean; label: string; autoComplete?: string }) {
  const [show, setShow] = useState(false);
  return <div className="ka-secret"><input className="ka-input" type={show ? "text" : "password"} aria-label={label} value={value} placeholder={placeholder} disabled={disabled} autoComplete={autoComplete} spellCheck={false} onChange={(e) => onChange(e.target.value)} />
    <button type="button" className="ka-secret-eye" aria-label={show ? `Hide ${label}` : `Show ${label}`} onClick={() => setShow((v) => !v)}><Icon name={show ? "eyeOff" : "eye"} /></button></div>;
}

/** Sticky bottom action bar for long forms (primary action on the right). */
export function SaveBar({ children, note }: { children: ReactNode; note?: ReactNode }) {
  return <div className="ka-savebar">{note && <span className="ka-savebar-note">{note}</span>}<div className="ka-savebar-actions">{children}</div></div>;
}

/** Overflow menu for secondary row actions. */
export function MoreMenu({ label, items }: { label: string; items: { text: string; icon?: string; danger?: boolean; disabled?: boolean; onClick: () => void }[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);
  return <div className="ka-more" ref={ref}>
    <button type="button" className="ka-icon-btn" aria-label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}><Icon name="more" /></button>
    {open && <div className="ka-more-list" role="menu">{items.map((it) => <button key={it.text} type="button" role="menuitem" disabled={it.disabled} className={it.danger ? "is-danger" : ""} onClick={() => { setOpen(false); it.onClick(); }}>{it.icon && <Icon name={it.icon} />}{it.text}</button>)}</div>}
  </div>;
}

/** Inline success / error banners. */
export function Alerts({ error, message }: { error?: string; message?: string }) {
  return <>{error && <div className="ka-note n-red" role="alert"><Icon name="alert" /><div>{error}</div></div>}{message && <div className="ka-note n-green" role="status"><Icon name="check" /><div>{message}</div></div>}</>;
}

/** Big selectable option card (audience, provider, outcome). */
export function OptionCards<T extends string>({ value, options, onChange, disabled, label }: { value: T; options: readonly { id: T; title: string; text?: string; icon?: string; disabled?: boolean }[]; onChange: (v: T) => void; disabled?: boolean; label: string }) {
  return <div className="ka-opts" role="radiogroup" aria-label={label}>{options.map((o) => <button key={o.id} type="button" role="radio" aria-checked={value === o.id} disabled={disabled || o.disabled} className={value === o.id ? "is-on" : ""} onClick={() => onChange(o.id)}>
    {o.icon && <Chip icon={o.icon} tone={value === o.id ? "indigo" : "slate"} />}<div><strong>{o.title}</strong>{o.text && <small>{o.text}</small>}</div><span className="ka-radio" aria-hidden="true" />
  </button>)}</div>;
}
