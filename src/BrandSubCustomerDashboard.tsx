import {PurchaseBrand,PurchaseReceipt,PurchasePin,PurchaseActions} from "./PurchasePresentation";
import "./CustomerPurchasePolish.css";
import {useCustomerNotifications} from "./useCustomerNotifications";
import CustomerNotificationInbox from "./CustomerNotificationInbox";
import CustomerPurchaseHistory, {archivePurchase} from "./CustomerPurchaseHistory";
import AirtimePurchase from "./AirtimePurchase";
import { useCustomerViewHistory, useCustomerBackLayer } from "./useCustomerViewHistory";
import LunoCustomerHome from "./LunoCustomerHome";
import { contactPickerAvailable, pickContactPhone } from "./contactPicker";
import type { AppThemeCode } from "./appThemeTypes";
import "./LunoSubTheme.css";
import KasuwaCustomerHome from "./KasuwaCustomerHome";
import "./KasuwaTheme.css";
import "./CustomerCardsPolish.css";
import CustomerProviderContact from "./CustomerProviderContact";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode, FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import "./BrandSubCustomerDashboard.css";
import "./CustomerProfile.css";
import { parseWallet, formatKobo } from "./BrandSubWallet";
import type { WalletOverview } from "./BrandSubWallet";

type Bank = "9PSB" | "SAFEHAVEN" | "PROVIDUS";
type BankAccount = {
  bank_code: Bank;
  account_number: string;
  account_name: string;
  bank_name: string;
};

type Props = {
  appTheme?: AppThemeCode;
  loadProviderContacts: () => Promise<unknown>;
  biometric?: { native: boolean; enabled: boolean; busy: boolean; error: string; toggle: () => Promise<void> };
  customerPinDb?: SupabaseClient;
  businessId: string;
  loadCatalog: () => Promise<unknown>;
  loadWallet: (initialize: boolean) => Promise<unknown>;
  loadBankAccounts: () => Promise<unknown>;
  createBankAccount: (bank: Bank) => Promise<unknown>;
  loadTransactions?: (offset: number, limit: number) => Promise<unknown>;
  loadProfile?: () => Promise<unknown>;
  saveProfile?: (name: string, phone: string) => Promise<unknown>;
  changePassword?: (password: string, nonce?: string) => Promise<{ reauthenticationRequired: boolean }>;
  requestPasswordCode?: () => Promise<void>;
  customerName: string;
  email: string;
  businessName: string;
  logoUrl: string | null;
  primaryColor: string;
  secondaryColor: string;
  busy: boolean;
  onLogout: () => Promise<void>;
  appearance?: "light" | "dark";
  onAppearanceChange?: (mode: "light" | "dark") => void;
};

type Tab = "home" | "wallet" | "rewards" | "profile" | "support";
type Service = "Data" | "Airtime" | "Cable TV" | "Electricity";
type Plan = {
  id: string;
  network_code: string;
  plan_name: string;
  plan_type: string;
  validity: string | null;
  selling_price: string;
};
type Catalog = {
  business_id: string;
  services: { service_code: string; is_enabled: boolean }[];
  plans: Plan[];
};

const banks: Bank[] = ["9PSB", "SAFEHAVEN", "PROVIDUS"];
const networks = ["MTN", "Glo", "Airtel", "9mobile"];
type IconName = "data" | "airtime" | "cable" | "electricity" | "home" | "wallet" | "rewards" | "profile";
function AppIcon({ name }: { name: IconName }) {
  const paths: Record<IconName, ReactNode> = {
    data: <><rect x="6.5" y="2" width="11" height="20" rx="2"/><path d="M10 18.5h4"/></>,
    airtime: <path d="M6.5 3H3.7A1.7 1.7 0 0 0 2 4.9C2.9 14 10 21.1 19.1 22a1.7 1.7 0 0 0 1.9-1.7v-2.8a1 1 0 0 0-.8-1l-4-1a1 1 0 0 0-1 .3l-1.7 1.7a16 16 0 0 1-7-7L8.2 8a1 1 0 0 0 .3-1l-1-3.2a1 1 0 0 0-1-.8Z" fill="currentColor" stroke="none"/>,
    cable: <><rect x="2" y="4" width="20" height="14" rx="1.5"/><path d="M8 22h8M12 18v4"/></>,
    electricity: <path d="m13.5 1-9 13H11l-1 9L20 9h-7l.5-8Z" fill="currentColor" stroke="none"/>,
    home: <path d="m2 11 10-9 10 9h-3v11h-5v-7h-4v7H5V11Z" fill="currentColor" stroke="none"/>,
    wallet: <><path d="M20 8V4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h16V8H5a2 2 0 0 1 0-4"/><path d="M15 11h7v7h-7a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2Z"/><circle cx="17" cy="14.5" r=".8" fill="currentColor" stroke="none"/></>,
    rewards: <><rect x="3" y="8" width="18" height="5" rx="1"/><path d="M5 13v9h14v-9M12 8v14M12 8H8a3 3 0 1 1 3-3l1 3Zm0 0h4a3 3 0 1 0-3-3l-1 3Z"/></>,
    profile: <><circle cx="12" cy="6.5" r="3.5"/><path d="M4 22v-3a8 6 0 0 1 16 0v3H4Z"/></>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{paths[name]}</svg>;
}

type DetailIconName = "edit" | "password" | "support" | "star" | "sun" | "fingerprint" | "settings" | "store" | "building" | "network" | "swap" | "cart" | "logout";
function DetailIcon({ name }: { name: DetailIconName }) {
  const shapes: Record<DetailIconName, ReactNode> = {
    edit: <><path d="m15 4 5 5M3 21l5-1L21 7a2 2 0 0 0-5-5L3 15v6Z"/><path d="M3 21h7"/></>,
    password: <><path d="M3 20h18M5 8v6m-3-4 6 2m0-2-6 2M12 8v6m-3-4 6 2m0-2-6 2M19 8v6m-3-4 6 2m0-2-6 2"/></>,
    support: <><path d="M4 14v-3a8 8 0 0 1 16 0v3M4 11H2v7h4v-7H4Zm16 0h2v7h-4v-7h2ZM20 18c0 3-3 3-7 3"/><path d="M8 10c1-4 7-4 8 0M9 14h.01M15 14h.01M10 17h4"/></>,
    star: <path d="m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1 3-6Z" fill="currentColor" stroke="none"/>,
    sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></>,
    fingerprint: <><path d="M4 8a9 9 0 0 1 16 0M2 13a10 10 0 0 1 .5-3M22 13a10 10 0 0 0-.5-3M6 20c-1-2-1-4-1-7a7 7 0 0 1 14 0c0 3 .5 5 1 6M9 22c-2-3-2-6-2-9a5 5 0 0 1 10 0c0 4 1 7 2 8M13 22c-3-2-4-5-4-9a3 3 0 0 1 6 0c0 4 1 6 2 7M12 13c0 3 1 5 2 6"/></>,
    settings: <><path d="m9 2-1 3-3 1-3-1-1 4 3 2v3l-2 2 2 4 3-1 2 2 1 2 4-1 1-3 3-1 3 1 1-4-3-2v-3l2-2-2-4-3 1-2-2-1-2-4 1Z"/><circle cx="12" cy="12" r="3"/></>,
    store: <><path d="M4 10v11h16V10M3 3h18l1 6c-1 3-4 3-5 0-1 3-4 3-5 0-1 3-4 3-5 0-1 3-4 3-5 0l1-6ZM9 21v-7h6v7M7 3v6m5-6v6m5-6v6"/></>,
    building: <><path d="M3 22V3h11v19M14 9h7v13H2M6 6h1m3 0h1M6 10h1m3 0h1M6 14h1m3 0h1M6 18h1m3 0h1M17 12h1m-1 4h1m-1 4h1"/></>,
    network: <><path d="M12 7 7 21m5-14 5 14M9 17h6M7 5a9 9 0 0 0 0 10m10-10a9 9 0 0 1 0 10M4 2a13 13 0 0 0 0 17M20 2a13 13 0 0 1 0 17"/><circle cx="12" cy="7" r="1"/></>,
    swap: <><path d="M3 7h17l-4-4m5 14H4l4 4M20 7l-4 4M4 17l4-4"/></>,
    cart: <><path d="M2 3h3l3 13h11l3-9H6M9 12h11"/><circle cx="9" cy="21" r="1"/><circle cx="19" cy="21" r="1"/></>,
    logout: <><path d="M10 3H4v18h6M10 12h12m-4-4 4 4-4 4"/></>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{shapes[name]}</svg>;
}

function HomeIcon({name}: {name: "eye" | "history" | "bell" | "tag" | "grid" | "receipt"}) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {name === "eye" ? <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></> : name === "history" ? <><path d="M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l3 2"/></> : name === "bell" ? <><path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5l-2 3ZM10 21h4M12 2v2"/></> : name === "tag" ? <><path d="m3 3 9 0 9 9-9 9-9-9V3Z" fill="currentColor"/><circle cx="7.5" cy="7.5" r="1" fill="white" stroke="white"/></> : name === "grid" ? <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></> : <><path d="M5 2 7 4l2-2 3 2 3-2 2 2 2-2v20l-2-2-2 2-3-2-3 2-2-2-2 2V2Z"/><path d="M9 8h6M9 12h6M9 16h4"/></>}
  </svg>;
}
function greeting() {
  const hour = Number(new Intl.DateTimeFormat("en-GB", {hour: "2-digit", hourCycle: "h23", timeZone: "Africa/Lagos"}).format(new Date()));
  return hour < 12 ? "Good Morning" : hour < 17 ? "Good Afternoon" : "Good Evening";
}
const services: { name: Service; icon: ReactNode; detail: string }[] = [
  { name: "Data", icon: <AppIcon name="data"/>, detail: "Stay connected" },
  { name: "Airtime", icon: <AppIcon name="airtime"/>, detail: "Top up your line" },
  { name: "Cable TV", icon: <AppIcon name="cable"/>, detail: "Your entertainment" },
  { name: "Electricity", icon: <AppIcon name="electricity"/>, detail: "Power your home" },
];
const serviceCodes: Record<Service, string> = {
  Data: "data",
  Airtime: "airtime",
  "Cable TV": "cable",
  Electricity: "electricity",
};

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function message(error: unknown) {
  return error instanceof Error ? error.message : "Please try again.";
}
function parseBank(value: unknown): BankAccount {
  if (
    !record(value) ||
    !banks.includes(value.bank_code as Bank) ||
    typeof value.account_number !== "string" ||
    !/^[0-9]{10}$/.test(value.account_number) ||
    typeof value.account_name !== "string" ||
    !value.account_name.trim() ||
    typeof value.bank_name !== "string" ||
    !value.bank_name.trim()
  ) {
    throw new Error("Invalid bank account details.");
  }
  return {
    bank_code: value.bank_code as Bank,
    account_number: value.account_number,
    account_name: value.account_name,
    bank_name: value.bank_name,
  };
}
function parseCatalog(value: unknown, businessId: string): Catalog {
  if (
    !record(value) ||
    value.business_id !== businessId ||
    !Array.isArray(value.services) ||
    !Array.isArray(value.plans)
  ) {
    throw new Error("Catalogue verification failed.");
  }
  if (
    !value.services.every(
      (s: unknown) =>
        record(s) &&
        typeof s.service_code === "string" &&
        typeof s.is_enabled === "boolean",
    ) ||
    !value.plans.every(
      (p: unknown) =>
        record(p) &&
        typeof p.id === "string" &&
        typeof p.network_code === "string" &&
        typeof p.plan_name === "string" &&
        typeof p.plan_type === "string" &&
        (p.validity === null || typeof p.validity === "string") &&
        typeof p.selling_price === "string" &&
        Number.isFinite(Number(p.selling_price)) &&
        Number(p.selling_price) > 0,
    )
  ) {
    throw new Error("Invalid catalogue details.");
  }
  return value as unknown as Catalog;
}
/** Card label only: the network and plan type are already shown around the card. */
function planSize(plan: Plan) {
  const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  let label = plan.plan_name.trim().replace(new RegExp(`^(${escape(plan.network_code)}|9mobile|t2)\\s+`, "i"), "");
  if (plan.plan_type) label = label.replace(new RegExp(`\\s+${escape(plan.plan_type)}$`, "i"), "");
  return label.trim() || plan.plan_name;
}
const money = (value: string) =>
  new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
  }).format(Number(value));

