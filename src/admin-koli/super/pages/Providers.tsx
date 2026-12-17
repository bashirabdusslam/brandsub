import { useEffect, useState } from "react";
import { Icon } from "../../icons";
import { Card, Empty, PageHeader, RefreshButton, Tabs, initials } from "../../ui";
import { fmtDate, useRpc } from "../../data";
import { plainStatus, provArgs } from "../data";
import type { Provider } from "../data";
import { Pager, PlainPill } from "../parts";
import type { SuperCtx } from "../parts";

const filters = [["", "All"], ["pending_review", "Pending review"], ["approved", "Approved"], ["suspended", "Suspended"], ["blocked", "Blocked"], ["rejected", "Rejected"]] as const;
type F = typeof filters[number][0];

export default function Providers({ ctx }: { ctx: SuperCtx }) {
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<F>("");
  const [offset, setOffset] = useState(0);
  useEffect(() => { const t = window.setTimeout(() => { setQ(text.trim().slice(0, 100)); setOffset(0); }, 250); return () => window.clearTimeout(t); }, [text]);
  const list = useRpc<Provider[]>("brandsub_admin_providers", provArgs(q, filter, offset));
  const rows = list.data ?? [];
  const s = ctx.snapshot;
  return <>
    <PageHeader title="Providers" subtitle={s ? `${s.businesses} businesses · ${s.pending_review} awaiting review` : "Every business on BrandSub"} actions={<RefreshButton busy={list.loading} onClick={() => { list.reload(); ctx.reloadSnapshot(); }} />} />
    <Tabs variant="pill" value={filter} onChange={(f) => { setFilter(f); setOffset(0); }} options={filters} />
    <div className="ka-toolbar"><label className="ka-search"><Icon name="search" /><input className="ka-input" aria-label="Search providers" maxLength={100} placeholder="Search business name, code or owner email…" value={text} onChange={(e) => setText(e.target.value)} /></label></div>
    <Card>
      {list.error && <p className="ka-error" role="alert">{list.error}</p>}
      {list.loading && <p className="ka-loading">Loading providers…</p>}
      {!list.loading && rows.length === 0 && <Empty icon="store" title="No providers found" text={q || filter ? "Try another search or filter." : "New businesses appear here when they sign up."} />}
      {!list.loading && rows.length > 0 && <>
        <div className="ka-table-wrap ka-hide-m"><table className="ka-table"><thead><tr><th>Business</th><th>Owner</th><th>Status</th><th>Subscription</th><th>Joined</th><th></th></tr></thead><tbody>
          {rows.map((p) => <tr key={p.id} className="sa-click" onClick={() => ctx.openProvider(p)}>
            <td><div className="ka-user"><span className="ka-avatar">{initials(p.business_name)}</span><div><strong>{p.business_name}</strong><small className="ka-mono">{p.business_slug.toUpperCase()}</small></div></div></td>
            <td>{p.owner_email}</td>
            <td><PlainPill p={p} /></td>
            <td>{p.expires_at ? `Until ${fmtDate(p.expires_at)}` : <span className="ka-sub">None</span>}</td>
            <td>{fmtDate(p.created_at)}</td>
            <td><button type="button" className="ka-icon-btn" aria-label={`Open ${p.business_name}`} onClick={(e) => { e.stopPropagation(); ctx.openProvider(p); }}><Icon name="chevR" /></button></td>
          </tr>)}
        </tbody></table></div>
        <div className="ka-mcards">{rows.map((p) => <button type="button" className="ka-listrow sa-rowbtn" key={p.id} onClick={() => ctx.openProvider(p)}>
          <span className="ka-avatar" style={{ width: 40, height: 40, fontSize: 15, cursor: "inherit" }}>{initials(p.business_name)}</span>
          <div><strong>{p.business_name}</strong><small>{p.owner_email}</small><small>{plainStatus(p).explain}</small></div>
          <PlainPill p={p} />
        </button>)}</div>
      </>}
    </Card>
    <Pager offset={offset} count={rows.length} busy={list.loading} onChange={setOffset} />
  </>;
}
