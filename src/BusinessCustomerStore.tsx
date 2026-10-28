
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { CSSProperties } from "react";
import { supabase } from "./lib/supabase";
import BusinessCustomerAuth from "./BusinessCustomerAuth";
import "./BusinessCustomerStore.css";

type Props = {
  businessId: string;
};

type Tab = "home" | "wallet" | "rewards" | "profile";
type Service = "data" | "airtime" | "cable" | "electricity";
type Network = "mtn" | "airtel" | "glo" | "9mobile";
type DataType = "all" | "sme" | "gifting";

type Branding = {
  business_id: string;
  display_name: string;
  tagline: string;
  primary_color: string;
  secondary_color: string;
};

type ServiceRow = {
  service_code: string;
  is_enabled: boolean;
};

type Plan = {
  id: string;
  network_code: Network;
  plan_name: string;
  plan_type: string;
  validity: string | null;
  selling_price: number | string | null;
  is_enabled: boolean;
  provider_verified_at?: string | null;
  manual_confirmed_at?: string | null;
};

const NETWORKS: { value: Network; label: string }[] = [
  { value: "mtn", label: "MTN" },
  { value: "glo", label: "GLO" },
  { value: "airtel", label: "AIRTEL" },
  { value: "9mobile", label: "9MOBILE" },
];

const SERVICES: {
  code: Service;
  label: string;
  icon: string;
}[] = [
  { code: "data", label: "Buy Data", icon: "▯" },
  { code: "airtime", label: "Airtime", icon: "☎" },
  { code: "cable", label: "Cable TV", icon: "▣" },
  { code: "electricity", label: "Electricity", icon: "ϟ" },
];

const DEFAULT_BRAND: Branding = {
  business_id: "",
  display_name: "My VTU Business",
  tagline: "Fast and reliable VTU services",
  primary_color: "#0808F5",
  secondary_color: "#101F42",
};

const SERVICE_NAMES: Record<Service, string> = {
  data: "Data",
  airtime: "Airtime",
  cable: "Cable TV",
  electricity: "Electricity",
};

function validHex(color: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(color);
}

function formatMoney(value: string | number | null): string {
  if (value === null || value === undefined) {
    return "Unavailable";
  }

  const number = Number(value);

  if (!Number.isFinite(number) || number < 0) {
    return "Unavailable";
  }

  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(number);
}

function isPlan(value: unknown): value is Plan {
  if (!value || typeof value !== "object") return false;

  const plan = value as Partial<Plan>;

  return (
    typeof plan.id === "string" &&
    typeof plan.plan_name === "string" &&
    typeof plan.plan_type === "string" &&
    typeof plan.is_enabled === "boolean" &&
    ["mtn", "airtel", "glo", "9mobile"].includes(
      String(plan.network_code)
    )
  );
}

function matchesType(plan: Plan, type: DataType): boolean {
  if (type === "all") return true;

  const name = plan.plan_type.toLowerCase();

  if (type === "sme") {
    return name.includes("sme");
  }

  return (
    name.includes("gift") ||
    name.includes("corporate") ||
    name.includes("cooperate")
  );
}

