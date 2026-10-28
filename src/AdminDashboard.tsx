
import { useCallback, useEffect, useState } from "react";
import { supabase } from "./lib/supabase";
import "./AdminDashboard.css";

type Plan = {
  id: string;
  name: string;
  code: string;
  registration_price_kobo: number;
  renewal_price_kobo: number;
  duration_months: number;
  is_active: boolean;
};

type Overview = {
  total_businesses: number;
  pending_businesses: number;
  active_businesses: number;
  active_subscriptions: number;
  verified_payments: number;
  registration_revenue_kobo: number;
  subscription_plans: Plan[];
};

type Business = {
  id: string;
  business_name: string;
  business_slug: string;
  status: string;
  owner_id: string;
  created_at: string;
  subscription_expires_at: string | null;
};

type Props = {
  email: string;
  onLogout: () => void | Promise<void>;
};

type Page = "overview" | "businesses";

const money = (kobo: number) =>
  new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(Number(kobo || 0) / 100);

function dateLabel(date: string | null | undefined) {
  if (!date) return "Not available";

  const value = new Date(date);

  if (Number.isNaN(value.getTime())) {
    return "Invalid date";
  }

  return value.toLocaleDateString("en-NG", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function AdminDashboard({
  email,
  onLogout,
}: Props) {
  const [page, setPage] = useState<Page>("overview");

  const [overview, setOverview] = useState<Overview | null>(
    null
  );

  const [businesses, setBusinesses] = useState<Business[]>([]);

  const [overviewLoading, setOverviewLoading] = useState(false);
  const [businessLoading, setBusinessLoading] = useState(false);

  const [overviewError, setOverviewError] = useState("");
  const [businessError, setBusinessError] = useState("");

  const [businessLoaded, setBusinessLoaded] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  const loadOverview = useCallback(async () => {
    setOverviewLoading(true);
    setOverviewError("");

    try {
      const { data, error } = await supabase.rpc(
        "get_brandsub_admin_overview"
      );

      if (error) throw error;

      if (!data || typeof data !== "object") {
        throw new Error("Invalid overview response");
      }

      setOverview(data as Overview);
    } catch (err) {
      setOverviewError(
        err instanceof Error
          ? err.message
          : "Unable to load dashboard"
      );
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  const loadBusinesses = useCallback(async () => {
    setBusinessLoading(true);
    setBusinessError("");

    try {
      const { data, error } = await supabase.rpc(
        "get_brandsub_admin_businesses"
      );

      if (error) throw error;

      if (!Array.isArray(data)) {
        throw new Error("Invalid business list response");
      }

      setBusinesses(data as Business[]);
      setBusinessLoaded(true);
    } catch (err) {
      setBusinessError(
        err instanceof Error
          ? err.message
          : "Unable to load businesses"
      );
    } finally {
      setBusinessLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (page === "businesses" && !businessLoaded) {
      void loadBusinesses();
    }
  }, [page, businessLoaded, loadBusinesses]);

  function refresh() {
    if (page === "overview") {
      void loadOverview();
    } else {
      void loadBusinesses();
    }
  }

  const filteredBusinesses = businesses.filter((business) => {
    const q = search.trim().toLowerCase();

    const matchesSearch =
      !q ||
      business.business_name.toLowerCase().includes(q) ||
      business.business_slug.toLowerCase().includes(q);

    const matchesStatus =
      statusFilter === "all" ||
      business.status === statusFilter;

    return matchesSearch && matchesStatus;
  });

  const cards = overview
    ? [
        ["Total Businesses", overview.total_businesses],
        ["Pending Registrations", overview.pending_businesses],
        ["Active Businesses", overview.active_businesses],
        ["Active Subscriptions", overview.active_subscriptions],
        ["Verified Payments", overview.verified_payments],
      ]
    : [];

  return (
    <div className="bs-layout">
      <aside className="bs-sidebar">
        <div className="bs-brand">
          <div className="bs-brand-icon">B</div>

          <div>
            <strong>BrandSub</strong>
            <small>Platform Management</small>
          </div>
        </div>

        <div className="bs-nav-heading">MAIN MENU</div>

        <button
          className={`bs-nav-button ${
            page === "overview" ? "bs-nav-active" : ""
          }`}
          onClick={() => setPage("overview")}
        >
          ▦ Overview
        </button>

        <button
          className={`bs-nav-button ${
            page === "businesses" ? "bs-nav-active" : ""
          }`}
          onClick={() => setPage("businesses")}
        >
          ▤ Businesses
        </button>

        <div className="bs-nav-heading">COMING NEXT</div>

        <div className="bs-nav-placeholder">Subscriptions</div>
        <div className="bs-nav-placeholder">Payments</div>
        <div className="bs-nav-placeholder">Platform Fees</div>
        <div className="bs-nav-placeholder">Provider Settings</div>
        <div className="bs-nav-placeholder">Audit Logs</div>

        <div className="bs-sidebar-bottom">
          <div className="bs-admin-email">{email}</div>

          <button
            className="bs-logout"
            onClick={() => void onLogout()}
          >
            Log Out
          </button>
        </div>
      </aside>

      <main className="bs-main">
        <header className="bs-topbar">
          <div>
            <span className="bs-eyebrow">
              BRANDSUB PLATFORM
            </span>

            <h1>
              {page === "overview"
                ? "Super Admin Dashboard"
                : "Business Management"}
            </h1>

            <p>
              {page === "overview"
                ? "Manage and monitor your BrandSub platform."
                : "View registered businesses and subscription status."}
            </p>
          </div>

          <button
            className="bs-refresh"
            onClick={refresh}
            disabled={
              page === "overview"
                ? overviewLoading
                : businessLoading
            }
          >
            {(
              page === "overview"
                ? overviewLoading
                : businessLoading
            )
              ? "Loading..."
              : "Refresh"}
          </button>
        </header>

        {page === "overview" && (
          <>
            {overviewError && (
              <div className="bs-error" role="alert">
                {overviewError}
              </div>
            )}

            {overviewLoading && !overview && (
              <div className="bs-panel">
                Loading dashboard...
              </div>
            )}

            {overview && (
              <>
                <section className="bs-cards">
                  {cards.map(([label, value]) => (
                    <article
                      className="bs-stat-card"
                      key={String(label)}
                    >
                      <div className="bs-stat-label">
                        {label}
                      </div>

                      <div className="bs-stat-value">
                        {Number(value).toLocaleString("en-NG")}
                      </div>
                    </article>
                  ))}

                  <article className="bs-stat-card bs-revenue">
                    <div className="bs-stat-label">
                      Total Verified Payment Value
                    </div>

                    <div className="bs-stat-value">
                      {money(
                        overview.registration_revenue_kobo
                      )}
                    </div>

                    <small>
                      All verified payment types currently recorded
                    </small>
                  </article>
                </section>

                <section className="bs-panel">
                  <h2>Subscription Plans</h2>
                  <p>
                    Current pricing and subscription validity
                  </p>

                  <div className="bs-table-wrapper">
                    <table className="bs-table">
                      <thead>
                        <tr>
                          <th>Plan</th>
                          <th>Registration</th>
                          <th>Renewal</th>
                          <th>Validity</th>
                          <th>Status</th>
                        </tr>
                      </thead>

                      <tbody>
                        {(overview.subscription_plans || []).map(
                          (plan) => (
                            <tr key={plan.id}>
                              <td>{plan.name}</td>

                              <td>
                                {money(
                                  plan.registration_price_kobo
                                )}
                              </td>

                              <td>
                                {money(
                                  plan.renewal_price_kobo
                                )}
                              </td>

                              <td>
                                {plan.duration_months} months
                              </td>

                              <td>
                                <span
                                  className={
                                    plan.is_active
                                      ? "bs-status-active"
                                      : "bs-status-inactive"
                                  }
                                >
                                  {plan.is_active
                                    ? "Active"
                                    : "Inactive"}
                                </span>
                              </td>
                            </tr>
                          )
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            )}
          </>
        )}

        {page === "businesses" && (
          <section className="bs-panel">
            <div className="bs-business-heading">
              <div>
                <h2>Registered Businesses</h2>

                <p>
                  Latest 100 businesses from BrandSub database.
                </p>
              </div>

              <span className="bs-count">
                {filteredBusinesses.length} shown
              </span>
            </div>

            <div className="bs-filters">
              <input
                type="search"
                placeholder="Search business name or slug..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Search businesses"
              />

              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value)
                }
                aria-label="Filter business status"
              >
                <option value="all">All statuses</option>
                <option value="pending">Pending</option>
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
                <option value="disabled">Disabled</option>
              </select>
            </div>

            {businessError && (
              <div className="bs-error" role="alert">
                {businessError}
              </div>
            )}

            {businessLoading && (
              <p>Loading businesses...</p>
            )}

            {!businessLoading && !businessError && (
              <div className="bs-table-wrapper">
                <table className="bs-table">
                  <thead>
                    <tr>
                      <th>Business</th>
                      <th>Slug</th>
                      <th>Status</th>
                      <th>Registered</th>
                      <th>Subscription Expiry</th>
                    </tr>
                  </thead>

                  <tbody>
                    {filteredBusinesses.map((business) => (
                      <tr key={business.id}>
                        <td>
                          <strong>
                            {business.business_name}
                          </strong>
                        </td>

                        <td>{business.business_slug}</td>

                        <td>
                          <span
                            className={
                              business.status === "active"
                                ? "bs-status-active"
                                : "bs-status-inactive"
                            }
                          >
                            {business.status}
                          </span>
                        </td>

                        <td>
                          {dateLabel(business.created_at)}
                        </td>

                        <td>
                          {business.subscription_expires_at
                            ? dateLabel(
                                business.subscription_expires_at
                              )
                            : "No active subscription"}
                        </td>
                      </tr>
                    ))}

                    {filteredBusinesses.length === 0 && (
                      <tr>
                        <td
                          colSpan={5}
                          className="bs-empty-cell"
                        >
                          {businesses.length === 0
                            ? "No registered businesses yet."
                            : "No businesses match your search."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}

            <p className="bs-table-note">
              This page is read-only. Business approvals,
              suspensions and payment management will
              require additional secure backend functions.
            </p>
          </section>
        )}
      </main>
    </div>
  );
}
