import { platformMoney as money } from "./platformMoney";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { supabase } from "./lib/supabase";
import "./SuperAdminDashboard.css";
type Page = "overview" | "providers" | "plans" | "transactions" | "audit";
type Plan = {
  id: string;
  name: string;
  code: string;
  registration_price_kobo: number;
  renewal_price_kobo: number;
  duration_months: number;
  is_active: boolean;
};
type Application = {
  review_status: string;
  moderation_status: string;
  completed_at: string | null;
  legacy_approved: boolean;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  business_address: string | null;
  description: string | null;
  review_reason: string | null;
  moderation_reason: string | null;
};
type Provider = {
  id: string;
  business_name: string;
  business_slug: string;
  owner_email: string;
  status: string;
  expires_at: string | null;
  application: Application;
};
type Snapshot = {
  businesses: number;
  pending_review: number;
  suspended: number;
  blocked: number;
  live_revenue_kobo: string;
  plans: Plan[];
};
type Row = Record<string, unknown>;
type Intent = {
  id: string;
  action: string;
  businessId: string | null;
  payload: Row;
  reason: string;
};
type Dialog = { action: string; provider?: Provider; plan?: Plan };

const date = (value: unknown) =>
  typeof value === "string"
    ? new Date(value).toLocaleString("en-NG", { timeZone: "Africa/Lagos" })
    : "—";
const message = (error: unknown) =>
  error instanceof Error
    ? error.message
    : typeof (error as { message?: unknown })?.message === "string"
      ? String((error as { message: string }).message)
      : "Unable to complete this request.";