export default function BusinessCustomerStore({
  businessId,
}: Props) {
  const [branding, setBranding] =
    useState<Branding>(DEFAULT_BRAND);

  const [enabled, setEnabled] = useState<
    Record<Service, boolean>
  >({
    data: false,
    airtime: false,
    cable: false,
    electricity: false,
  });

  const [plans, setPlans] = useState<Plan[]>([]);
  const [logo, setLogo] = useState<string | null>(null);

  const [tab, setTab] = useState<Tab>("home");
  const [billService, setBillService] =
    useState<Service | null>(null);

  const [network, setNetwork] = useState<Network>("mtn");
  const [dataType, setDataType] = useState<DataType>("all");
  const [selectedPlanId, setSelectedPlanId] = useState("");

  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [cableProvider, setCableProvider] = useState("DSTV");
  const [smartCard, setSmartCard] = useState("");
  const [meterNumber, setMeterNumber] = useState("");
  const [showBalance, setShowBalance] = useState(true);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadStore = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const [brandResult, servicesResult, plansResult] =
        await Promise.all([
          supabase.rpc("get_brandsub_owner_branding", {
            p_business_id: businessId,
          }),
          supabase.rpc("get_brandsub_business_services", {
            p_business_id: businessId,
          }),
          supabase.rpc("get_brandsub_owner_data_plans", {
            p_business_id: businessId,
          }),
        ]);

      if (brandResult.error) throw brandResult.error;
      if (servicesResult.error) throw servicesResult.error;
      if (plansResult.error) throw plansResult.error;

      const brand = brandResult.data as Branding | null;

      if (
        !brand ||
        brand.business_id !== businessId ||
        typeof brand.display_name !== "string" ||
        typeof brand.tagline !== "string" ||
        typeof brand.primary_color !== "string" ||
        typeof brand.secondary_color !== "string"
      ) {
        throw new Error("Invalid business branding response.");
      }

      if (
        !Array.isArray(servicesResult.data) ||
        !Array.isArray(plansResult.data)
      ) {
        throw new Error("Invalid store data response.");
      }

      const active: Record<Service, boolean> = {
        data: false,
        airtime: false,
        cable: false,
        electricity: false,
      };

      for (const item of servicesResult.data as ServiceRow[]) {
        const code = item?.service_code;

        if (
          code === "data" ||
          code === "airtime" ||
          code === "cable" ||
          code === "electricity"
        ) {
          active[code] = item.is_enabled === true;
        }
      }

      const availablePlans = (
        plansResult.data as unknown[]
      )
        .filter(isPlan)
        .filter(
          (plan) =>
            plan.is_enabled &&
            (
              plan.provider_verified_at != null ||
              plan.manual_confirmed_at != null
            ) &&
            plan.selling_price !== null &&
            Number.isFinite(Number(plan.selling_price)) &&
            Number(plan.selling_price) > 0
        );

      setBranding(brand);
      setEnabled(active);
      setPlans(availablePlans);

      // Private business logo; fall back to initials.
      setLogo(null);

      const signed = await supabase.storage
        .from("brandsub-logos")
        .createSignedUrl(`${businessId}/logo`, 3600);

      if (!signed.error && signed.data?.signedUrl) {
        setLogo(signed.data.signedUrl);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load customer app preview."
      );
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    void loadStore();
  }, [loadStore]);

  const primary = validHex(branding.primary_color)
    ? branding.primary_color
    : DEFAULT_BRAND.primary_color;

  const secondary = validHex(branding.secondary_color)
    ? branding.secondary_color
    : DEFAULT_BRAND.secondary_color;

  const theme = {
    "--cu-primary": primary,
    "--cu-secondary": secondary,
  } as CSSProperties;

  const filteredPlans = useMemo(
    () =>
      plans.filter(
        (plan) =>
          plan.network_code === network &&
          matchesType(plan, dataType)
      ),
    [plans, network, dataType]
  );

  const selectedPlan = filteredPlans.find(
    (plan) => plan.id === selectedPlanId
  );

  function openBill(service: Service) {
    if (!enabled[service]) return;

    setBillService(service);
    setTab("home");
  }

  function goTab(next: Tab) {
    setTab(next);
    setBillService(null);
  }

  function changeService(next: Service) {
    if (enabled[next]) {
      setBillService(next);
    }
  }

  const initials =
    branding.display_name.trim().charAt(0).toUpperCase() ||
    "B";

  const brandLogo = (
    <div className="cu-logo">
      {logo ? (
        <img
          src={logo}
          alt={`${branding.display_name} logo`}
          onError={() => setLogo(null)}
        />
      ) : (
        initials
      )}
    </div>
  );

  const balance = (
    <span>
      {showBalance ? "Not available" : "••••••"}
    </span>
  );

  // ====================================
  // HOME PAGE
  // ====================================

  function homePage() {
    return (
      <>
        <header className="cu-home-header">
          <div className="cu-home-user">
            {brandLogo}

            <div>
              <p>Welcome to</p>
              <h2>{branding.display_name}</h2>
            </div>
          </div>

          <div className="cu-bell" aria-label="Notifications">
            ♧
          </div>
        </header>

        <div className="cu-home-content">
          <section className="cu-balance-card">
            <div className="cu-between">
              <span>Wallet Balance</span>

              <button
                type="button"
                className="cu-eye"
                onClick={() => setShowBalance((v) => !v)}
                aria-label={
                  showBalance ? "Hide balance" : "Show balance"
                }
              >
                ◉
              </button>
            </div>

            <strong className="cu-balance">{balance}</strong>

            <div className="cu-wallet-actions">
              <button type="button" disabled>
                + Add Money
              </button>
              <button
                type="button"
                onClick={() => goTab("wallet")}
              >
                ◷ History
              </button>
            </div>

            <small>
              Customer wallet integration coming soon
            </small>
          </section>

          <div className="cu-announcement">
            <span>✦</span>
            <div>
              <strong>{branding.display_name}</strong>
              <p>
                {branding.tagline ||
                  "Fast and reliable VTU services"}
              </p>
            </div>
          </div>

          <section className="cu-section">
            <h3>▦ Quick Actions</h3>

            <div className="cu-quick-grid">
              {SERVICES.map((item) => (
                <button
                  type="button"
                  key={item.code}
                  disabled={!enabled[item.code]}
                  onClick={() => openBill(item.code)}
                  className="cu-quick-action"
                >
                  <span
                    className={
                      item.code === "electricity"
                        ? "cu-quick-icon cu-green"
                        : "cu-quick-icon"
                    }
                  >
                    {item.icon}
                  </span>

                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="cu-section">
            <div className="cu-between">
              <h3>▤ Recent Transactions</h3>
              <button
                type="button"
                className="cu-text-button"
                onClick={() => goTab("wallet")}
              >
                See All
              </button>
            </div>

            <div className="cu-empty">
              <span>▤</span>
              <strong>No transactions yet</strong>
              <p>
                Transactions will appear after
                customer payments are enabled.
              </p>
            </div>
          </section>
        </div>
      </>
    );
  }

  // ====================================
  // BILL PAYMENTS
  // ====================================

  function billPage() {
    if (!billService) return null;

    return (
      <>
        <header className="cu-bill-header">
          <button
            type="button"
            aria-label="Back to home"
            onClick={() => setBillService(null)}
          >
            ←
          </button>
          <h2>Bill Payments</h2>
          <span />
        </header>

        <div className="cu-bill-tabs">
          {SERVICES.filter((item) => enabled[item.code]).map(
            (item) => (
              <button
                key={item.code}
                type="button"
                className={
                  billService === item.code
                    ? "cu-bill-tab cu-bill-active"
                    : "cu-bill-tab"
                }
                onClick={() => changeService(item.code)}
              >
                <span>{item.icon}</span>
                {SERVICE_NAMES[item.code]}
              </button>
            )
          )}
        </div>

        <div className="cu-bill-content">
          {(billService === "data" ||
            billService === "airtime") && (
            <section className="cu-form-card">
              <h3>◉ Network Provider</h3>

              <div className="cu-chip-grid">
                {NETWORKS.map((item) => (
                  <button
                    type="button"
                    key={item.value}
                    className={
                      network === item.value
                        ? "cu-chip cu-chip-active"
                        : "cu-chip"
                    }
                    onClick={() => {
                      setNetwork(item.value);
                      setSelectedPlanId("");
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </section>
          )}

          {billService === "data" && (
            <>
              <section className="cu-form-card">
                <h3>⇄ Data Type</h3>

                <div className="cu-type-grid">
                  {([
                    ["all", "All Plans"],
                    ["sme", "SME (Share)"],
                    ["gifting", "Gifting (Bundle)"],
                  ] as const).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      className={
                        dataType === value
                          ? "cu-type cu-type-active"
                          : "cu-type"
                      }
                      onClick={() => {
                        setDataType(value);
                        setSelectedPlanId("");
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </section>

              <section className="cu-form-card">
                <h3>▯ Purchase Details</h3>

                <label className="cu-label">
                  Phone Number
                  <input
                    type="tel"
                    inputMode="tel"
                    placeholder="Enter phone number"
                    value={phone}
                    onChange={(event) =>
                      setPhone(event.target.value)
                    }
                    maxLength={15}
                  />
                </label>

                <label className="cu-label">
                  Data Plan
                  <select
                    value={selectedPlanId}
                    onChange={(event) =>
                      setSelectedPlanId(event.target.value)
                    }
                  >
                    <option value="">Select a data plan</option>

                    {filteredPlans.map((plan) => (
                      <option key={plan.id} value={plan.id}>
                        {plan.plan_name} —{" "}
                        {formatMoney(plan.selling_price)}
                      </option>
                    ))}
                  </select>
                </label>

                {selectedPlan && (
                  <div className="cu-selection">
                    <strong>{selectedPlan.plan_name}</strong>
                    <span>
                      {selectedPlan.validity ||
                        "Validity not specified"}
                    </span>
                    <b>
                      {formatMoney(selectedPlan.selling_price)}
                    </b>
                  </div>
                )}

                {filteredPlans.length === 0 && (
                  <p className="cu-info">
                    No enabled plans for this selection.
                    Manage plans in the business dashboard.
                  </p>
                )}
              </section>
            </>
          )}

          {billService === "airtime" && (
            <section className="cu-form-card">
              <h3>☎ Purchase Details</h3>

              <label className="cu-label">
                Phone Number
                <input
                  type="tel"
                  placeholder="Phone Number"
                  value={phone}
                  maxLength={15}
                  onChange={(event) =>
                    setPhone(event.target.value)
                  }
                />
              </label>

              <label className="cu-label">
                Amount (NGN)
                <input
                  type="number"
                  min="1"
                  placeholder="Enter amount"
                  value={amount}
                  onChange={(event) =>
                    setAmount(event.target.value)
                  }
                />
              </label>

              <p className="cu-field-heading">Quick Select</p>

              <div className="cu-amount-grid">
                {[100, 200, 500, 1000, 2000, 5000].map(
                  (value) => (
                    <button
                      type="button"
                      key={value}
                      onClick={() => setAmount(String(value))}
                    >
                      ₦{value.toLocaleString("en-NG")}
                    </button>
                  )
                )}
              </div>
            </section>
          )}

          {billService === "cable" && (
            <>
              <section className="cu-form-card">
                <h3>▣ Select Provider</h3>

                <div className="cu-chip-grid">
                  {["DSTV", "GOTV", "Startimes", "Showmax"].map(
                    (item) => (
                      <button
                        type="button"
                        key={item}
                        className={
                          cableProvider === item
                            ? "cu-chip cu-chip-active"
                            : "cu-chip"
                        }
                        onClick={() => setCableProvider(item)}
                      >
                        {item}
                      </button>
                    )
                  )}
                </div>
              </section>

              <section className="cu-form-card">
                <h3>▣ Subscription Details</h3>

                <label className="cu-label">
                  Smart Card Number
                  <input
                    type="text"
                    placeholder="Smart Card Number"
                    value={smartCard}
                    onChange={(event) =>
                      setSmartCard(event.target.value)
                    }
                  />
                </label>

                <label className="cu-label">
                  Select Package
                  <div className="cu-unavailable">
                    No packages available
                  </div>
                </label>
              </section>
            </>
          )}

          {billService === "electricity" && (
            <section className="cu-form-card">
              <h3>ϟ Electricity Details</h3>

              <label className="cu-label">
                Electricity Provider
                <select value="" disabled>
                  <option value="">
                    No providers configured yet
                  </option>
                </select>
              </label>

              <label className="cu-label">
                Meter Number
                <input
                  type="text"
                  placeholder="Meter Number"
                  value={meterNumber}
                  onChange={(event) =>
                    setMeterNumber(event.target.value)
                  }
                />
              </label>
            </section>
          )}

          <div className="cu-purchase-area">
            <button
              type="button"
              className="cu-purchase-button"
              disabled
            >
              {billService === "cable"
                ? "Subscribe"
                : billService === "electricity"
                  ? "Verify Meter Number"
                  : "Complete Purchase"}
            </button>

            <p>
              Preview only — live purchases and
              verification are not enabled.
            </p>
          </div>
        </div>
      </>
    );
  }

  // ====================================
  // WALLET PAGE
  // ====================================

  function walletPage() {
    return (
      <div className="cu-other-page">
        <h2 className="cu-page-title">Wallet</h2>

        <section className="cu-balance-card">
          <div className="cu-between">
            <span>Available Balance</span>
            <button
              type="button"
              className="cu-eye"
              onClick={() => setShowBalance((v) => !v)}
            >
              ◉
            </button>
          </div>

          <strong className="cu-balance">{balance}</strong>

          <div className="cu-wallet-actions">
            <button type="button" disabled>
              + Add Money
            </button>
            <button type="button" disabled>
              History
            </button>
          </div>
        </section>

        <section className="cu-section">
          <h3>▤ Virtual Account</h3>
          <div className="cu-white-card">
            <p>
              Virtual bank accounts will appear here
              after the payment gateway is integrated.
            </p>
          </div>
        </section>

        <section className="cu-section">
          <h3>◷ Recent Activity</h3>
          <div className="cu-empty">
            <span>▤</span>
            <strong>No transactions yet</strong>
            <p>Your transaction history will appear here.</p>
          </div>
        </section>
      </div>
    );
  }

  // ====================================
  // REWARDS PAGE
  // ====================================

  function rewardsPage() {
    return (
      <div className="cu-other-page">
        <h2 className="cu-page-title">Refer & Earn</h2>

        <div className="cu-reward-tabs">
          <span className="cu-reward-selected">Overview</span>
          <span>History</span>
          <span>Rewards</span>
        </div>

        <section className="cu-referral-card">
          <span className="cu-referral-icon">🎁</span>
          <p>Your Referral Code</p>
          <strong>Not assigned</strong>
          <small>
            Referral registration is coming soon
          </small>
        </section>

        <section className="cu-section">
          <h3>Referral Statistics</h3>
          <div className="cu-reward-stats">
            {[
              ["—", "Total Referrals"],
              ["—", "Completed"],
              ["—", "Total Earnings"],
              ["—", "Pending"],
            ].map(([number, label]) => (
              <div key={label}>
                <strong>{number}</strong>
                <span>{label}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="cu-white-card">
          <h3>How Referrals Work</h3>
          <p>1. Share your personal referral code.</p>
          <p>2. Your friend registers with your code.</p>
          <p>
            3. Eligible rewards appear when
            the referral programme is activated.
          </p>
        </section>
      </div>
    );
  }

  // ====================================
  // PROFILE PAGE
  // ====================================

  function profilePage() {
    return (
      <div className="cu-other-page">
        <h2 className="cu-page-title">Profile</h2>
        <BusinessCustomerAuth businessId={businessId} />
        <section className="cu-profile-card">
          <div className="cu-profile-heading">
            {brandLogo}
            <div>
              <strong>Customer Preview</strong>
              <span>
                Customer accounts not enabled yet
              </span>
            </div>
          </div>

          <div className="cu-profile-stats">
            <div>
              <span>Balance</span>
              <strong>Unavailable</strong>
            </div>
            <div>
              <span>Status</span>
              <strong>Preview</strong>
            </div>
          </div>
        </section>

        <section className="cu-white-card cu-menu-card">
          <h3>Account</h3>
          <div>✎ Edit Profile <span>Coming soon</span></div>
          <div>▣ Change PIN <span>Coming soon</span></div>
          <div>♧ Change Password <span>Coming soon</span></div>
        </section>

        <section className="cu-white-card cu-menu-card">
          <h3>My Provider</h3>
          <div>
            ◈ Business
            <span>{branding.display_name}</span>
          </div>
          <div>
            ◈ App Name
            <span>{branding.display_name}</span>
          </div>
          <div>
            ☎ WhatsApp Support
            <span>Not configured</span>
          </div>
        </section>

        <section className="cu-white-card cu-menu-card">
          <h3>Preferences</h3>
          <div>
            ◐ Dark Mode
            <span>Coming soon</span>
          </div>
          <div>
            ♧ Notifications
            <span>Coming soon</span>
          </div>
          <div>
            ◉ Biometric Auth
            <span>Coming soon</span>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="cu-outer" style={theme}>
      <div className="cu-preview-info">
        <div>
          <strong>Customer App Preview</strong>
          <p>
            Mobile-style preview using your business branding.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadStore()}
          disabled={loading}
        >
          Refresh
        </button>
      </div>

      <div className="cu-app">
        {loading ? (
          <div className="cu-loading">
            Loading customer app...
          </div>
        ) : error ? (
          <div className="cu-loading cu-error" role="alert">
            {error}
          </div>
        ) : (
          <>
            <div className="cu-scroll">
              {billService
                ? billPage()
                : tab === "home"
                  ? homePage()
                  : tab === "wallet"
                    ? walletPage()
                    : tab === "rewards"
                      ? rewardsPage()
                      : profilePage()}
            </div>

            <nav
              className="cu-bottom-nav"
              aria-label="Customer app navigation"
            >
              {([
                ["home", "⌂", "Home"],
                ["wallet", "▣", "Wallet"],
                ["rewards", "🎁", "Rewards"],
                ["profile", "♙", "Profile"],
              ] as const).map(([value, icon, label]) => (
                <button
                  type="button"
                  key={value}
                  className={
                    tab === value && !billService
                      ? "cu-nav-item cu-nav-active"
                      : "cu-nav-item"
                  }
                  onClick={() => goTab(value)}
                >
                  <span className="cu-nav-icon">{icon}</span>
                  <span>{label}</span>
                </button>
              ))}
            </nav>
          </>
        )}
      </div>
    </div>
  );
}