const color = (value: string, fallback: string) =>
  /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;

function foreground(hex: string) {
  const rgb = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722 > 0.179
    ? "#101827"
    : "#ffffff";
}

function RecipientPhoneField(props: { value: string; onChange: (value: string) => void }) {
  const [canPick] = useState(contactPickerAvailable);
  const [picking, setPicking] = useState(false);
  const [pickError, setPickError] = useState("");
  async function pick() {
    setPicking(true); setPickError("");
    try {
      const number = await pickContactPhone();
      if (number) props.onChange(number);
    } catch (cause) {
      const text = cause instanceof Error ? cause.message : String(cause);
      if (!/cancel/i.test(text)) setPickError(text || "Could not open your contacts.");
    } finally { setPicking(false); }
  }
  return <div className="cp-phone cd-fields">
    <label htmlFor="cp-recipient-phone">Recipient phone number</label>
    <div className="cp-phone-row">
      <input id="cp-recipient-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="0801 234 5678" value={props.value} onChange={e=>props.onChange(e.target.value)}/>
      {canPick && <button type="button" className="cp-contact-button" aria-label="Choose from contacts" disabled={picking} onClick={() => void pick()}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="M4 4h13a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4Z"/><path d="M19 8h2M19 12h2M19 16h2"/><circle cx="11" cy="10" r="2.6"/><path d="M6.8 16.5a4.6 4.6 0 0 1 8.4 0"/></svg>
      </button>}
    </div>
    {pickError && <p className="cd-muted" role="alert">{pickError}</p>}
  </div>;
}

function BankFunding(props: {
  businessId: string;
  businessName: string;
  busy: boolean;
  loadBankAccounts: () => Promise<unknown>;
  createBankAccount: (bank: Bank) => Promise<unknown>;
  onRefreshBalance: () => void;
}) {
  const [allowedBanks, setAllowedBanks] = useState<Bank[]>([]);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [selectedBank, setSelectedBank] = useState<Bank>("9PSB");
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refresh, setRefresh] = useState(0);
  const generation = useRef(0);
  const lock = useRef(false);
  const loadRef = useRef(props.loadBankAccounts);
  loadRef.current = props.loadBankAccounts;

  useEffect(() => {
    const id = ++generation.current;
    setLoading(true);
    setLoadError("");
    setError("");
    setNotice("");
    setAccounts([]);
    setAllowedBanks([]);

    void loadRef.current().then((value) => {
      if (
        !record(value) ||
        value.business_id !== props.businessId ||
        !Array.isArray(value.accounts)
      ) {
        throw new Error("Bank accounts verification failed.");
      }

      if (!Array.isArray(value.allowed_banks) ||
        !value.allowed_banks.every((bank: unknown) => typeof bank === "string" && banks.includes(bank as Bank))) {
        throw new Error("Provider funding banks could not be verified. Please refresh.");
      }
      const enabled = banks.filter((bank) => (value.allowed_banks as unknown[]).includes(bank));
      const active: BankAccount[] = [];
      for (const item of value.accounts) {
        if (!record(item) || typeof item.status !== "string") {
          throw new Error("Invalid bank accounts response.");
        }
        if (item.status === "active" && banks.includes(item.bank_code as Bank)) {
          active.push(parseBank(item));
        }
      }

      if (id === generation.current) {
        setAccounts(active);
        setAllowedBanks(enabled);
        setSelectedBank(active[0]?.bank_code ?? enabled[0] ?? "9PSB");
      }
    }).catch((cause: unknown) => {
      if (id === generation.current) setLoadError(message(cause));
    }).finally(() => {
      if (id === generation.current) setLoading(false);
    });

    return () => {
      generation.current++;
    };
  }, [props.businessId, refresh]);

  async function getAccount() {
    if (lock.current || loading || loadError || !allowedBanks.includes(selectedBank)) return;
    lock.current = true;
    const id = generation.current;
    const bank = selectedBank;
    setCreating(true);
    setError("");
    setNotice("");

    try {
      const result = await props.createBankAccount(bank);
      if (id !== generation.current) return;

      if (!record(result)) throw new Error("Invalid bank account response.");

      if (result.success === true && result.status === "active") {
        if (result.bank_code !== bank) {
          throw new Error("Bank response does not match your selection.");
        }
        const account = parseBank(result);
        setAccounts((current) => [
          ...current.filter((item) => item.bank_code !== bank),
          account,
        ]);
        setNotice("Your bank account is ready.");
        return;
      }

      if (
        typeof result.status === "string" &&
        ["creating", "review", "failed", "disabled"].includes(result.status)
      ) {
        setNotice(
          typeof result.message === "string"
            ? result.message
            : "Your bank account request requires review.",
        );
        return;
      }

      throw new Error(
        typeof result.message === "string"
          ? result.message
          : "The server did not confirm a bank account.",
      );
    } catch (cause) {
      if (id === generation.current) setError(message(cause));
    } finally {
      lock.current = false;
      if (id === generation.current) setCreating(false);
    }
  }

  const account = accounts.find((item) => item.bank_code === selectedBank);

  async function copyAccount() {
    if (!account) return;
    try {
      await navigator.clipboard.writeText(account.account_number);
      setNotice("Account number copied.");
    } catch {
      setNotice("Select and copy the account number manually.");
    }
  }

  return (
    <section className="cd-card cd-fields" aria-label="Bank transfer funding">
      <h2>Bank Transfer</h2>
      <p>Your bank account with {props.businessName}.</p>

      {loading && <p role="status">Loading saved bank accounts…</p>}

      {loadError && (
        <div role="alert">
          <p>{loadError}</p>
          <button
            type="button"
            disabled={loading || creating}
            onClick={() => setRefresh((value) => value + 1)}
          >
            Retry Loading Accounts
          </button>
        </div>
      )}

      <label>
        Bank
        <select
          aria-label="Funding bank"
          value={selectedBank}
          disabled={loading || creating || loadError !== "" || (!allowedBanks.length && !accounts.length)}
          onChange={(event) => {
            setSelectedBank(event.target.value as Bank);
            setError("");
            setNotice("");
          }}
        >
          {!allowedBanks.length && !accounts.length && <option value="">No funding banks enabled</option>}
          {banks.filter((bank) => allowedBanks.includes(bank) || accounts.some((item) => item.bank_code === bank)).map((bank) => (
            <option key={bank} value={bank}>{bank === "SAFEHAVEN" ? "Safehaven" : bank === "PROVIDUS" ? "Providus" : "9PSB"}{!allowedBanks.includes(bank) ? " (existing account)" : ""}</option>
          ))}
        </select>
      </label>

      {!loading && !loadError && (
        account ? (
          <>
            <dl className="cd-details">
              <div><dt>Bank</dt><dd>{account.bank_name}</dd></div>
              <div><dt>Account name</dt><dd>{account.account_name}</dd></div>
              <div>
                <dt>Account number</dt>
                <dd style={{ userSelect: "text" }}>{account.account_number}</dd>
              </div>
            </dl>
            <button type="button" className="cd-primary" onClick={() => void copyAccount()}>
              Copy Account Number
            </button>
            <p className="cd-muted">
              Transfers are credited after verification. Applicable fees may
              reduce the amount credited.
            </p>
            <button type="button" disabled={props.busy} onClick={props.onRefreshBalance}>
              Refresh Balance
            </button>
          </>
        ) : !allowedBanks.includes(selectedBank) ? (
          <p role="status">Your provider has not enabled new bank accounts. Contact your provider for help.</p>
        ) : (
          <button
            type="button"
            className="cd-primary"
            disabled={creating || props.busy}
            onClick={() => void getAccount()}
          >
            {creating ? "Please wait…" : "Get Bank Account"}
          </button>
        )
      )}

      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}

