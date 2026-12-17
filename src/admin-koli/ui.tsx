import { useEffect, useRef } from "react";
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

export function Pill({ tone = "slate", children }: { tone?: "green" | "red" | "amber" | "indigo" | "slate"; children: ReactNode }) {
  return <span className={`ka-pill p-${tone}`}>{children}</span>;
}

export function statusTone(status: string): "green" | "red" | "amber" | "indigo" | "slate" {
  const s = status.toLowerCase();
  if (["active", "successful", "success", "connected", "verified", "live", "enabled", "approved"].includes(s)) return "green";
  if (["blocked", "failed", "disabled", "rejected", "suspended", "expired", "inactive"].includes(s)) return "red";
  if (["pending", "processing", "queued", "review", "created", "not tested", "expiring"].includes(s)) return "amber";
  if (["refunded"].includes(s)) return "indigo";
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
  return <button type="button" className="ka-btn" disabled={busy} onClick={onClick}><Icon name="refresh" />{busy ? "Refreshing…" : "Refresh"}</button>;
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
