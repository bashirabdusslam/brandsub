import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Icon } from "../icons";
import { Note, Pill, Sheet } from "../ui";
import { useRpc } from "../data";
import { actionText, plainStatus, provArgs } from "./data";
import type { Intent, Provider, Snapshot, useAdminAction } from "./data";

export type SuperPage = "home" | "providers" | "provider" | "transactions" | "customers" | "wallet" | "plans" | "suppliers" | "gateways" | "errors" | "broadcast" | "audit" | "settings";
export type SuperCtx = {
  email: string;
  snapshot: Snapshot | null;
  reloadSnapshot: () => void;
  navigate: (page: SuperPage, provider?: Provider) => void;
  openProvider: (p: Provider) => void;
  admin: ReturnType<typeof useAdminAction>;
  attention: number;
  setAttention: (n: number) => void;
};

export function PlainPill({ p }: { p: Provider }) { const s = plainStatus(p); return <Pill tone={s.tone}>{s.label}</Pill>; }

/** FR-SA3: pick a provider by name or slug; the UUID stays internal. */
export function ProviderPicker({ value, onChange }: { value: Provider | null; onChange: (p: Provider | null) => void }) {
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  useEffect(() => { const t = window.setTimeout(() => setQ(text.trim()), 250); return () => window.clearTimeout(t); }, [text]);
  const list = useRpc<Provider[]>("brandsub_admin_providers", open ? provArgs(q.slice(0, 100)) : null);
  if (value) return <div className="ka-input sa-picked"><Icon name="store" /><span>{value.business_name}</span><button type="button" className="ka-link" aria-label="Clear provider" onClick={() => onChange(null)}><Icon name="close" /></button></div>;
  return <div className="sa-picker">
    <label className="ka-search"><Icon name="search" /><input className="ka-input" aria-label="Filter by provider" placeholder="All providers — type a name…" value={text} onFocus={() => setOpen(true)} onBlur={() => window.setTimeout(() => setOpen(false), 180)} onChange={(e) => { setText(e.target.value); setOpen(true); }} /></label>
    {open && <div className="sa-picker-list" role="listbox">
      {list.loading && <div className="sa-picker-empty">Searching…</div>}
      {!list.loading && (list.data ?? []).length === 0 && <div className="sa-picker-empty">No provider found</div>}
      {(list.data ?? []).slice(0, 8).map((p) => <button key={p.id} type="button" role="option" aria-selected={false} onMouseDown={(e) => e.preventDefault()} onClick={() => { onChange(p); setText(""); setOpen(false); }}>
        <strong>{p.business_name}</strong><small>{p.business_slug}</small>
      </button>)}
    </div>}
  </div>;
}

export function Pager({ offset, count, onChange, busy }: { offset: number; count: number; onChange: (o: number) => void; busy?: boolean }) {
  if (offset === 0 && count < 50) return null;
  return <div className="sa-pager">
    <button type="button" className="ka-btn is-sm" disabled={busy || offset === 0} onClick={() => onChange(Math.max(0, offset - 50))}><Icon name="chevL" />Previous</button>
    <span>Page {Math.floor(offset / 50) + 1}</span>
    <button type="button" className="ka-btn is-sm" disabled={busy || count < 50} onClick={() => onChange(offset + 50)}>Next<Icon name="chevR" /></button>
  </div>;
}

/** FR-3: plain-English confirmation with a 5–500 character reason. */
export function ConfirmAction({ open, action, name, onClose, onConfirm, busy, error, children }: { open: boolean; action: string; name: string; onClose: () => void; onConfirm: (reason: string) => void; busy: boolean; error?: string; children?: ReactNode }) {
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => { if (open) { setReason(""); setErr(""); } }, [open]);
  const t = actionText[action] ?? { title: action, verb: "Confirm", explain: () => "" };
  return <Sheet open={open} onClose={() => { if (!busy) onClose(); }}>
    <h2>{t.title}</h2>
    <p className="ka-sub" style={{ marginBottom: 14 }}>{t.explain(name)}</p>
    {children}
    <label className="ka-field"><span>Reason (recorded in the audit log)</span><textarea className="ka-input" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="At least 5 characters" /></label>
    {(err || error) && <p className="ka-error" role="alert">{err || error}</p>}
    <div className="ka-sheet-actions">
      <button type="button" className="ka-btn" disabled={busy} onClick={onClose}>Cancel</button>
      <button type="button" className={`ka-btn ${t.danger ? "is-danger" : "is-primary"}`} disabled={busy} onClick={() => { if (reason.trim().length < 5) { setErr("Enter a reason of at least 5 characters."); return; } onConfirm(reason); }}>{busy ? "Saving…" : t.verb}</button>
    </div>
  </Sheet>;
}

export function PendingIntent({ intent, busy, onRetry, onAudit }: { intent: Intent | null; busy: boolean; onRetry: () => void; onAudit: () => void }) {
  if (!intent) return null;
  return <Note tone="amber" icon="alert"><strong>Unconfirmed admin action: {actionText[intent.action]?.verb ?? intent.action}</strong><br />
    The result was not confirmed. Check the audit log, then retry the same request. Its reference prevents a duplicate change.
    <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}><button type="button" className="ka-btn is-sm is-primary" disabled={busy} onClick={onRetry}>Retry same request</button><button type="button" className="ka-btn is-sm" onClick={onAudit}>Open audit log</button></div>
  </Note>;
}

export function SoonCard({ icon, title, text, needs }: { icon: string; title: string; text: string; needs: string }) {
  return <section className="ka-card ka-dashed sa-soon">
    <div className="ka-listrow" style={{ border: 0, padding: 0, alignItems: "flex-start" }}>
      <span className="ka-chip c-slate"><Icon name={icon} /></span>
      <div><strong style={{ whiteSpace: "normal" }}>{title} <span className="ka-soon">Coming soon</span></strong><small style={{ whiteSpace: "normal" }}>{text}</small><small style={{ whiteSpace: "normal", marginTop: 4 }}><b>Needs:</b> {needs}</small></div>
    </div>
  </section>;
}