type Transaction = {
  id: string; operation: "funding" | "purchase" | "refund";
  amount_kobo: string; created_at: string; source: string;
  reference: string; gross_kobo: string | null; fee_kobo: string | null;
};
function TransactionHistory({ businessId, loader, compact = false, refreshKey }: {
  businessId: string; loader?: Props["loadTransactions"]; compact?: boolean; refreshKey: string;
}) {
  const [items, setItems] = useState<Transaction[]>([]);
  const [offset, setOffset] = useState(0);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  useCustomerBackLayer(selected !== null, () => setSelected(null));
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const connected = !!loader;
  const limit = compact ? 5 : 20;
  useEffect(() => {
    let cancelled = false;
    setLoading(true); setError(""); setItems([]); setMore(false); setSelected(null);
    const load = loaderRef.current;
    if (!load) { setLoading(false); return; }
    void load(offset, limit).then(value => {
      if (!record(value) || value.business_id !== businessId || !Array.isArray(value.items) || typeof value.has_more !== "boolean") throw new Error("Invalid history response.");
      const validMoney = (v: unknown) => typeof v === "string" && /^-?\d+$/.test(v) && BigInt(v) <= 9000000000000000n && BigInt(v) >= -9000000000000000n;
      if (!value.items.every((r: unknown) => record(r) && typeof r.id === "string" && ["funding", "purchase", "refund"].includes(String(r.operation)) && validMoney(r.amount_kobo) && typeof r.source === "string" && typeof r.reference === "string" && typeof r.created_at === "string" && Number.isFinite(Date.parse(r.created_at)) && (r.gross_kobo === null || validMoney(r.gross_kobo)) && (r.fee_kobo === null || validMoney(r.fee_kobo)))) throw new Error("Invalid transaction details.");
      if (!cancelled) { setItems(value.items as Transaction[]); setMore(value.has_more); }
    }).catch((cause: unknown) => { if (!cancelled) setError(message(cause)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [businessId, connected, compact, offset, limit, retry, refreshKey]);
  if (!connected) return <div className="cd-empty"><AppIcon name="wallet"/><h3>History is being connected</h3><p>Your wallet balance is available above.</p></div>;
  return <div className="cd-history">
    {compact && <div className="cd-section-title"><h2>Latest transactions</h2><button className="cd-link" disabled={loading} onClick={() => setRetry(v => v + 1)}>Refresh</button></div>}
    {loading ? <p role="status">Loading transactions…</p> : error ? <p role="alert">{error}</p> : items.length === 0 ? <div className="cd-empty"><AppIcon name="wallet"/><h3>{offset ? "No more transactions" : "No transactions yet"}</h3><p>Your completed wallet activity will appear here.</p></div> : items.map(item => <div className="cd-transaction" key={item.id}>
      <button className="cd-transaction-button" aria-expanded={selected === item.id} onClick={() => setSelected(selected === item.id ? null : item.id)}>
        <span className={`cd-transaction-icon cd-tx-${item.operation}`}><AppIcon name={item.operation !== "purchase" ? "wallet" : item.source === "brandsub_data" ? "data" : "airtime"}/></span>
        <span className="cd-transaction-description"><strong>{item.operation === "funding" ? "Wallet funding" : item.operation === "refund" ? "Refund" : item.source === "brandsub_airtime" ? "Airtime purchase" : item.source === "brandsub_data" ? "Data purchase" : "Purchase"}</strong><small>{new Date(item.created_at).toLocaleString("en-NG", {timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short"})}</small></span>
        <strong className={item.operation === "purchase" ? "" : "cd-credit"}>{BigInt(item.amount_kobo) > 0n ? "+" : ""}{formatKobo(item.amount_kobo)}</strong>
      </button>
      {selected === item.id && <dl className="cd-details cd-receipt"><div><dt>Status</dt><dd>Posted to wallet</dd></div><div><dt>Reference</dt><dd>{item.reference}</dd></div><div><dt>Source</dt><dd>{item.source === "brandsub_airtime" ? "Airtime" : item.source === "brandsub_data" ? "Data" : item.source}</dd></div>{item.gross_kobo !== null && <div><dt>Amount received</dt><dd>{formatKobo(item.gross_kobo)}</dd></div>}{item.fee_kobo !== null && <div><dt>Funding fee</dt><dd>{formatKobo(item.fee_kobo)}</dd></div>}<div><dt>Wallet change</dt><dd>{formatKobo(item.amount_kobo)}</dd></div></dl>}
    </div>)}
    {!compact && <div className="cd-pagination"><button disabled={loading || offset === 0} onClick={() => setOffset(v => Math.max(0, v - limit))}>Previous</button><span>Page {Math.floor(offset / limit) + 1}</span><button disabled={loading || !more} onClick={() => setOffset(v => v + limit)}>Next</button></div>}
  </div>;
}

type CustomerProfile = { business_id: string; display_name: string; phone_number: string | null; username: string | null; updated_at: string };
function parseProfile(value: unknown, businessId: string): CustomerProfile {
  if (!record(value) || value.business_id !== businessId || typeof value.display_name !== "string" || !value.display_name.trim() || (value.phone_number !== null && typeof value.phone_number !== "string") || (value.username !== null && typeof value.username !== "string") || typeof value.updated_at !== "string") throw new Error("Invalid profile response.");
  return value as CustomerProfile;
}
function ProfileEditor({businessId, email, load, save, onSaved, onBusy}: {
  businessId: string; email: string; load: NonNullable<Props["loadProfile"]>; save: NonNullable<Props["saveProfile"]>;
  onSaved: (name: string) => void; onBusy: (busy: boolean) => void;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [username, setUsername] = useState<string | null>(null);
  const [savedValues, setSavedValues] = useState({ name: "", phone: "" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  useEffect(() => { onBusy(saving); return () => onBusy(false); }, [saving, onBusy]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  const lock = useRef(false);
  const generation = useRef(0);
  const callbacks = useRef({load, save, onSaved});
  callbacks.current = {load, save, onSaved};
  useEffect(() => {
    const id = ++generation.current;
    setLoading(true); setReady(false); setError(""); setNotice("");
    void callbacks.current.load().then(value => {
      const profile = parseProfile(value, businessId);
      if (generation.current !== id) return;
      setName(profile.display_name); setPhone(profile.phone_number ?? ""); setUsername(profile.username); setReady(true);
      setSavedValues({ name: profile.display_name, phone: profile.phone_number ?? "" });
      callbacks.current.onSaved(profile.display_name);
    }).catch((cause: unknown) => { if (generation.current === id) setError(message(cause)); })
      .finally(() => { if (generation.current === id) setLoading(false); });
    return () => { generation.current++; };
  }, [businessId, retry]);
  const normalizePhone = (value: string) => value.trim().replace(/[\s()-]/g, "").replace(/^\+?234(?=[789]\d{9}$)/, "0");
  const dirty = name.trim().replace(/\s+/g, " ") !== savedValues.name || normalizePhone(phone) !== normalizePhone(savedValues.phone);
  async function submit() {
    if (lock.current || !ready || loading || !dirty) return;
    const cleanName = name.trim().replace(/\s+/g, " ");
    let cleanPhone = phone.trim().replace(/[\s()-]/g, "");
    if (/^\+?234[789]\d{9}$/.test(cleanPhone)) cleanPhone = "0" + cleanPhone.replace(/^\+?234/, "");
    if (cleanName.length < 2 || cleanName.length > 100 || /[\x00-\x1f\x7f]/.test(cleanName)) { setError("Enter a name between 2 and 100 characters."); return; }
    if (!/^0[789]\d{9}$/.test(cleanPhone)) { setError("Enter a valid Nigerian mobile number."); return; }
    const id = generation.current;
    lock.current = true; setSaving(true); setError(""); setNotice("");
    try {
      const value = await callbacks.current.save(cleanName, cleanPhone);
      if (!record(value) || value.success !== true) throw new Error("Profile update was not confirmed. Reload your profile before retrying.");
      const profile = parseProfile(value, businessId);
      if (generation.current !== id) return;
      setName(profile.display_name); setPhone(profile.phone_number ?? "");
      setUsername(profile.username);
      setSavedValues({ name: profile.display_name, phone: profile.phone_number ?? "" });
      callbacks.current.onSaved(profile.display_name);
      setNotice("Your profile has been updated.");
    } catch (cause) {
      if (generation.current === id) setError(message(cause));
    } finally {
      lock.current = false;
      if (generation.current === id) setSaving(false);
    }
  }
  return <section className="cd-card cd-profile-editor">
    {loading && <p role="status">Loading your profile…</p>}
    {ready && <form className="cd-fields" onSubmit={event => { event.preventDefault(); void submit(); }}>
      <p className="cd-muted">Keep your personal information up to date.</p>
      <label>Username<input autoComplete="username" value={username ?? "Not set"} readOnly aria-readonly="true"/></label>
      <label>Email Address<input type="email" value={email} readOnly aria-readonly="true"/></label>
      <p className="cd-muted">Username and email are shown for reference.</p>
      <label>Full Name<input autoComplete="name" required minLength={2} maxLength={100} value={name} disabled={saving} onChange={event => {setName(event.target.value);setNotice("");}}/></label>
      <label className="cd-phone-field">Phone Number<input type="tel" autoComplete="tel" required maxLength={40} placeholder="08012345678" value={phone} disabled={saving} onChange={event => {setPhone(event.target.value);setNotice("");}}/></label>
      <p className="cd-muted">Your existing bank account name stays the same.</p>
      <button className="cd-primary" disabled={saving || loading || !dirty} type="submit">{saving ? "Saving…" : "Save Changes"}</button>
    </form>}
    {error && <div role="alert"><p>{error}</p><button className="cd-link" disabled={saving || loading} onClick={() => setRetry(value => value + 1)}>Reload profile</button></div>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}

function PasswordSettings({change, requestCode, onBusy}: {
  change: NonNullable<Props["changePassword"]>; requestCode: NonNullable<Props["requestPasswordCode"]>; onBusy: (busy: boolean) => void;
}) {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [nonce, setNonce] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sent, setSent] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const lock = useRef(false);
  const mounted = useRef(false);
  const seconds = Math.max(0, Math.ceil((resendAt - now) / 1000));
  useEffect(() => { onBusy(busy); return () => onBusy(false); }, [busy, onBusy]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (!resendAt) return;
    const timer = window.setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= resendAt) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendAt]);
  async function submit() {
    if (lock.current) return;
    setError(""); setNotice("");
    if (password.length < 8 || password.length > 128) { setError("Use a password between 8 and 128 characters."); return; }
    if (password !== confirmation) { setError("The passwords do not match."); return; }
    if (!sent || !nonce.trim()) { setError("Send a verification code, then enter the code you receive."); return; }
    lock.current = true; setBusy(true);
    try {
      // Supabase handles the nonce under its Secure password change policy.
      const result = await change(password, nonce.trim());
      if (!mounted.current) return;
      if (result.reauthenticationRequired) {
        setSent(false); setNonce("");
        setNotice("Request a fresh verification code, then try again.");
      } else {
        setPassword(""); setConfirmation(""); setNonce(""); setSent(false);
        setShow(false); setResendAt(0);
        setNotice("Your password has been changed. Use the new password next time you sign in.");
      }
    } catch (cause) { if (mounted.current) setError(message(cause)); }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  }
  async function sendCode() {
    if (lock.current || Date.now() < resendAt) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    setSent(false); setNonce("");
    try {
      await requestCode();
      if (!mounted.current) return;
      const time = Date.now();
      setNow(time); setResendAt(time + 60000); setSent(true);
      setNotice("Verification code sent. Check your account email, including Spam. If your account uses only a confirmed phone number, check your messages.");
    } catch (cause) { if (mounted.current) setError(message(cause)); }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  }
  return <section className="cd-card">
    <p>This changes the password for your sign-in account wherever you use it.</p>
    <form className="cd-fields" onSubmit={event => { event.preventDefault(); void submit(); }}>
      <button className="cd-primary" type="button" disabled={busy || seconds > 0} onClick={() => void sendCode()}>
        {seconds > 0 ? `Resend in ${seconds}s` : sent ? "Resend Verification Code" : "Send Verification Code"}
      </button>
      <label>Verification Code<input autoComplete="one-time-code" inputMode="numeric" maxLength={20} required value={nonce} disabled={busy || !sent} placeholder="Enter the code you received" onChange={event => { setNonce(event.target.value); setError(""); }}/></label>
      <label>New Password<input type={show ? "text" : "password"} autoComplete="new-password" required minLength={8} maxLength={128} value={password} disabled={busy} onChange={event => { setPassword(event.target.value); setNotice(""); }}/></label>
      <label>Confirm New Password<input type={show ? "text" : "password"} autoComplete="new-password" required minLength={8} maxLength={128} value={confirmation} disabled={busy} onChange={event => { setConfirmation(event.target.value); setNotice(""); }}/></label>
      <button type="button" className="cd-link" aria-pressed={show} disabled={busy} onClick={() => setShow(value => !value)}>{show ? "Hide passwords" : "Show passwords"}</button>
      <button type="submit" className="cd-primary" disabled={busy || !sent || !nonce.trim()}>{busy ? "Please wait…" : "Update Password"}</button>
    </form>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
  </section>;
}

function AccountSheet({title, busy, onClose, children, notification = false}: {
  title: string; busy: boolean; onClose: () => void; children: ReactNode; notification?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useCustomerBackLayer(true, onClose, busy);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    element.showModal();
    return () => { element.close(); document.body.style.overflow = overflow; };
  }, []);
  return <dialog ref={dialog} className={`cd-account-sheet${notification ? " bn-notification-dialog" : title.includes("Purchase") ? " cp-purchase-dialog" : ""}`} aria-labelledby="cd-sheet-title" aria-busy={busy}
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <div className="cd-sheet-handle" aria-hidden="true"/>
    <header className="cd-sheet-heading"><h2 id="cd-sheet-title">{title}</h2><button type="button" disabled={busy} onClick={onClose} aria-label="Close settings">×</button></header>
    <div className="cd-sheet-body">{children}</div>
    <footer className="cd-sheet-footer"><button type="button" disabled={busy} onClick={onClose}>Close</button></footer>
  </dialog>;
}

function CustomerPinSettings({ db, businessId, onBusy }: {
  db: SupabaseClient;
  businessId: string;
  onBusy: (busy: boolean) => void;
}) {
  const [hasPin, setHasPin] = useState<boolean | null>(null);
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  const lock = useRef(false);
  const generation = useRef(0);

  useEffect(() => {
    onBusy(saving);
    return () => onBusy(false);
  }, [saving, onBusy]);

  useEffect(() => {
    const id = ++generation.current;
    setLoading(true); setHasPin(null); setError(""); setNotice("");
    setCurrentPin(""); setNewPin(""); setConfirmation("");
    void (async () => {
      try {
        const { data, error: rpcError } = await db.rpc(
          "brandsub_customer_pin_status", { p_business_id: businessId },
        );
        if (rpcError) throw new Error(rpcError.message);
        if (data?.success !== true || data.business_id !== businessId || typeof data.has_pin !== "boolean") {
          throw new Error("Could not confirm your PIN status.");
        }
        if (generation.current !== id) return;
        setHasPin(data.has_pin);
        if (data.locked === true) setError("PIN changes are temporarily locked. Please try again later.");
      } catch (e) {
        if (generation.current === id) setError(e instanceof Error ? e.message : "Could not load PIN settings.");
      } finally {
        if (generation.current === id) setLoading(false);
      }
    })();
    return () => { generation.current++; };
  }, [db, businessId, reload]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || loading || hasPin === null) return;
    setError(""); setNotice("");
    if (!/^[0-9]{4}$/.test(newPin)) { setError("Enter exactly four digits for your new PIN."); return; }
    if (newPin !== confirmation) { setError("Your new PIN and confirmation do not match."); return; }
    if (hasPin && !/^[0-9]{4}$/.test(currentPin)) { setError("Enter your current four-digit PIN."); return; }
    const id = generation.current;
    lock.current = true; setSaving(true);
    try {
      const { data, error: rpcError } = await db.rpc("brandsub_customer_pin_save", {
        p_business_id: businessId, p_new_pin: newPin,
        p_current_pin: hasPin ? currentPin : null,
      });
      if (generation.current !== id) return;
      if (rpcError) throw new Error(rpcError.message);
      if (data?.success !== true) throw new Error(typeof data?.message === "string" ? data.message : "PIN could not be saved.");
      if (data.business_id !== businessId || data.has_pin !== true) throw new Error("The server did not confirm your PIN settings.");
      setHasPin(true);
      setNotice(hasPin ? "Your transaction PIN has been changed." : "Your transaction PIN has been created.");
    } catch (e) {
      if (generation.current === id) setError(e instanceof Error ? e.message : "PIN could not be saved.");
    } finally {
      lock.current = false;
      if (generation.current === id) {
        setSaving(false); setCurrentPin(""); setNewPin(""); setConfirmation("");
      }
    }
  }

  if (loading) return <p role="status">Loading PIN settings…</p>;
  if (hasPin === null) return <div><p role="alert">{error}</p><button type="button" className="cd-primary" onClick={() => setReload(v => v + 1)}>Try Again</button></div>;
  return <form className="cd-fields" onSubmit={e => void submit(e)}>
    <p>{hasPin ? "Enter your current PIN and choose a new four-digit PIN." : "Create a four-digit transaction PIN for this provider account."}</p>
    {hasPin && <label>Current PIN<input type="password" inputMode="numeric" autoComplete="off" pattern="[0-9]{4}" maxLength={4} value={currentPin} onChange={e => setCurrentPin(e.target.value.replace(/[^0-9]/g, ""))} disabled={saving} required /></label>}
    <label>New PIN<input type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]{4}" maxLength={4} value={newPin} onChange={e => setNewPin(e.target.value.replace(/[^0-9]/g, ""))} disabled={saving} required /></label>
    <label>Confirm New PIN<input type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]{4}" maxLength={4} value={confirmation} onChange={e => setConfirmation(e.target.value.replace(/[^0-9]/g, ""))} disabled={saving} required /></label>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <button type="submit" className="cd-primary" disabled={saving}>{saving ? "Saving…" : hasPin ? "Change PIN" : "Create PIN"}</button>
  </form>;
}

function DataPurchase({ db, businessId, plan, phone, onRefresh, onBusy }: {
  db: SupabaseClient; businessId: string; plan: Plan | undefined; phone: string;
  onRefresh: () => void;
  onBusy: (busy: boolean) => void;
}) {
  type Attempt = { id: string; planId: string; phone: string; amount: string; name: string; network?: string };
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [status, setStatus] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { onBusy(busy); return () => onBusy(false); }, [busy, onBusy]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const key = useRef("");
  const lock = useRef(false);
  const live = useRef(true);
  const refresh = useRef(onRefresh); refresh.current = onRefresh;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const terminal = ["successful", "refunded", "failed", "rejected"].includes(status);

  function amountKobo(value: string): string {
    if (!/^(0|[1-9][0-9]{0,13})(?:\.[0-9]{1,2})?$/.test(value)) throw new Error("Invalid plan price.");
    const [whole, fraction = ""] = value.split(".");
    const amount = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
    if (amount <= 0n || amount > 9000000000000000n) throw new Error("Invalid plan price.");
    return amount.toString();
  }
  function normalize(value: string): string {
    const n = value.trim();
    if (/^0[789][0-9]{9}$/.test(n)) return n;
    if (/^\+?234[789][0-9]{9}$/.test(n)) return "0" + n.replace(/^\+/, "").slice(3);
    throw new Error("Enter a valid Nigerian phone number.");
  }
  async function check(item: Attempt) {
    const { data, error: rpcError } = await db.rpc("brandsub_customer_data_purchase_status", {
      p_business_id: businessId, p_client_request_id: item.id,
    });
    if (rpcError) throw new Error(rpcError.message);
    if (data?.success !== true || data.business_id !== businessId || data.client_request_id !== item.id || typeof data.found !== "boolean") throw new Error("Could not confirm purchase status.");
    if (!live.current) return;
    if (data.found) {
      if (data.phone_number !== item.phone || data.amount_kobo !== item.amount || !["created", "queued", "processing", "pending", "successful", "failed", "refunded", "review"].includes(data.status)) throw new Error("Purchase details require review.");
      setStatus(data.status);
      setNotice(data.status === "successful" ? "Data purchase successful." : data.status === "refunded" ? "Your payment has been refunded." : "Purchase status: " + data.status + ". This order keeps its own reference. Check its status in Purchase history.");
      refresh.current();
    } else {
      setStatus("unconfirmed");
      setNotice("No purchase record was found yet. Use the same saved request to check or retry.");
    }
  }
  useEffect(() => {
    live.current = true;
    void (async () => {
      try {
        const { data, error: authError } = await db.auth.getUser();
        if (authError || !data.user) throw new Error("Please sign in again.");
        key.current = `brandsub-data-attempt:${businessId}:${data.user.id}`;
        const saved = sessionStorage.getItem(key.current);
        if (saved) {
          const item = JSON.parse(saved) as Attempt;
          if (!uuid.test(item.id) || !uuid.test(item.planId) || typeof item.phone !== "string" || !/^0[789][0-9]{9}$/.test(item.phone) || typeof item.amount !== "string" || !/^[1-9][0-9]{0,15}$/.test(item.amount) || typeof item.name !== "string") throw new Error("Saved purchase needs investigation. Do not clear browser data or place another order yet.");
          if (!live.current) return;
          setAttempt(item); setStatus("unconfirmed"); setReady(true);
          await check(item);
        }
        if (live.current) setReady(true);
      } catch (e) {
        if (live.current) setError(e instanceof Error ? e.message : "Could not load purchase.");
      }
    })();
    return () => { live.current = false; };
  }, [db, businessId]);

  async function run(action: "prepare" | "send" | "check" | "clear") {
    if (lock.current || !ready) return;
    lock.current = true; setBusy(true); setError("");
    try {
      if (action === "clear") {
        if (!attempt) return;
        archivePurchase(key.current,attempt,"data",attempt.name,status);
        sessionStorage.removeItem(key.current); setAttempt(null); setStatus(""); setNotice(""); setPin(""); return;
      }
      if (action === "prepare") {
        if (attempt) return;
        if (!plan || !uuid.test(plan.id)) throw new Error("Select a data plan first.");
        const item = { id: crypto.randomUUID(), planId: plan.id, phone: normalize(phone), amount: amountKobo(plan.selling_price), name: plan.plan_name, network:plan.network_code };
        sessionStorage.setItem(key.current, JSON.stringify(item));
        setAttempt(item); setStatus("prepared"); setNotice("Check these details before entering your PIN."); return;
      }
      if (!attempt) return;
      if (action === "check") { await check(attempt); return; }
      if (!["prepared", "unconfirmed", "queued"].includes(status)) return;
      if (!/^[0-9]{4}$/.test(pin)) throw new Error("Enter your four-digit transaction PIN.");
      const { data, error: invokeError } = await db.functions.invoke("brandsub-data-purchase", { body: {
        business_id: businessId, plan_id: attempt.planId, phone_number: attempt.phone,
        pin, client_request_id: attempt.id, expected_amount_kobo: attempt.amount,
      }});
      if (!live.current) return;
      if (invokeError) {
        let message = "Result could not be confirmed. Check status or retry this same request.";
        if (invokeError.context instanceof Response) {
          try {
            const result = await invokeError.context.json();
            if (typeof result.message === "string") message = result.message;
            if (["purchases_disabled", "price_changed", "insufficient_balance", "pin_required", "pin_locked", "incorrect_pin", "supplier_unavailable", "service_disabled", "plan_unavailable"].includes(result.code)) {
              if (["incorrect_pin", "pin_locked"].includes(result.code)) setStatus("prepared");
              else setStatus("rejected");
            } else setStatus("unconfirmed");
          } catch { setStatus("unconfirmed"); }
        } else setStatus("unconfirmed");
        throw new Error(message);
      }
      if (data?.success !== true || data.client_request_id !== attempt.id || !uuid.test(data.purchase_id) || !["created", "queued", "processing", "pending", "successful", "failed", "refunded", "review"].includes(data.status)) {
        setStatus("unconfirmed"); throw new Error("Could not confirm result. Check the saved purchase status.");
      }
      setStatus(data.status); setNotice(data.message || "Check purchase status."); refresh.current();
    } catch (e) {
      if (live.current) setError(e instanceof Error ? e.message : "Purchase could not be confirmed.");
    } finally {
      lock.current = false;
      if (live.current) { setBusy(false); setPin(""); }
    }
  }
  return <div className="cd-fields cp-confirmation">
    {attempt ? <PurchaseReceipt status={status} amount={attempt.amount} phone={attempt.phone} description={attempt.name} network={attempt.network?.toUpperCase()} reference={attempt.id} verified={status==="successful"}/> : <div className="cp-review-intro"><h3>Review purchase</h3><strong>{plan ? money(plan.selling_price) : "Choose a plan"}</strong><p>{plan?.plan_name} · {phone}</p><p>Your wallet is charged only when you confirm with your transaction PIN.</p></div>}
    {notice && <p className="cp-notice" role="status">{notice}</p>}{error && <p className="cp-error" role="alert">{error}</p>}
    {!attempt && <button type="button" className="cd-primary" disabled={busy || !ready || !plan} onClick={() => void run("prepare")}>Review & Continue</button>}
    {attempt && !terminal && ["prepared", "unconfirmed", "queued"].includes(status) && <PurchasePin value={pin} onChange={setPin} busy={busy} onPay={()=>void run("send")} buttonLabel={status==="prepared"?"Confirm & Pay":"Retry Same Request"}/>}
    {attempt && <PurchaseActions><button type="button" className="cd-link" disabled={busy || !ready} onClick={() => void run("check")}>Check order status</button><button type="button" className="cd-link" disabled={busy} onClick={() => void run("clear")}>{status==="prepared"?"Change details":"Start new purchase"}</button></PurchaseActions>}
    {attempt && !terminal && status!=="prepared" && <p className="cp-small">This order remains in Purchase history and may still complete. A new order has a separate charge.</p>}
  </div>;
}

function DataPurchaseSheet(props: {
  db: SupabaseClient; businessId: string; plan: Plan | undefined;
  phone: string; onRefresh: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return <>
    <button type="button" className="cd-primary cp-pay-button" onClick={() => setOpen(true)}><DetailIcon name="cart"/>Review & Pay</button>
    {open && <AccountSheet title="Confirm Data Purchase" busy={busy} onClose={() => setOpen(false)}>
      <DataPurchase {...props} onBusy={setBusy}/>
    </AccountSheet>}
  </>;
}

function AirtimePurchaseSheet(props: {db: SupabaseClient; businessId: string; network: string; phone: string; amount: string; onRefresh: () => void}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return <>
    <button type="button" className="cd-primary cp-pay-button" onClick={() => setOpen(true)}><DetailIcon name="cart"/>Review & Pay</button>
    {open && <AccountSheet title="Confirm Airtime Purchase" busy={busy} onClose={() => setOpen(false)}>
      <AirtimePurchase key={props.businessId} {...props} onBusy={setBusy}/>
    </AccountSheet>}
  </>;
}

export default function BrandSubCustomerDashboard(props: Props) {
  const isLuno = props.appTheme === "lunosub";
  const isKasuwa = props.appTheme === "kasuwa";
  const [accountSheet, setAccountSheet] = useState<"profile" | "password" | "pin" | "notifications" | null>(null);
  const [sheetBusy, setSheetBusy] = useState(false);
  const notifications = useCustomerNotifications(props.customerPinDb, props.businessId, () => { if (!sheetBusy) setAccountSheet("notifications"); });
  useEffect(() => { if (accountSheet === "notifications") void notifications.refresh(0); }, [accountSheet, notifications.refresh]);
  const [profileName, setProfileName] = useState<string | null>(null);
  const customerName = profileName ?? props.customerName;
  useEffect(() => { setProfileName(null); }, [props.businessId, props.customerName]);
  const [wallet, setWallet] = useState<WalletOverview | null>(null);
  const [walletError, setWalletError] = useState("");
  const [walletBusy, setWalletBusy] = useState(true);
  const walletRequest = useRef(0);
  const walletLock = useRef(false);
  const walletLoader = useRef(props.loadWallet);
  walletLoader.current = props.loadWallet;

  const refreshWallet = useCallback(async (initialize = false) => {
    if (walletLock.current) return;
    walletLock.current = true;
    const id = ++walletRequest.current;
    setWalletBusy(true);
    setWalletError("");

    try {
      const data = await walletLoader.current(initialize);
      if (id === walletRequest.current) {
        setWallet(parseWallet(data, props.businessId));
      }
    } catch (cause) {
      if (id === walletRequest.current) setWalletError(message(cause));
    } finally {
      if (id === walletRequest.current) {
        walletLock.current = false;
        setWalletBusy(false);
      }
    }
  }, [props.businessId]);

  useEffect(() => {
    setWallet(null);
    walletLock.current = false;
    void refreshWallet(false);
    return () => {
      walletRequest.current++;
    };
  }, [refreshWallet]);

  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogError, setCatalogError] = useState("");
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const catalogLoader = useRef(props.loadCatalog);
  catalogLoader.current = props.loadCatalog;

  useEffect(() => {
    let cancelled = false;
    setCatalog(null);
    setCatalogError("");
    setCatalogLoading(true);
    void catalogLoader.current().then((value) => {
      if (!cancelled) setCatalog(parseCatalog(value, props.businessId));
    }).catch((cause: unknown) => {
      if (!cancelled) setCatalogError(message(cause));
    }).finally(() => {
      if (!cancelled) setCatalogLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [props.businessId, refresh]);

  const viewKey = `brandsub-view:${props.businessId}:${props.email}`;
  const [savedView] = useState<{ tab: Tab; service: Service | null }>(() => {
    try {
      const value = JSON.parse(sessionStorage.getItem(viewKey) ?? "null");
      if (value && ["home", "wallet", "rewards", "profile", "support"].includes(value.tab) && (value.tab !== "support" || props.appTheme === "lunosub" || props.appTheme === "kasuwa") &&
          (value.service === null || ["Data", "Airtime", "Cable TV", "Electricity"].includes(value.service))) {
        return { tab: value.tab, service: value.service };
      }
    } catch { /* Use Home if stored navigation is unavailable. */ }
    return { tab: "home", service: null };
  });
  const [tab, setTab] = useState<Tab>(savedView.tab);
  const [service, setService] = useState<Service | null>(savedView.service);
  useEffect(() => {
    try { sessionStorage.setItem(viewKey, JSON.stringify({ tab, service })); }
    catch { /* Navigation continues without storage. */ }
  }, [viewKey, tab, service]);
  const [network, setNetwork] = useState("MTN");
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [planId, setPlanId] = useState("");
  const [dataType, setDataType] = useState("all");
  const [cableProvider, setCableProvider] = useState("DSTV");
  const [smartCard, setSmartCard] = useState("");
  const [meter, setMeter] = useState("");
  const [meterType, setMeterType] = useState("prepaid");
  const [rewardTab, setRewardTab] = useState("Overview");
  const [hidden, setHidden] = useState(false);
  const [addMoneyOpen, setAddMoneyOpen] = useState(false);
  const [bannerIndex, setBannerIndex] = useState(0);
  const [failedLogo, setFailedLogo] = useState<string | null>(null);
  const [moreServicesOpen, setMoreServicesOpen] = useState(false);
  const navigationSnapshot = {tab, service, addMoneyOpen, moreServicesOpen, network, phone, amount, planId, dataType, cableProvider, smartCard, meter, meterType, rewardTab, bannerIndex};
  const viewRoute = `${tab}:${service ?? "none"}:${addMoneyOpen ? "add-money" : "closed"}:${moreServicesOpen && tab === "home" && !service ? "services" : "main"}`;
  const navigation = useCustomerViewHistory({
    route: viewRoute,
    snapshot: navigationSnapshot,
    blocked: props.busy || sheetBusy,
    root: {route:"home:none:closed:main", snapshot:{...navigationSnapshot,tab:"home" as Tab,service:null,addMoneyOpen:false,moreServicesOpen:false}},
    restore: value => {
      setTab(value.tab); setService(value.service); setAddMoneyOpen(value.addMoneyOpen); setMoreServicesOpen(value.moreServicesOpen);
      setNetwork(value.network); setPhone(value.phone); setAmount(value.amount); setPlanId(value.planId); setDataType(value.dataType);
      setCableProvider(value.cableProvider); setSmartCard(value.smartCard); setMeter(value.meter); setMeterType(value.meterType);
      setRewardTab(value.rewardTab); setBannerIndex(value.bannerIndex);
    },
  });


  const primary = color(props.primaryColor, "#2563EB");
  const secondary = color(props.secondaryColor, "#0F172A");
  const theme = {
    "--cd-brand": primary,
    "--cd-secondary": secondary,
    "--cd-on-brand": foreground(primary),
    "--cd-on-secondary": foreground(secondary),
  } as CSSProperties;

  function go(next: Tab) {
    setAddMoneyOpen(false);
    setService(null);
    setTab(next);
  }
  // "Add money" opens its own page (a history entry, so Android back returns to where it was opened).
  function openAddMoney() {
    setService(null);
    setAddMoneyOpen(true);
  }
  function open(next: Service) {
    setRefresh((value) => value + 1);
    setAddMoneyOpen(false);
    setService(next);
    setPhone("");
    setAmount("");
    setNetwork("MTN");
    setPlanId("");
    setDataType("all");
    setSmartCard(""); setMeter("");
  }

  const networkPlans = (catalog?.plans ?? []).filter(
    (p) => p.network_code.toLowerCase() === network.toLowerCase(),
  );
  const types = Array.from(new Set(networkPlans.map((p) => p.plan_type)));
  const availablePlans = networkPlans.filter(
    (p) => dataType === "all" || p.plan_type === dataType,
  );
  const selectedPlan = availablePlans.find((p) => p.id === planId);
  const serviceEnabled = (name: Service) =>
    catalog?.services.some(
      (s) => s.service_code === serviceCodes[name] && s.is_enabled,
    ) === true;

  const walletBalance = walletBusy ? "Loading…" : walletError
    ? "Unavailable" : wallet?.balance_kobo != null
      ? formatKobo(wallet.balance_kobo) : "Not set up";

  const walletNotice = wallet?.status === "frozen"
    ? "Your wallet is frozen. Please contact your provider."
    : wallet?.status === "not_created"
      ? "Set up your wallet to view its ledger balance."
      : null;

  const walletCard = (
    <>
      <section className="cd-wallet">
        <div className="cd-between">
          <span>Wallet Balance</span>
          <button type="button" onClick={() => setHidden(!hidden)} aria-pressed={hidden} aria-label={hidden ? "Show balance" : "Hide balance"}>
            <HomeIcon name="eye"/>
          </button>
        </div>
        <strong aria-live="polite">{hidden ? "••••••" : walletBalance}</strong>
        {wallet && wallet.status !== "active" && walletNotice && <p>{walletNotice}</p>}
        <div className="cd-wallet-actions">
          <button type="button" disabled={walletBusy || props.busy} onClick={openAddMoney}>
            ＋ Add Money
          </button>
          <button type="button" onClick={() => { go("wallet"); requestAnimationFrame(() => document.getElementById("cd-wallet-history")?.scrollIntoView({behavior: "auto", block: "start"})); }}><HomeIcon name="history"/> History</button>
        </div>
      </section>
    </>
  );

  const addMoneyPage = (
    <div className="cd-add-money">
      <BankFunding
        key={props.businessId}
        businessId={props.businessId}
        businessName={props.businessName}
        busy={props.busy || walletBusy}
        loadBankAccounts={props.loadBankAccounts}
        createBankAccount={props.createBankAccount}
        onRefreshBalance={() => void refreshWallet(false)}
      />
      <p className="cd-muted cd-add-money-hint">Add money by bank transfer. Your balance updates after payment confirmation.</p>
    </div>
  );
  const subPage = service !== null || addMoneyOpen;

  const history = (compact = false) => <TransactionHistory
    key={`${props.businessId}:${compact}`} businessId={props.businessId}
    loader={props.loadTransactions} compact={compact}
    refreshKey={`${walletBusy}:${wallet?.balance_kobo ?? ""}`}
  />;

  return (
    <PurchaseBrand.Provider value={{name:props.businessName,logo:props.logoUrl}}>
    <div className={`cd-root${!subPage && tab === "home" ? " cd-home-view" : ""}${subPage ? " cd-service-view" : ""}${addMoneyOpen ? " cd-add-money-view" : ""} cd-reference-view`} style={theme} data-mode={props.appearance ?? "light"} data-tab={tab} data-app-theme={props.appTheme ?? "brandsub"}>
      
      
      
      <div className="cd-shell">
        <header className={`cd-header${!subPage && tab === "home" ? " cd-header-home" : ""}`}>
          {!subPage && tab === "home" ? <>
            <button className="cd-home-avatar" onClick={() => go("profile")} aria-label="Open profile">{props.logoUrl && props.logoUrl !== failedLogo ? <img src={props.logoUrl} alt="" onError={() => setFailedLogo(props.logoUrl)}/> : customerName.slice(0, 1).toUpperCase()}</button>
            <div className="cd-home-welcome"><small>{greeting()}</small><strong>Welcome</strong></div>
            <button className="cd-home-bell" aria-label={`Open notifications, ${notifications.unread} unread`} onClick={() => setAccountSheet("notifications")}><HomeIcon name="bell"/>{notifications.unread > 0 && <span className="bn-badge">{notifications.unread > 99 ? "99+" : notifications.unread}</span>}</button>
          </> : <>
            {(subPage || tab !== "home") && <button type="button" className="cd-page-back" aria-label="Go back" onClick={() => { if (!navigation.back()) go("home"); }}>‹</button>}
            <h1>{addMoneyOpen ? "Add Money" : service ? (service === "Data" ? "Buy Data" : service === "Airtime" ? "Buy Airtime" : service) : tab === "support" ? "Support" : tab === "rewards" ? "Refer & Earn" : tab === "wallet" ? (isLuno ? "Transactions" : "Wallet") : "Profile"}</h1>
          </>}
        </header>

        <main className="cd-content">
          {walletError && <section className="cd-card" role="alert"><h2>Could not load wallet</h2><p>{walletError}</p><button disabled={walletBusy} onClick={() => void refreshWallet(false)}>Retry Wallet</button></section>}
          {service && !addMoneyOpen && <button type="button" className="cd-link" disabled={catalogLoading || sheetBusy || props.busy} onClick={() => setRefresh((value) => value + 1)}>Refresh plans and services</button>}
          {catalogLoading && !addMoneyOpen && <p role="status" className="cd-muted">Loading your provider’s services…</p>}
          {catalogError && !addMoneyOpen && <section className="cd-card" role="alert"><h2>Could not load services</h2><p>{catalogError}</p><button onClick={() => setRefresh((r) => r + 1)}>Retry</button></section>}

          {addMoneyOpen ? addMoneyPage : service ? (
            <>

              <div className="cd-service-tabs" aria-label="Bill payment services">
                {services.map((s) => <button key={s.name} aria-pressed={service === s.name} onClick={() => open(s.name)}><span aria-hidden="true">{s.icon}</span>{s.name}</button>)}
              </div>

              {!catalogLoading && !catalogError && !serviceEnabled(service) ? (
                <section className="cd-card"><h2>Service unavailable</h2><p>This service is not enabled by your provider.</p></section>
              ) : service === "Data" || service === "Airtime" ? (
                <>
                  <section className="cp-purchase">
                    <div className="cp-hero"><div><small>{props.businessName}</small><h2>{service === "Data" ? "Stay connected" : "A little top-up. All set."}</h2><p>{service === "Data" ? "Choose your network and the plan that fits." : "Recharge your number in a few simple steps."}</p></div><span aria-hidden="true"><AppIcon name={service === "Data" ? "data" : "airtime"}/></span></div>
                    <RecipientPhoneField value={phone} onChange={setPhone}/>
                    <div className="cp-section"><h2>Select network</h2><div className="cp-networks">{networks.map(n=><button type="button" key={n} aria-pressed={network===n} onClick={()=>{setNetwork(n);setPlanId("");setDataType("all");}}><span className={`cp-network-mark cp-network-${n.toLowerCase()}`}>{n==="9mobile"?"T2":n}</span><strong>{n==="9mobile"?"T2 / 9mobile":n}</strong>{network===n&&<span className="cp-selection" aria-hidden="true">✓</span>}</button>)}</div></div>
                    {service === "Data" ? <>
                      <div className="cp-section"><h2>Plan type</h2><div className="cp-types"><button type="button" aria-pressed={dataType==="all"} onClick={()=>{setDataType("all");setPlanId("");}}>All plans</button>{types.map(t=><button type="button" key={t} aria-pressed={dataType===t} onClick={()=>{setDataType(t);setPlanId("");}}>{t}</button>)}</div></div>
                      <div className="cp-section"><div className="cp-section-heading"><h2>Choose a plan</h2><span>{availablePlans.length} available</span></div><div className="cp-plans">{availablePlans.map(p=><button type="button" key={p.id} aria-pressed={selectedPlan?.id===p.id} onClick={()=>setPlanId(p.id)} aria-label={`${p.plan_name}, ${p.validity || "validity not stated"}, ${money(p.selling_price)}`}><strong>{planSize(p)}</strong><small>{p.plan_type}</small><span>{p.validity || "—"}</span><b>{money(p.selling_price)}</b>{selectedPlan?.id===p.id&&<i className="cp-selection" aria-hidden="true">✓</i>}</button>)}</div>{!catalogLoading&&!catalogError&&!availablePlans.length&&<p className="cp-empty">No plans available for this network and type. Try another selection.</p>}</div>
                    </> : <div className="cp-section cd-fields"><label>Airtime amount (₦)<input type="number" min="1" step="1" placeholder="Enter amount" value={amount} onChange={e=>setAmount(e.target.value)}/></label><div className="cp-amounts">{[100,200,500,1000,2000,5000].map(a=><button type="button" key={a} aria-pressed={amount===String(a)} onClick={()=>setAmount(String(a))}>₦{a.toLocaleString()}</button>)}</div></div>}
                    <div className="cp-wallet-line"><span>Wallet balance</span><strong>{walletBalance}</strong></div>
                    <div className="cp-pay-bar"><div><small>{service === "Data" ? selectedPlan?.plan_name || "Select a plan" : "Airtime top-up"}</small><strong>{service === "Data" ? selectedPlan ? money(selectedPlan.selling_price) : "—" : /^[1-9][0-9]{0,5}$/.test(amount.trim()) ? money(amount.trim()) : "—"}</strong></div>
                    {service === "Data" && props.customerPinDb ? <DataPurchaseSheet db={props.customerPinDb} businessId={props.businessId} plan={selectedPlan} phone={phone} onRefresh={() => { void refreshWallet(); }}/> : service === "Airtime" && props.customerPinDb ? <AirtimePurchaseSheet db={props.customerPinDb} businessId={props.businessId} network={network} phone={phone} amount={amount} onRefresh={() => { void refreshWallet(); }}/> : <button className="cd-primary" disabled>Purchases unavailable</button>}
                    </div>
                  </section>
                </>
              )  : service === "Cable TV" ? <>
                <section className="cd-card"><h2><AppIcon name="cable"/> Select Provider</h2><div className="cd-chips">{["DSTV", "GOTV", "StarTimes", "ShowMax"].map(name => <button key={name} aria-pressed={cableProvider === name} onClick={() => setCableProvider(name)}>{name}</button>)}</div></section>
                <section className="cd-card cd-fields"><h2><AppIcon name="wallet"/> Subscription Details</h2><label>Smart Card Number<input inputMode="numeric" autoComplete="off" placeholder="Enter smart card number" value={smartCard} maxLength={30} onChange={e => setSmartCard(e.target.value.replace(/[^0-9]/g, ""))}/></label><label>Select Package<select disabled><option>Packages are not available yet</option></select></label></section><p className="cd-muted">Your provider is preparing cable subscriptions.</p><button className="cd-primary" disabled>Subscribe — unavailable</button>
              </> : <>
                <section className="cd-card cd-fields"><h2><AppIcon name="electricity"/> Electricity Details</h2><label>Electricity Provider<select disabled><option>Providers are not available yet</option></select></label><label>Meter Type<select value={meterType} onChange={e => setMeterType(e.target.value)}><option value="prepaid">Prepaid</option><option value="postpaid">Postpaid</option></select></label><label>Meter Number<input inputMode="numeric" placeholder="Enter meter number" maxLength={30} value={meter} onChange={e => setMeter(e.target.value.replace(/[^0-9]/g, ""))}/></label></section><button className="cd-primary" disabled>Verify Meter Number</button><p className="cd-muted">Meter verification will open when your provider connects electricity services.</p>
              </>}
            </>
          ) : (
            <>
              
              {tab === "home" && isKasuwa && <KasuwaCustomerHome
                unreadNotifications={notifications.unread}
                businessName={props.businessName} customerName={customerName} logoUrl={props.logoUrl}
                greeting={greeting()}
                balance={walletBalance} hidden={hidden} busy={walletBusy || props.busy}
                walletMessage={wallet && wallet.status !== "active" ? walletNotice : null}
                serviceReady={name => catalogLoading || catalogError ? null : serviceEnabled(name)}
                recent={history(true)}
                onToggleBalance={() => setHidden(value => !value)} onAddMoney={openAddMoney}
                onProfile={() => go("profile")} onNotifications={() => setAccountSheet("notifications")} onHistory={() => go("wallet")}
                onService={(name, selectedNetwork) => { open(name); if (selectedNetwork) setNetwork(selectedNetwork); }}
              />}
              {tab === "home" && !isKasuwa && (isLuno ? <LunoCustomerHome
                unreadNotifications={notifications.unread}
                businessName={props.businessName} customerName={customerName} logoUrl={props.logoUrl}
                greeting={greeting()}
                balance={walletBalance} hidden={hidden} busy={walletBusy || props.busy}
                walletMessage={wallet && wallet.status !== "active" ? walletNotice : null}
                serviceReady={name => catalogLoading || catalogError ? null : serviceEnabled(name)}
                recent={history(true)}
                onToggleBalance={() => setHidden(value => !value)} onAddMoney={openAddMoney}
                onProfile={() => go("profile")} onNotifications={() => setAccountSheet("notifications")} onHistory={() => go("wallet")}
                onService={(name, selectedNetwork) => { open(name); if (selectedNetwork) setNetwork(selectedNetwork); }}
              /> : <>
                {walletCard}
                <section className="cd-announcement"><span aria-hidden="true"><AppIcon name="home"/></span><div><strong>{["Pay your bills from the comfort of your home", "Airtime and data from your provider", "Fund your wallet by bank transfer", "View your wallet activity in History"][bannerIndex]}</strong></div></section>
                <div className="cd-banner-dots" aria-label="Announcements">{[0,1,2,3].map(index => <button key={index} type="button" aria-label={`Show announcement ${index + 1}`} aria-pressed={bannerIndex === index} onClick={() => setBannerIndex(index)}/>)}</div>
                <section>
                  <div className="cd-section-title"><h2><HomeIcon name="grid"/> Quick Actions</h2></div>
                  <div className="cd-services">{services.map((s) => <button key={s.name} onClick={() => open(s.name)}><span className="cd-service-icon" aria-hidden="true">{s.icon}</span><strong>{s.name === "Data" ? "Buy Data" : s.name}</strong><small>{catalogLoading ? "Loading…" : catalogError ? "Unavailable" : serviceEnabled(s.name) ? s.detail : "Not enabled"}</small></button>)}</div>
                </section>
                <section className="cd-home-transactions"><div className="cd-section-title"><h2><HomeIcon name="receipt"/> Recent Transactions</h2><button className="cd-link" onClick={() => go("wallet")}>See All</button></div><div className="cd-home-history">{history(true)}</div></section>
              </>)}

              {tab === "support" && <CustomerProviderContact key={props.businessId} businessId={props.businessId} businessName={props.businessName} load={props.loadProviderContacts}/>}

              {tab === "wallet" && <>
                
                {!isLuno && walletCard}
                {wallet?.status === "not_created" && <section className="cd-card"><h2>Set up your wallet</h2><p>This creates your wallet account with {props.businessName}. No payment is collected.</p><button className="cd-primary" disabled={walletBusy} onClick={() => void refreshWallet(true)}>Set Up Wallet</button></section>}
                {props.customerPinDb && <CustomerPurchaseHistory db={props.customerPinDb} businessId={props.businessId}/>}
                <section id="cd-wallet-history" className="cd-card"><div className="cd-section-title"><h2>Wallet activity</h2><button className="cd-link" disabled={walletBusy} onClick={() => void refreshWallet(false)}>Refresh</button></div>{history()}</section>
              </>}

              {tab === "rewards" && <>
                
                <div className="cd-reward-tabs" aria-label="Rewards sections">{["Overview", "History", "Rewards"].map(name => <button key={name} aria-pressed={rewardTab === name} onClick={() => setRewardTab(name)}>{name}</button>)}</div>
                {rewardTab === "Overview" ? <>
                  <section className="cd-referral-card"><AppIcon name="rewards"/><h2>Your Referral Code</h2><p>Referrals are not enabled yet.</p><button disabled>Share referral link</button></section>
                  <section className="cd-card"><h2>How Referrals Work</h2>{[["Share Your Code", "When referrals open, share your personal link with friends and family."], ["Friend Registers", "Your friend registers with your provider using your link."], ["Earn Rewards", "Your provider’s published reward rules will explain eligibility and payouts."]].map(([title, text], i) => <div className="cd-referral-step" key={title}><span>{i + 1}</span><div><h3>{title}</h3><p>{text}</p></div></div>)}</section>
                </> : <section className="cd-card cd-empty"><AppIcon name="rewards"/><h2>{rewardTab === "History" ? "Referral history" : "Your rewards"}</h2><p>Your provider has not enabled the referral programme yet.</p></section>}

              </>}

              {tab === "profile" && <>
                <section className="cd-profile-identity" aria-label="Your account">
                  <span className="cd-profile-initial" aria-hidden="true">{customerName.trim().slice(0, 1).toUpperCase() || "U"}</span>
                  <div><h2>{customerName}</h2><p>{props.email}</p><span>{props.businessName}</span></div>
                </section>
                
                <section className="cd-card cd-account-menu"><h2><AppIcon name="profile"/> Account</h2>
                  <button type="button" className="cd-account-row" onClick={() => setAccountSheet("profile")}><span className="cd-account-row-icon"><DetailIcon name="edit"/></span><span><strong>Edit Profile</strong><small>Update your personal information</small></span><span aria-hidden="true">›</span></button>
                  <button type="button" className="cd-account-row" onClick={() => setAccountSheet("pin")}><span className="cd-account-row-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="5" y="10" width="14" height="12" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4M12 15v3"/></svg></span><span><strong>Transaction PIN</strong><small>Manage your transaction PIN</small></span><span aria-hidden="true">›</span></button>
                  <button type="button" className="cd-account-row" onClick={() => setAccountSheet("password")}><span className="cd-account-row-icon" aria-hidden="true"><DetailIcon name="password"/></span><span><strong>Change Password</strong><small>Update your login password</small></span><span aria-hidden="true">›</span></button>
                </section>

                {accountSheet && accountSheet !== "notifications" && <AccountSheet title={accountSheet === "profile" ? "Edit Profile" : accountSheet === "password" ? "Change Password" : "Transaction PIN"} busy={sheetBusy} onClose={() => setAccountSheet(null)}>
                  {accountSheet === "profile" && (props.loadProfile && props.saveProfile ? <ProfileEditor key={props.businessId} businessId={props.businessId} email={props.email} load={props.loadProfile} save={props.saveProfile} onSaved={setProfileName} onBusy={setSheetBusy}/> : <p>Profile editing is being connected.</p>)}
                  {accountSheet === "password" && (props.changePassword && props.requestPasswordCode ? <PasswordSettings change={props.changePassword} requestCode={props.requestPasswordCode} onBusy={setSheetBusy}/> : <p>Password settings are being connected.</p>)}
                  {accountSheet === "pin" && (props.customerPinDb ? <CustomerPinSettings key={props.businessId} db={props.customerPinDb} businessId={props.businessId} onBusy={setSheetBusy}/> : <p>PIN settings are unavailable. Please reload the app.</p>)}
                </AccountSheet>}

                <CustomerProviderContact key={props.businessId} businessId={props.businessId} businessName={props.businessName} load={props.loadProviderContacts}/>
                <section className="cd-card cd-account-menu"><h2><DetailIcon name="settings"/> Preferences</h2>
                  <button type="button" className="cd-account-row" disabled={!props.onAppearanceChange} onClick={() => props.onAppearanceChange?.((props.appearance ?? "light") === "dark" ? "light" : "dark")}>
                    <span className="cd-account-row-icon"><DetailIcon name="sun"/></span><span><strong>Dark Mode</strong><small>{props.appearance === "dark" ? "Dark theme enabled" : "Light theme enabled"}</small></span><span role="switch" aria-checked={props.appearance === "dark"} className={`cd-switch ${props.appearance === "dark" ? "is-on" : ""}`}/>
                  </button>
                  <button type="button" className="cd-account-row" role="switch" aria-label="Phone notifications" aria-checked={notifications.pushState === "on"} disabled={!notifications.native || notifications.pushBusy} onClick={() => { void (notifications.pushState === "on" ? notifications.disable() : notifications.enable()); }}><span className="cd-account-row-icon"><HomeIcon name="bell"/></span><span><strong>Notifications</strong><small>{!notifications.native ? "Phone alerts are available in the Android app" : notifications.pushBusy ? "Updating…" : notifications.pushState === "on" ? "Enabled on this phone" : "Tap to enable phone notifications"}</small></span><span className={`cd-switch ${notifications.pushState === "on" ? "is-on" : ""}`} aria-hidden="true"/></button>
                  {notifications.pushError && <p className="cd-muted" role="alert">{notifications.pushError}</p>}
                  <button type="button" className="cd-account-row" disabled={!props.biometric?.native || props.biometric.busy} onClick={() => { void props.biometric?.toggle(); }}>
                    <span className="cd-account-row-icon"><DetailIcon name="fingerprint"/></span><span><strong>Fingerprint Lock</strong><small>{!props.biometric?.native ? "Available in the Android app" : props.biometric.busy ? "Confirm your fingerprint…" : props.biometric.enabled ? "App lock enabled on this phone" : "Protect your account when reopening the app"}</small></span><span role="switch" aria-checked={props.biometric?.enabled ?? false} className={`cd-switch ${props.biometric?.enabled ? "is-on" : ""}`}/>
                  </button>
                  {props.biometric?.error && <p className="cd-muted" role="alert">{props.biometric.error}</p>}
                </section>
                <button className="cd-logout" disabled={props.busy} onClick={() => void props.onLogout()}><DetailIcon name="logout"/>{props.busy ? "Signing out…" : "Logout"}</button>
              </>}
            </>
          )}
        </main>

        {accountSheet === "notifications" && <AccountSheet title="Notifications" notification busy={false} onClose={() => setAccountSheet(null)}><CustomerNotificationInbox inbox={notifications}/></AccountSheet>}

        <nav className="cd-bottom" aria-label="Customer navigation">
          {(isLuno ? [
            {id:"home" as const,label:"Home"}, {id:"wallet" as const,label:"Transactions"},
            {id:"support" as const,label:"Support"}, {id:"profile" as const,label:"Profile"},
          ] : isKasuwa ? [
            {id:"home" as const,label:"Home"}, {id:"wallet" as const,label:"Wallet"},
            {id:"support" as const,label:"Support"}, {id:"profile" as const,label:"Profile"},
          ] : [
            {id:"home" as const,label:"Home"}, {id:"wallet" as const,label:"Wallet"},
            {id:"rewards" as const,label:"Rewards"}, {id:"profile" as const,label:"Profile"},
          ]).map(t => <button key={t.id} type="button" aria-current={!subPage && tab === t.id ? "page" : undefined} onClick={() => go(t.id)}><span aria-hidden="true">{t.id === "support" ? <DetailIcon name="support"/> : isLuno && t.id === "wallet" ? <HomeIcon name="receipt"/> : <AppIcon name={t.id}/>}</span>{t.label}</button>)}
        </nav>
      </div>
    </div>
    </PurchaseBrand.Provider>
  );
}
// END OF FILE