function kobo(value: string) {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!m) return null;
  const n = Number(m[1]) * 100 + Number((m[2] || "").padEnd(2, "0"));
  return Number.isSafeInteger(n) && n > 0 && n <= 999999999999 ? n : null;
}
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export default function AdminDashboard({
  email,
  onLogout,
}: {
  email: string;
  onLogout: () => void | Promise<void>;
}) {
  const key = `brandsub-admin-action:${email}`;
  const [page, setPage] = useState<Page>("overview"),
    [snapshot, setSnapshot] = useState<Snapshot | null>(null),
    [providers, setProviders] = useState<Provider[]>([]),
    [rows, setRows] = useState<Row[]>([]);
  const [search, setSearch] = useState(""),
    [filter, setFilter] = useState(""),
    [offset, setOffset] = useState(0),
    [kind, setKind] = useState("billing"),
    [businessId, setBusinessId] = useState(""),
    [status, setStatus] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const [loading, setLoading] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [dialog, setDialog] = useState<Dialog | null>(null),
    [reason, setReason] = useState("");
  const [registration, setRegistration] = useState(""),
    [renewal, setRenewal] = useState(""),
    [months, setMonths] = useState("12"),
    [enabled, setEnabled] = useState(true);
  const [pending, setPending] = useState<Intent | null>(() => {
    try {
      const v = JSON.parse(sessionStorage.getItem(key) || "null");
      return v &&
        uuid.test(v.id) &&
        typeof v.action === "string" &&
        typeof v.reason === "string" &&
        v.payload &&
        typeof v.payload === "object"
        ? v
        : null;
    } catch {
      return null;
    }
  });
  const lock = useRef(false),
    generation = useRef(0);
  const load = useCallback(async () => {
    const ticket = ++generation.current;
    setLoading(true);
    setError("");
    try {
      if (page === "overview" || page === "plans") {
        const { data, error: e } = await supabase.rpc(
          "brandsub_admin_snapshot",
        );
        if (e) throw e;
        if (!data || !Array.isArray(data.plans))
          throw new Error("Invalid admin response.");
        if (ticket === generation.current) setSnapshot(data as Snapshot);
      } else if (page === "providers") {
        const { data, error: e } = await supabase.rpc(
          "brandsub_admin_providers",
          { p_search: search, p_filter: filter, p_offset: offset },
        );
        if (e) throw e;
        if (!Array.isArray(data)) throw new Error("Invalid provider list.");
        if (ticket === generation.current) setProviders(data as Provider[]);
      } else {
        if (businessId && !uuid.test(businessId))
          throw new Error(
            "Enter a valid business ID, or leave it empty for all providers.",
          );
        const { data, error: e } = await supabase.rpc(
          "brandsub_admin_transactions",
          {
            p_kind: page === "audit" ? "audit" : kind,
            p_business_id: businessId || null,
            p_status: status,
            p_offset: offset,
            p_from: from ? new Date(from).toISOString() : null,
            p_to: to ? new Date(to).toISOString() : null,
          },
        );
        if (e) throw e;
        if (!Array.isArray(data)) throw new Error("Invalid transaction list.");
        if (ticket === generation.current) setRows(data as Row[]);
      }
    } catch (e) {
      if (ticket === generation.current) setError(message(e));
    } finally {
      if (ticket === generation.current) setLoading(false);
    }
  }, [page, search, filter, offset, kind, businessId, status, from, to]);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), search ? 250 : 0);
    return () => {
      window.clearTimeout(timer);
      generation.current++;
    };
  }, [load]);
  function select(next: Page) {
    if (lock.current) return;
    setPage(next);
    setOffset(0);
    setError("");
    setRows([]);
    setProviders([]);
  }
  function open(next: Dialog) {
    if (lock.current || pending) return;
    setDialog(next);
    setReason("");
    if (next.plan) {
      setRegistration((next.plan.registration_price_kobo / 100).toFixed(2));
      setRenewal((next.plan.renewal_price_kobo / 100).toFixed(2));
      setMonths(String(next.plan.duration_months));
      setEnabled(next.plan.is_active);
    }
  }
  async function perform(intent: Intent) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    let rejected = false;
    try {
      try {
        sessionStorage.setItem(key, JSON.stringify(intent));
        setPending(intent);
      } catch {
        throw new Error(
          "Session storage is unavailable. No admin change was sent.",
        );
      }
      const { data, error: e } = await supabase.rpc("brandsub_admin_action", {
        p_request_id: intent.id,
        p_action: intent.action,
        p_business_id: intent.businessId,
        p_payload: intent.payload,
        p_reason: intent.reason,
      });
      if (e) {
        // A PostgreSQL rejection rolls back the entire action. Keep the durable
        // request only when the outcome is uncertain (for example a lost response).
        if (["22023", "42501", "23505"].includes(e.code)) {
          rejected = true;
          sessionStorage.removeItem(key);
          setPending(null);
        }
        throw e;
      }
      if (data?.success !== true)
        throw new Error("The server did not confirm this change.");
      sessionStorage.removeItem(key);
      setPending(null);
      setDialog(null);
      setNotice("Change saved and recorded in the audit log.");
      await load();
    } catch (e) {
      setDialog(null);
      setError(
        message(e) +
          (rejected
            ? " No change was applied. Refresh the data before trying again."
            : " Check the audit log before retrying an unconfirmed action."),
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!dialog || busy) return;
    if (reason.trim().length < 5) {
      setError("Enter a reason of at least five characters.");
      return;
    }
    let payload: Row = {};
    if (dialog.plan) {
      const r = kobo(registration),
        n = kobo(renewal);
      if (
        r === null ||
        n === null ||
        !/^\d+$/.test(months) ||
        Number(months) < 1 ||
        Number(months) > 120
      ) {
        setError("Enter valid prices and a duration from 1 to 120 months.");
        return;
      }
      payload = {
        plan_id: dialog.plan.id,
        registration_price_kobo: r,
        renewal_price_kobo: n,
        duration_months: Number(months),
        is_active: enabled,
      };
    }
    void perform({
      id: crypto.randomUUID(),
      action: dialog.action,
      businessId: dialog.provider?.id ?? null,
      payload,
      reason: reason.trim(),
    });
  }
  const items: Page[] = [
    "overview",
    "providers",
    "plans",
    "transactions",
    "audit",
  ];
  const title: Record<Page, string> = {
    overview: "Super Admin Dashboard",
    providers: "Providers & Applications",
    plans: "Subscription Pricing",
    transactions: "All Provider Transactions",
    audit: "Audit Log",
  };
  return (
    <div className="sa-layout">
      <aside className="sa-sidebar">
        <h2>BrandSub</h2>
        <p>Platform management</p>
        <nav>
          {items.map((item) => (
            <button
              type="button"
              key={item}
              className={page === item ? "sa-selected" : ""}
              onClick={() => select(item)}
              disabled={busy}
            >
              {title[item]}
            </button>
          ))}
        </nav>
        <small>{email}</small>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            void Promise.resolve()
              .then(onLogout)
              .catch((e) => setError(message(e)));
          }}
        >
          Log Out
        </button>
      </aside>
      <main className="sa-main">
        <header className="sa-heading">
          <div>
            <small>BRANDSUB PLATFORM</small>
            <h1>{title[page]}</h1>
          </div>
          <button
            type="button"
            disabled={loading || busy}
            onClick={() => void load()}
          >
            {loading ? "Loading…" : "Refresh"}
          </button>
        </header>
        {error && (
          <p className="sa-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="sa-success" role="status">
            {notice}
          </p>
        )}
        {pending && (
          <section className="sa-warning">
            <strong>Unconfirmed admin action: {pending.action}</strong>
            <p>
              Review Audit Log, then retry the same request if needed. The
              request reference prevents duplicate processing.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => void perform(pending)}
            >
              Retry Same Request
            </button>
          </section>
        )}
        {page === "overview" && snapshot && (
          <>
            <section className="sa-cards">
              {[
                ["Providers", snapshot.businesses],
                ["Awaiting Review", snapshot.pending_review],
                ["Suspended", snapshot.suspended],
                ["Blocked", snapshot.blocked],
                ["Verified Live Revenue", money(snapshot.live_revenue_kobo)],
              ].map(([label, value]) => (
                <article key={label}>
                  <small>{label}</small>
                  <strong>{value}</strong>
                </article>
              ))}
            </section>
            <section className="sa-panel">
              <h2>Provider onboarding</h2>
              <p>
                Complete application → Admin approval → Verified live payment →
                Active business.
              </p>
              <p>
                Suspension and blocking prevent new activity. A payment received
                during suspension is held until access is restored.
              </p>
            </section>
          </>
        )}
        {page === "providers" && (
          <>
            <div className="sa-filters">
              <input
                aria-label="Search providers"
                placeholder="Business, slug or owner email"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setOffset(0);
                }}
              />
              <select
                aria-label="Application status"
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setOffset(0);
                }}
              >
                {[
                  "",
                  "pending_review",
                  "approved",
                  "rejected",
                  "suspended",
                  "blocked",
                ].map((x) => (
                  <option key={x} value={x}>
                    {x || "All providers"}
                  </option>
                ))}
              </select>
            </div>
            <div className="sa-providers">
              {providers.map((p) => (
                <article className="sa-panel" key={p.id}>
                  <h2>{p.business_name}</h2>
                  <p>
                    {p.business_slug} · {p.owner_email}
                  </p>
                  <p>
                    <span className="sa-badge">{p.status}</span>{" "}
                    <span className="sa-badge">
                      {p.application.review_status}
                    </span>{" "}
                    <span className="sa-badge">
                      {p.application.moderation_status}
                    </span>
                  </p>
                  <small>Business ID: {p.id}</small>
                  <p>Subscription expires: {date(p.expires_at)}</p>
                  <details>
                    <summary>Application details</summary>
                    <dl>
                      {Object.entries({
                        Contact: p.application.contact_name,
                        Email: p.application.contact_email,
                        Phone: p.application.contact_phone,
                        Address: p.application.business_address,
                        Description: p.application.description,
                        "Review reason": p.application.review_reason,
                        "Moderation reason": p.application.moderation_reason,
                      }).map(([label, value]) => (
                        <div key={label}>
                          <dt>{label}</dt>
                          <dd>{value || "Not provided"}</dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                  <div className="sa-actions">
                    {p.application.review_status === "pending_review" && (
                      <>
                        <button
                          type="button"
                          disabled={
                            busy ||
                            !!pending ||
                            (!p.application.completed_at &&
                              !p.application.legacy_approved)
                          }
                          onClick={() =>
                            open({ action: "approve", provider: p })
                          }
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={busy || !!pending}
                          onClick={() =>
                            open({ action: "reject", provider: p })
                          }
                        >
                          Reject
                        </button>
                      </>
                    )}
                    {p.application.moderation_status === "normal" ? (
                      <>
                        <button
                          type="button"
                          disabled={busy || !!pending}
                          onClick={() =>
                            open({ action: "suspend", provider: p })
                          }
                        >
                          Suspend
                        </button>
                        <button
                          type="button"
                          className="sa-danger"
                          disabled={busy || !!pending}
                          onClick={() => open({ action: "block", provider: p })}
                        >
                          Block
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={busy || !!pending}
                        onClick={() => open({ action: "unblock", provider: p })}
                      >
                        Restore / Unblock
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
        {page === "plans" && snapshot && (
          <div className="sa-providers">
            {snapshot.plans.map((plan) => (
              <section className="sa-panel" key={plan.id}>
                <h2>{plan.name}</h2>
                <p>Registration: {money(plan.registration_price_kobo)}</p>
                <p>Renewal: {money(plan.renewal_price_kobo)}</p>
                <p>
                  {plan.duration_months} months ·{" "}
                  {plan.is_active ? "Active" : "Inactive"}
                </p>
                <button
                  type="button"
                  disabled={busy || !!pending}
                  onClick={() => open({ action: "plan_save", plan })}
                >
                  Edit Prices
                </button>
                <p>
                  <small>
                    Changes apply to new checkout records. Existing checkout
                    amounts remain unchanged.
                  </small>
                </p>
              </section>
            ))}
          </div>
        )}
        {(page === "transactions" || page === "audit") && (
          <>
            <div className="sa-filters">
              {page === "transactions" && (
                <select
                  aria-label="Transaction category"
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value);
                    setOffset(0);
                    setStatus("");
                  }}
                >
                  <option value="billing">
                    Provider subscription payments
                  </option>
                  <option value="orders">Customer purchases</option>
                  <option value="ledger">Wallet ledger</option>
                </select>
              )}
              <input
                aria-label="Business ID"
                placeholder="Business ID (empty = all)"
                value={businessId}
                onChange={(e) => {
                  setBusinessId(e.target.value);
                  setOffset(0);
                }}
              />
              {page === "transactions" && kind !== "ledger" && (
                <select
                  aria-label="Transaction status"
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value);
                    setOffset(0);
                  }}
                >
                  {(kind === "billing"
                    ? ["", "pending", "verified", "failed"]
                    : [
                        "",
                        "pending",
                        "successful",
                        "refunded",
                        "failed",
                        "review",
                      ]
                  ).map((s) => (
                    <option key={s} value={s}>
                      {s || "All statuses"}
                    </option>
                  ))}
                </select>
              )}
              <label>
                From
                <input
                  type="datetime-local"
                  value={from}
                  onChange={(e) => {
                    setFrom(e.target.value);
                    setOffset(0);
                  }}
                />
              </label>
              <label>
                Before
                <input
                  type="datetime-local"
                  value={to}
                  onChange={(e) => {
                    setTo(e.target.value);
                    setOffset(0);
                  }}
                />
              </label>
            </div>
            <div className="sa-table-wrap">
              <table>
                <thead>
                  <tr>
                    {(page === "audit"
                      ? ["Time", "Business", "Action", "Reason", "Details"]
                      : [
                          "Time",
                          "Business / Customer",
                          "Service",
                          "Amount",
                          "Status",
                          "Reference",
                        ]
                    ).map((x) => (
                      <th key={x}>{x}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={String(r.id ?? i)}>
                      <td>{date(r.created_at)}</td>
                      <td>
                        {String(r.business_name || "Platform")}
                        <small>
                          {String(r.username || r.display_name || "")}
                        </small>
                      </td>
                      {page === "audit" ? (
                        <>
                          <td>{String(r.action || "")}</td>
                          <td>{String(r.reason || "")}</td>
                          <td>
                            <details>
                              <summary>View Details</summary>
                              <pre>{JSON.stringify(r.details, null, 2)}</pre>
                            </details>
                          </td>
                        </>
                      ) : (
                        <>
                          <td>{String(r.service || "")}</td>
                          <td>{money(r.amount_kobo)}</td>
                          <td>
                            {String(r.status || "")}
                            <small>
                              {String(r.mode || r.init_state || "")}
                            </small>
                            {r.review_reason ? (
                              <small>{String(r.review_reason)}</small>
                            ) : null}
                          </td>
                          <td>{String(r.reference || "")}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {loading && <p role="status">Loading…</p>}
        {!loading && page !== "overview" && page !== "plans" && (
          <div className="sa-pagination">
            <button
              type="button"
              disabled={offset === 0 || busy}
              onClick={() => setOffset(Math.max(0, offset - 50))}
            >
              Previous 50
            </button>
            <span>Page {Math.floor(offset / 50) + 1}</span>
            <button
              type="button"
              disabled={
                busy ||
                (page === "providers" ? providers.length : rows.length) < 50
              }
              onClick={() => setOffset(offset + 50)}
            >
              Next 50
            </button>
          </div>
        )}
        {dialog && (
          <div
            className="sa-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Confirm admin change"
          >
            <form className="sa-panel" onSubmit={submit}>
              <h2>
                {dialog.action === "plan_save"
                  ? "Edit Subscription Prices"
                  : `${dialog.action.toUpperCase()} ${dialog.provider?.business_name}`}
              </h2>
              {dialog.plan && (
                <>
                  <label>
                    Registration price (NGN)
                    <input
                      value={registration}
                      inputMode="decimal"
                      onChange={(e) => setRegistration(e.target.value)}
                      required
                    />
                  </label>
                  <label>
                    Renewal price (NGN)
                    <input
                      value={renewal}
                      inputMode="decimal"
                      onChange={(e) => setRenewal(e.target.value)}
                      required
                    />
                  </label>
                  <label>
                    Duration (months)
                    <input
                      type="number"
                      min="1"
                      max="120"
                      value={months}
                      onChange={(e) => setMonths(e.target.value)}
                      required
                    />
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(e) => setEnabled(e.target.checked)}
                    />{" "}
                    Plan active
                  </label>
                </>
              )}
              <label>
                Reason
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  minLength={5}
                  maxLength={500}
                  required
                />
              </label>
              <div className="sa-actions">
                <button type="submit" disabled={busy || !!pending}>
                  {busy ? "Saving…" : "Confirm Change"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setDialog(null)}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
