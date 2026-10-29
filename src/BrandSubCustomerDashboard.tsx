import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode, FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
// Dashboard styles are embedded below to keep this layout and its styles together.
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

type Tab = "home" | "wallet" | "rewards" | "profile";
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

function BankFunding(props: {
  businessId: string;
  businessName: string;
  busy: boolean;
  loadBankAccounts: () => Promise<unknown>;
  createBankAccount: (bank: Bank) => Promise<unknown>;
  onRefreshBalance: () => void;
}) {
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

    void loadRef.current().then((value) => {
      if (
        !record(value) ||
        value.business_id !== props.businessId ||
        !Array.isArray(value.accounts)
      ) {
        throw new Error("Bank accounts verification failed.");
      }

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
        if (active.length) setSelectedBank(active[0].bank_code);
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
    if (lock.current || loading || loadError) return;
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
      <h2>Add Money by Bank Transfer</h2>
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
          value={selectedBank}
          disabled={loading || creating}
          onChange={(event) => {
            setSelectedBank(event.target.value as Bank);
            setError("");
            setNotice("");
          }}
        >
          <option value="9PSB">9PSB</option>
          <option value="SAFEHAVEN">Safehaven</option>
          <option value="PROVIDUS">Providus</option>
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
    <div className="cd-section-title"><h2>{compact ? "Latest transactions" : "Transaction History"}</h2><button className="cd-link" disabled={loading} onClick={() => setRetry(v => v + 1)}>Refresh</button></div>
    {loading ? <p role="status">Loading transactions…</p> : error ? <p role="alert">{error}</p> : items.length === 0 ? <div className="cd-empty"><AppIcon name="wallet"/><h3>{offset ? "No more transactions" : "No transactions yet"}</h3><p>Your completed wallet activity will appear here.</p></div> : items.map(item => <div className="cd-transaction" key={item.id}>
      <button className="cd-transaction-button" aria-expanded={selected === item.id} onClick={() => setSelected(selected === item.id ? null : item.id)}>
        <span className="cd-transaction-icon"><AppIcon name={item.operation === "purchase" ? "airtime" : "wallet"}/></span>
        <span className="cd-transaction-description"><strong>{item.operation === "funding" ? "Wallet funding" : item.operation === "refund" ? "Refund" : "Purchase"}</strong><small>{new Date(item.created_at).toLocaleString("en-NG", {timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short"})}</small></span>
        <strong className={item.operation === "purchase" ? "" : "cd-credit"}>{BigInt(item.amount_kobo) > 0n ? "+" : ""}{formatKobo(item.amount_kobo)}</strong>
      </button>
      {selected === item.id && <dl className="cd-details cd-receipt"><div><dt>Status</dt><dd>Posted to wallet</dd></div><div><dt>Reference</dt><dd>{item.reference}</dd></div><div><dt>Source</dt><dd>{item.source}</dd></div>{item.gross_kobo !== null && <div><dt>Amount received</dt><dd>{formatKobo(item.gross_kobo)}</dd></div>}{item.fee_kobo !== null && <div><dt>Funding fee</dt><dd>{formatKobo(item.fee_kobo)}</dd></div>}<div><dt>Wallet change</dt><dd>{formatKobo(item.amount_kobo)}</dd></div></dl>}
    </div>)}
    {!compact && <div className="cd-pagination"><button disabled={loading || offset === 0} onClick={() => setOffset(v => Math.max(0, v - limit))}>Previous</button><span>Page {Math.floor(offset / limit) + 1}</span><button disabled={loading || !more} onClick={() => setOffset(v => v + limit)}>Next</button></div>}
  </div>;
}

type CustomerProfile = { business_id: string; display_name: string; phone_number: string | null; username: string | null; updated_at: string };
function parseProfile(value: unknown, businessId: string): CustomerProfile {
  if (!record(value) || value.business_id !== businessId || typeof value.display_name !== "string" || !value.display_name.trim() || (value.phone_number !== null && typeof value.phone_number !== "string") || (value.username !== null && typeof value.username !== "string") || typeof value.updated_at !== "string") throw new Error("Invalid profile response.");
  return value as CustomerProfile;
}
function ProfileEditor({businessId, load, save, onSaved, onBusy}: {
  businessId: string; load: NonNullable<Props["loadProfile"]>; save: NonNullable<Props["saveProfile"]>;
  onSaved: (name: string) => void; onBusy: (busy: boolean) => void;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [username, setUsername] = useState<string | null>(null);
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
      callbacks.current.onSaved(profile.display_name);
    }).catch((cause: unknown) => { if (generation.current === id) setError(message(cause)); })
      .finally(() => { if (generation.current === id) setLoading(false); });
    return () => { generation.current++; };
  }, [businessId, retry]);
  async function submit() {
    if (lock.current || !ready || loading) return;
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
      callbacks.current.onSaved(profile.display_name);
      setNotice("Your profile has been updated.");
    } catch (cause) {
      if (generation.current === id) setError(message(cause));
    } finally {
      lock.current = false;
      if (generation.current === id) setSaving(false);
    }
  }
  return <section className="cd-card"><h2>Edit Profile</h2>
    {loading && <p role="status">Loading your profile…</p>}
    {ready && <form className="cd-fields" onSubmit={event => { event.preventDefault(); void submit(); }}>
      {username && <p>Username: {username}</p>}
      <label>Full Name<input autoComplete="name" required minLength={2} maxLength={100} value={name} disabled={saving} onChange={event => {setName(event.target.value);setNotice("");}}/></label>
      <label>Phone Number<input type="tel" autoComplete="tel" required maxLength={40} placeholder="08012345678" value={phone} disabled={saving} onChange={event => {setPhone(event.target.value);setNotice("");}}/></label>
      <p className="cd-muted">Your existing bank account name stays the same.</p>
      <button className="cd-primary" disabled={saving || loading} type="submit">{saving ? "Saving…" : "Save Changes"}</button>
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
  const [needsCode, setNeedsCode] = useState(false);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => { onBusy(busy); return () => onBusy(false); }, [busy, onBusy]);
  const [sent, setSent] = useState(false);
  const lock = useRef(false);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  async function submit() {
    if (lock.current) return;
    setError(""); setNotice("");
    if (password.length < 8 || password.length > 128) { setError("Use a password between 8 and 128 characters."); return; }
    if (password !== confirmation) { setError("The passwords do not match."); return; }
    if (needsCode && !nonce.trim()) { setError("Request a verification code and enter it below."); return; }
    lock.current = true; setBusy(true);
    try {
      const result = await change(password, needsCode ? nonce.trim() : undefined);
      if (!mounted.current) return;
      if (result.reauthenticationRequired) { setNeedsCode(true); setNotice("Verification is required. Request a code below, then submit again."); }
      else { setPassword(""); setConfirmation(""); setNonce(""); setNeedsCode(false); setSent(false); setShow(false); setNotice("Your password has been changed. Use the new password next time you sign in."); }
    } catch (cause) { if (mounted.current) setError(message(cause)); }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  }
  async function sendCode() {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try { await requestCode(); if (mounted.current) { setSent(true); setNotice("Check your registered email or phone for the verification code."); } }
    catch(cause) { if (mounted.current) setError(message(cause)); }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  }
  return <section className="cd-card"><h2>Change Password</h2><p>This changes the password for your sign-in account wherever you use it.</p>
    <form className="cd-fields" onSubmit={event => { event.preventDefault(); void submit(); }}>
      <label>New Password<input type={show ? "text" : "password"} autoComplete="new-password" required minLength={8} maxLength={128} value={password} disabled={busy} onChange={event => {setPassword(event.target.value);setNotice("");}}/></label>
      <label>Confirm New Password<input type={show ? "text" : "password"} autoComplete="new-password" required minLength={8} maxLength={128} value={confirmation} disabled={busy} onChange={event => {setConfirmation(event.target.value);setNotice("");}}/></label>
      <button type="button" className="cd-link" aria-pressed={show} disabled={busy} onClick={() => setShow(v => !v)}>{show ? "Hide passwords" : "Show passwords"}</button>
      {needsCode && <><button className="cd-link" type="button" disabled={busy} onClick={() => void sendCode()}>{sent ? "Resend verification code" : "Send verification code"}</button><label>Verification Code<input autoComplete="one-time-code" inputMode="numeric" maxLength={20} required value={nonce} disabled={busy} onChange={event => setNonce(event.target.value)}/></label></>}
      <button type="submit" className="cd-primary" disabled={busy}>{busy ? "Please wait…" : "Update Password"}</button>
    </form>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
  </section>;
}

function AccountSheet({title, busy, onClose, children}: {
  title: string; busy: boolean; onClose: () => void; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    element.showModal();
    return () => { element.close(); document.body.style.overflow = overflow; };
  }, []);
  return <dialog ref={dialog} className="cd-account-sheet" aria-labelledby="cd-sheet-title" aria-busy={busy}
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
  type Attempt = { id: string; planId: string; phone: string; amount: string; name: string };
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
      setNotice(data.status === "successful" ? "Data purchase successful." : data.status === "refunded" ? "Your payment has been refunded." : "Purchase status: " + data.status + ". Do not submit another purchase for this attempt.");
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
        if (!terminal) return;
        sessionStorage.removeItem(key.current); setAttempt(null); setStatus(""); setNotice(""); setPin(""); return;
      }
      if (action === "prepare") {
        if (attempt) return;
        if (!plan || !uuid.test(plan.id)) throw new Error("Select a data plan first.");
        const item = { id: crypto.randomUUID(), planId: plan.id, phone: normalize(phone), amount: amountKobo(plan.selling_price), name: plan.plan_name };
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
            if (["purchases_disabled", "price_changed", "insufficient_balance", "pin_required", "pin_locked", "incorrect_pin"].includes(result.code)) {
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
  return <div className="cd-fields" style={{marginTop:16}}>
    {attempt && <dl className="cd-details"><div><dt>Confirm plan</dt><dd>{attempt.name}</dd></div><div><dt>Recipient</dt><dd>{attempt.phone}</dd></div><div><dt>Total</dt><dd>{formatKobo(attempt.amount)}</dd></div><div><dt>Status</dt><dd>{status}</dd></div></dl>}
    {notice && <p role="status">{notice}</p>}{error && <p role="alert">{error}</p>}
    {!attempt && <button type="button" className="cd-primary" disabled={busy || !ready || !plan} onClick={() => void run("prepare")}>Continue to PIN</button>}
    {attempt && !terminal && ["prepared", "unconfirmed", "queued"].includes(status) && <><label>Transaction PIN<input type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={pin} onChange={e => setPin(e.target.value.replace(/[^0-9]/g, ""))} disabled={busy}/></label><button type="button" className="cd-primary" disabled={busy || pin.length !== 4} onClick={() => void run("send")}>{busy ? "Please wait…" : status === "prepared" ? "Confirm Purchase" : "Retry Same Request"}</button></>}
    {attempt && <button type="button" className="cd-link" disabled={busy || !ready} onClick={() => void run("check")}>Check Purchase Status</button>}
    {attempt && terminal && <button type="button" className="cd-primary" disabled={busy} onClick={() => void run("clear")}>Start New Purchase</button>}
  </div>;
}

function DataPurchaseSheet(props: {
  db: SupabaseClient; businessId: string; plan: Plan | undefined;
  phone: string; onRefresh: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return <>
    <button type="button" className="cd-primary" onClick={() => setOpen(true)}>Complete Purchase</button>
    {open && <AccountSheet title="Confirm Data Purchase" busy={busy} onClose={() => setOpen(false)}>
      <DataPurchase {...props} onBusy={setBusy}/>
    </AccountSheet>}
  </>;
}

export default function BrandSubCustomerDashboard(props: Props) {
  const [accountSheet, setAccountSheet] = useState<"profile" | "password" | "pin" | "notifications" | null>(null);
  const [sheetBusy, setSheetBusy] = useState(false);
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
      if (value && ["home", "wallet", "rewards", "profile"].includes(value.tab) &&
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
  const [fundingOpen, setFundingOpen] = useState(false);
  const [bannerIndex, setBannerIndex] = useState(1);
  const [failedLogo, setFailedLogo] = useState<string | null>(null);

  const primary = color(props.primaryColor, "#2563EB");
  const secondary = color(props.secondaryColor, "#0F172A");
  const theme = {
    "--cd-brand": primary,
    "--cd-secondary": secondary,
    "--cd-on-brand": foreground(primary),
    "--cd-on-secondary": foreground(secondary),
  } as CSSProperties;

  function go(next: Tab) {
    setService(null);
    setTab(next);
  }
  function open(next: Service) {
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
      : "Add money by bank transfer. Your balance updates after payment confirmation.";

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
        {wallet && wallet.status !== "active" && <p>{walletNotice}</p>}
        <div className="cd-wallet-actions">
          <button type="button" disabled={walletBusy || props.busy} aria-expanded={fundingOpen} onClick={() => setFundingOpen((value) => !value)}>
            {fundingOpen ? "Close Funding" : "＋ Add Money"}
          </button>
          <button type="button" onClick={() => { go("wallet"); requestAnimationFrame(() => document.getElementById("cd-wallet-history")?.scrollIntoView({behavior: "auto", block: "start"})); }}><HomeIcon name="history"/> History</button>
        </div>
      </section>
      {fundingOpen && (
        <BankFunding
          key={props.businessId}
          businessId={props.businessId}
          businessName={props.businessName}
          busy={props.busy || walletBusy}
          loadBankAccounts={props.loadBankAccounts}
          createBankAccount={props.createBankAccount}
          onRefreshBalance={() => void refreshWallet(false)}
        />
      )}
    </>
  );

  const history = (compact = false) => <TransactionHistory
    key={`${props.businessId}:${compact}`} businessId={props.businessId}
    loader={props.loadTransactions} compact={compact}
    refreshKey={`${walletBusy}:${wallet?.balance_kobo ?? ""}`}
  />;

  return (
    <div className={`cd-root${!service && tab === "home" ? " cd-home-view" : ""}${service ? " cd-service-view" : ""} cd-reference-view`} style={theme} data-mode={props.appearance ?? "light"}>
      <style>{"@font-face{font-family:Outfit;src:url(data:font/ttf;base64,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AAcAAgAFAAsABgAKAAwAEQAdABgAGgAbAC0AKQAqACsAFAA9AEMAQABBAEcAQgFJAEYAXgBaAFwAXQBrAEoAyAB5AHQAdwB9AHgAfAB+AIMAjwCKAIwAjQCeAJsAnACdAIYAsAC2ALMAtAC6ALUBSgC5ANEAzQDPANAA3gC9AOAACAB6AAMAdQAJAHsADwCBABIAhAAQAIIAFQCHABYAiAAeAJAAHACOAB8AkQAZAIsAIgCUACQAlgAjAJUAJgCYAC4AoAAvAKEALACaACgAnwAyAKUANACnADYAqQA1AKgANwCqADoArQA8AK8AOwCuAD4AsQBFALgARAC3AEgAuwBNAMAATwDCAE4AwQBRAMQAUwDGAFIAxQBXAMoAYADTAFsAzgBiANUAXwDSAGEA1ABmANkAbADfAG0AcADjAHIA5QBxAOQABAB2AFQAxwBYAMsBcwFtAXQBeAF1AXABXgFfAWIBZgFnAWQBXQFcAWUBYAFjAGgA2wBlANgAZwDaAG4A4QEsAS0BKAEqASsBKQFaAVQBVgFYAVsBVQFXAVkCpQBDAtkADwLZAA8C2QAPAtkADwLZAA8C2QAPAtkADwLZAA8C2QAPAtkADwLZAA8D4gAPAoEARAKxACACsQAgArEAIAKxACACsQAgAvIARAMGABUC8gBEAwwAAAJnAEQCZwBEAmcARAJnAEQCZwBEAmcARAJnAEQCZwBEAmcARAJOAEQDEQAgAxEAIAMRACADEQAgAtoARALaAAABJQBEArIARAElABkBJf/UASX/0gElAEABJQAHASX/3AElAAQCFAAOAsEARALBAEQCMQBEAjEARAIxAEQCMQBEAmEANgNaAEQC4gBEAuIARALiAEQC4gBEAuIARALiAEQDJgAgAyYAIAMmACADJgAgAyYAIAMmACADJgAgAyYAGwMmACAEiAAgAnQARAJ0AEQDMwAgAowARAKMAEQCjABEAowARAJHABACRwAQAkcAEAJHABACRwAQAuQARAJ/ABQCfwAUAn8AFAK+ADkCvgA5Ar4AOQK+ADkCvgA5Ar4AOQK+ADkCvgA5Ar4AOQK+ADkCyQAQA+oAEQPqABED6gARA+oAEQPqABECywAPAq8ADQKvAA0CrwANAq8ADQKvAA0CYAAeAmAAHgJgAB4CYAAeAlMAGAJTABgCUwAYAlMAGAJTABgCUwAYAlMAGAJTABgCUwAYAlMAGAJTABgDpwAYAlMANgHwABYB8AAWAfAAFgHwABYB8AAWAlMAGAI9ABkDMAAYAlgAGAIkABYCJAAWAiQAFgIkABYCJAAWAiQAFgIkABYCJAAWAiQAFgG0AAkCSAAWAkgAFgJIABYCSAAWAjwANgI8AAABBQAwAQUANgEFAAkBBf/EAQX/wgEF//cCFgAwAQX/zAEF//IBEf9/ARH/fwIiADYCIgA2AQUANgEFADYB4gA2AQUADwGAADYDaQA2AjwANgI8ADYCPAA2AjwANgI8ADYCPAA2AkAAFgJAABYCQAAWAkAAFgJAABYCQAAWAkAAFgJAABACQAAWA6cAFgJTADYCUwA2AlMAGAG8ADYBvAA2AbwAJwG8AA8BygAJAcoACQHKAAkBygAJAcoACQJQADYBjwANAhYADQGPAA0CGwAqAhsAKgIbACoCGwAqAhsAKgIbACoCGwAqAhsAKgIbACoCGwAqAhkAAQMRAAUDEQAFAxEABQMRAAUDEQAFAhgABQIWAAQCFgAEAhYABAIWAAQCFgAEAeEAFwHhABcB4QAXAeEAFwLoAAkCfwAJAoAACQJ3AAkJiAAWDyUAFg6NABYCwwANAWkADQFdAAsCmgAgAXoAFAI0ABcCLwAQAmEAFQIwAAwCPQAZAg8AFAIyAB0CPQAZAk4ABQJOAEoCTgAgAk4AGgJOAA8CTgAXAk4AHwJOACQCTgAnAk4AHwK0ABMCtAATArcAEwKyABMBCgAUAVQAFQFOABABWgAVAlgAAAC+AAAAvgAAASwAOwEbADYBIgA2ARgAMgNIADsBHgAyAR8ANQHzABcB6AAiALYAAAFfADYB6gAgApYAIwGAAAMBgAADAc4ANgI4ADYDYwA2AfkAAAE2ACABNgAPAVYAEgFWABsBXQBBAV0AIAEbADYB/QA2AecAIQHnACsBBQAhAQUAKwH+ABgB/gAXASMAGAEjABcByAA1APoAMwNGABIC9AAmArMAJwLOACcCGgApAysALQIiADMC3QAYAYwAHgEsAFEBLABRAskAGAIEAB8CWQA0AlsAJALK//0CdQA3AqAALgGAAAMCMwAxAjMAMQIzADACMwAxAjMAMQIzADACMwAwAjMAMQIzACACMwAxAdIAIgJRAFECrQAhApIARAKSAEQCkgASApIARAKSAEQCkgBEApIAEgKSAEQAAAA3AAAAWgAAACgAAAAoAAAAKAAAAE8AAAAoAAAAKAAAACgAAAAoAAAAKAAAACgAAAAaAAAAGwAAABQAAAAoAe8ANwFZAFoBQwAoAUMAKAIEACgBzAAoAcwAKAHMACgBVgAoAfQAKAHQACgBMAAUAUcAKAEOACADDAAAAgQAHwJbACQAAgAAAAAAAP+cADIAAAAAAAAAAAAAAAAAAAAAAAAAAAF9AAAAJADJAQIBAwDHAGIArQEEAQUAYwCuAJAAJQAmAP0A/wBkAQYAJwDpAQcBCAAoAGUBCQDIAMoBCgDLAQsBDAApACoA+AENAQ4AKwEPACwBEADMAM0AzgD6AM8BEQESAC0ALgETAC8BFAEVARYA4gAwADEBFwEYARkAZgEaADIA0ADRAGcA0wEbARwAkQCvALAAMwDtADQANQEdAR4BHwA2ASAA5AD7ASEBIgA3ASMBJAA4ANQBJQDVAGgA1gEmAScBKAEpADkAOgEqASsBLAEtADsAPADrAS4AuwEvAD0BMADmATEARABpATIBMwBrAGwAagE0ATUAbgBtAKAARQBGAP4BAABvATYARwDqATcBAQBIAHABOAByAHMBOQBxAToBOwBJAEoA+QE8AT0ASwE+AEwA1wB0AHYAdwB1AT8BQAFBAE0BQgBOAUMATwFEAUUBRgDjAFAAUQFHAUgBSQB4AUoAUgB5AHsAfAB6AUsBTAChAH0AsQBTAO4AVABVAU0BTgFPAFYBUADlAPwBUQCJAFcBUgFTAFgAfgFUAIAAgQB/AVUBVgFXAVgAWQBaAVkBWgFbAVwAWwBcAOwBXQC6AV4AXQFfAOcBYAFhAWIAwADBAWMBZAFlAWYAnQCeABMAFAAVABYAFwAYABkAGgAbABwBZwFoAWkBagFrAWwBbQFuAW8BcAC8APQA9QD2AXEBcgFzAXQBdQADAXYAEQAPAB0AHgCrAAQAowAiAKIAwwCHAA0ABgASAD8AEACyALMAQgALAAwAXgBgAD4AQADEAMUAtAC1ALYAtwCpAKoAvgC/AAUACgF3ACMACQCIAIYAiwCKAIwAgwBfAOgBeACEAL0ABwF5AIUAlgF6AA4A7wDwALgAIAAhAB8AkwBhAKQAQQF7AAgBfAF9AX4BfwGAAYEBggGDAYQBhQGGAYcBiAGJAYoBiwGMAY0BjgGPAZABkQGSAZMAjgDcAEMAjQDfANgA4QDbAN0A2QDaAN4A4AGUAZUBlgGXBkFicmV2ZQd1bmkwMUNEB0FtYWNyb24HQW9nb25lawpDZG90YWNjZW50BkRjYXJvbgZEY3JvYXQGRWNhcm9uCkVkb3RhY2NlbnQHRW1hY3JvbgdFb2dvbmVrB3VuaTAxMjIKR2RvdGFjY2VudARIYmFyAklKB0ltYWNyb24HSW9nb25lawd1bmkwMTM2BkxhY3V0ZQZMY2Fyb24HdW5pMDEzQgZOYWN1dGUGTmNhcm9uB3VuaTAxNDUDRW5nDU9odW5nYXJ1bWxhdXQHT21hY3JvbgZSYWN1dGUGUmNhcm9uB3VuaTAxNTYGU2FjdXRlB3VuaTAyMTgHdW5pMUU5RQZUY2Fyb24HdW5pMDIxQQZVYnJldmUNVWh1bmdhcnVtbGF1dAdVbWFjcm9uB1VvZ29uZWsFVXJpbmcGV2FjdXRlC1djaXJjdW1mbGV4CVdkaWVyZXNpcwZXZ3JhdmULWWNpcmN1bWZsZXgGWWdyYXZlBlphY3V0ZQpaZG90YWNjZW50BmFicmV2ZQd1bmkwMUNFB2FtYWNyb24HYW9nb25lawpjZG90YWNjZW50BmRjYXJvbgZlY2Fyb24KZWRvdGFjY2VudAdlbWFjcm9uB2VvZ29uZWsHdW5pMDEyMwpnZG90YWNjZW50BGhiYXICaWoHaW1hY3Jvbgdpb2dvbmVrB3VuaTAyMzcHdW5pMDEzNwZsYWN1dGUGbGNhcm9uB3VuaTAxM0MGbmFjdXRlBm5jYXJvbgd1bmkwMTQ2A2VuZw1vaHVuZ2FydW1sYXV0B29tYWNyb24GcmFjdXRlBnJjYXJvbgd1bmkwMTU3BnNhY3V0ZQd1bmkwMjE5BnRjYXJvbgd1bmkwMjFCBnVicmV2ZQ11aHVuZ2FydW1sYXV0B3VtYWNyb24HdW9nb25lawV1cmluZwZ3YWN1dGULd2NpcmN1bWZsZXgJd2RpZXJlc2lzBndncmF2ZQt5Y2lyY3VtZmxleAZ5Z3JhdmUGemFjdXRlCnpkb3RhY2NlbnQDZl9mA2ZfagtvX3VfdF9mX2lfdBFvX3VfdF9mX2lfdF90X2VfZBFvX3VfdF9mX2lfdF90X2VfcgN0X3QHemVyby50ZgZvbmUudGYGdHdvLnRmCHRocmVlLnRmB2ZvdXIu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/+kAd//pAHj/6QB5/+kAev/pAHv/6QB8/+kAff/pAH7/6QCA/+kAgf/pAIL/6QCD/+kAhP/pAIX/6QCH/+kAiP/pAIn/6QCK/+kAi//pAIz/6QCN/+kAjv/pAI//6QCQ/+kAkf/pAJL/4QCT/+kAlP/pAJX/6QCW/+kAsv/pALP/6QC0/+kAtf/pALb/6QC3/+kAuP/pALn/6QC6/+kAu//pAL7/6QDD/+kAyf/hAMr/4QDL/+EAzP/yAM3/8gDO//IAz//yAND/8gDR//IA0v/yANP/8gDU//IA1f/yANb/ywDX/+AA3f/LAN7/ywDf/8sA4P/LAOH/ywDm/+EA5//hAOj/4QDp/+EA6v/yAOv/8gDs//IBDf/aATX/6QE9/9oBev/aAAsAMP+YAFD/5ADD/9wA1wAAANwAAADw/+IA9P/GAPb/1AD3AB0A+P/wAPkAAQAFADD/hABQ/+AAaf/uAMP/ygDi/9oAAgAw/4kAw//cABUADv/0AA//9AAQ//QAEf/0ABL/9AAh//QAIv/0ACP/9AAk//QAP//0AED/9ABB//QAQv/0AEP/9ABE//QARf/0AEb/9ABH//QASP/0AEv/9ACiAFIAAQCiAGIAHQAO//QAD//0ABD/9AAR//QAEv/0ACH/9AAi//QAI//0ACT/9AAw//AAP//0AED/9ABB//QAQv/0AEP/9ABE//QARf/0AEb/9ABH//QASP/0AEv/9ACiAGIA1v/cANf/5ADd/9wA3v/cAN//3ADg/9wA4f/cAG8AAf/jAAL/4wAD/+MABP/jAAX/4wAG/+MAB//jAAj/4wAJ/+MACv/jAAv/4wAM/+MADgARAA8AEQAQABEAEQARABIAEQAhABEAIgARACMAEQAkABEAMP/TAD8AEQBAABEAQQARAEIAEQBDABEARAARAEUAEQBGABEARwARAEgAEQBLABEAUP/sAFb/wABX/8AAWP/AAGP/xABk/84Aaf/PAGr/swBr/7MAbP+zAG3/swBu/7MAb//yAHMAFQB0ABUAdQAVAHYAFQB3ABUAeAAVAHkAFQB6ABUAewAVAHwAFQB9ABUAfgAVAIAAFQCBABUAggAVAIMAFQCEABUAhQAVAIcAFQCIABUAiQAVAIoAFQCLABUAjAAVAI0AFQCOABUAjwAVAJAAFQCRABUAkv/0AJMAFQCUABUAlQAVAJYAFQCyABUAswAVALQAFQC1ABUAtgAVALcAFQC4ABUAuQAVALoAFQC7ABUAvgAVAMn/9ADK//QAy//0ANb/6wDc/+gA3f/rAN7/6wDf/+sA4P/rAOH/6wDi//AA5v/0AOf/9ADo//QA6f/0APH/1ADy/+0A8//VAPf/vwE1ABUApwAB/8YAAv/GAAP/xgAE/8YABf/GAAb/xgAH/8YACP/GAAn/xgAK/8YAC//GAAz/xgANABQADv/sAA//7AAQ/+wAEf/sABL/7AATABQAFAAUABUAFAAWABQAFwAUABgAFAAZABQAGgAUABsAFAAcABQAHQAUAB4AFAAfABQAIAAUACH/7AAi/+wAI//sACT/7AAlABQAJwAUACkAFAAqABQAKwAUACwAFAAtABQALgAUAC8AFAAw/7IAMQAUADIAFAAzABQANAAUADUAFAA2ABQANwAUADgAFAA5ABQAOgAUADsAFAA8ABQAPQAUAD4AFAA//+wAQP/sAEH/7ABC/+wAQ//sAET/7ABF/+wARv/sAEf/7ABI/+wASQAUAEoAFABL/+wATAAUAE0AFABOABQATwAUAHP/1wB0/9cAdf/XAHb/1wB3/9cAeP/XAHn/1wB6/9cAe//XAHz/1wB9/9cAfv/XAID/1wCB/9cAgv/XAIP/1wCE/9cAhf/XAIf/1wCI/9cAif/XAIr/1wCL/9cAjP/XAI3/1wCO/9cAj//XAJD/1wCR/9cAkv/3AJP/1wCU/9cAlf/XAJb/1wCr/+EArP/hAK3/4QCu/+EAr//hALD/4QCx/+EAsv/XALP/1wC0/9cAtf/XALb/1wC3/9cAuP/XALn/1wC6/9cAu//XALz/4QC9/+EAvv/XAL//4QDA/+EAwf/hAML/4QDD/9gAyf/3AMr/9wDL//cAzP/oAM3/6ADO/+gAz//oAND/6ADR/+gA0v/oANP/6ADU/+gA1f/oANb/4gDX/+IA3f/iAN7/4gDf/+IA4P/iAOH/4gDi/+QA5v/3AOf/9wDo//cA6f/3AOr/6ADr/+gA7P/oATX/1wE9ABQBegAUAGMAAf/qAAL/6gAD/+oABP/qAAX/6gAG/+oAB//qAAj/6gAJ/+oACv/qAAv/6gAM/+oADv/qAA//6gAQ/+oAEf/qABL/6gAh/+oAIv/qACP/6gAk/+oAMP/iAD//6gBA/+oAQf/qAEL/6gBD/+oARP/qAEX/6gBG/+oAR//qAEj/6gBL/+oAVv+pAFf/qQBY/6kAWf/0AFr/9ABb//QAXP/0AF3/9ABe//QAX//0AGD/9ABh//QAYv/0AGP/ygBk/9MAav+tAGv/rQBs/60Abf+tAG7/rQBz//gAdP/4AHX/+AB2//gAd//4AHj/+AB5//gAev/4AHv/+AB8//gAff/4AH7/+ACA//gAgf/4AIL/+ACD//gAhP/4AIX/+ACH//gAiP/4AIn/+ACK//gAi//4AIz/+ACN//gAjv/4AI//+ACQ//gAkf/4AJP/+ACU//gAlf/4AJb/+ACiADcAsv/4ALP/+AC0//gAtf/4ALb/+AC3//gAuP/4ALn/+AC6//gAu//4AL7/+AE1//gACwBW/+QAV//kAFj/5ABj/+4AZP/uAGr/3ABr/9wAbP/cAG3/3ABu/9wAogBZAAsAY/+6AGT/0ACiACQA1//mAPD/7QDx/7kA9P/uAPb/7wD3/8wA+f/WARr/vAAVAAH/5AAC/+QAA//kAAT/5AAF/+QABv/kAAf/5AAI/+QACf/kAAr/5AAL/+QADP/kADD/5ABW//AAV//wAFj/8ABq/+QAa//kAGz/5ABt/+QAbv/kAAsA8f/9APL//ADz//wA9P/zAPb/7AD3/+4A+P/5AQ//xgEQ/8YBMgABATMAAQAHAPH/9ADy//wA8//0APf/8AD5//sBMv/wATP/8AAPAPD/9ADy//wA8//zAPT/4AD2/+QA9//1APj/8wD5//UBD//EARD/xAEe/9gBMgAcATMAHAFA/+4Be//uAAYA8f/xAPP/9gD3/+kA+f/zATL/0gEz/9IAAwD3/+gBD//vARD/7wAKAPH/4ADy//YA9P/3APX/9gD3/9cA+f/uAQ//5QEQ/+UBMv/MATP/zAADAPf/8QEP/+oBEP/qAAIA9//xAR7/7gABAPcAAAAGAPIAAAD3/+YBD//tARD/7QEy/+IBM//iADcAc//1AHT/9QB1//UAdv/1AHf/9QB4//UAef/1AHr/9QB7//UAfP/1AH3/9QB+//UAgP/1AIH/9QCC//UAg//1AIT/9QCF//UAh//1AIj/9QCJ//UAiv/1AIv/9QCM//UAjf/1AI7/9QCP//UAkP/1AJH/9QCS//QAk//1AJT/9QCV//UAlv/1ALL/8gCz//UAtP/1ALX/9QC2//UAt//1ALj/9QC5//UAuv/1ALv/9QC+//UAyf/0AMr/9ADL//QA5v/0AOf/9ADo//QA6f/0ARwAGAEe//ABNf/1AF8Ac//uAHT/7gB1/+4Adv/uAHf/7gB4/+4Aef/uAHr/7gB7/+4AfP/uAH3/7gB+/+4Af//0AID/7gCB/+4Agv/uAIP/7gCE/+4Ahf/uAIf/7gCI/+4Aif/uAIr/7gCL/+4AjP/uAI3/7gCO/+4Aj//uAJD/7gCR/+4Akv/4AJP/7gCU/+4Alf/uAJb/7gCX//QAmf/yAKL/8gCk//QApf/0AKb/9ACn//QAqP/0AKn/9ACq//QAq//0AKz/9ACt//QArv/0AK//9ACw//QAsf/0ALL/7gCz/+4AtP/uALX/7gC2/+4At//uALj/7gC5/+4Auv/uALv/7gC8//QAvf/0AL7/7gC///QAwP/0AMH/9ADC//QAw//uAMn/+ADK//gAy//4ANb/7gDX/+QA3P/kAN3/7gDe/+4A3//uAOD/7gDh/+4A4v/qAOb/+ADn//gA6P/4AOn/+AEP/7wBEP+8ARH/8gES//IBHv/nASP/3AEl/+4BJ//2ATX/7gBBAHP/8wB0//MAdf/zAHb/8wB3//MAeP/zAHn/8wB6//MAe//zAHz/8wB9//MAfv/zAID/8wCB//MAgv/zAIP/8wCE//MAhf/zAIf/8wCI//MAif/zAIr/8wCL//MAjP/zAI3/8wCO//MAj//zAJD/8wCR//MAkv/0AJP/8wCU//MAlf/zAJb/8wCy//MAs//zALT/8wC1//MAtv/zALf/8wC4//MAuf/zALr/8wC7//MAvv/zAMP/8ADJ//QAyv/0AMv/9ADW/+wA1//yANz/5gDd/+wA3v/sAN//7ADg/+wA4f/sAOb/9ADn//QA6P/0AOn/9AEe/+gBMgAAATMAAAE1//MAPQBz//YAdP/2AHX/9gB2//YAd//2AHj/9gB5//YAev/2AHv/9gB8//YAff/2AH7/9gCA//YAgf/2AIL/9gCD//YAhP/2AIX/9gCH//YAiP/2AIn/9gCK//YAi//2AIz/9gCN//YAjv/2AI//9gCQ//YAkf/2AJP/9gCU//YAlf/2AJb/9gCZ//gAsv/2ALP/9gC0//YAtf/2ALb/9gC3//YAuP/2ALn/9gC6//YAu//2AL7/9gDD//QA1v/wANf/6gDc//IA3f/wAN7/8ADf//AA4P/wAOH/8ADi//gBD//mARD/5gEj/+QBMgAAATMAAAE1//YABgDD//IA1//wANz/7ADi//gBHv/rASP/3AAEAMP/9gDc//kA4v/yAR7/9AACATL/6gEz/+oAbABz/+EAdP/hAHX/4QB2/+EAd//hAHj/4QB5/+EAev/hAHv/4QB8/+EAff/hAH7/4QB//+QAgP/hAIH/4QCC/+EAg//hAIT/4QCF/+EAh//hAIj/4QCJ/+EAiv/hAIv/4QCM/+EAjf/hAI7/4QCP/+EAkP/hAJH/4QCS//QAk//hAJT/4QCV/+EAlv/hAJf/7gCZ/+4Aov/sAKT/7gCl/+4Apv/uAKf/7gCo/+4Aqf/uAKr/7gCr/+sArP/rAK3/6wCu/+sAr//rALD/6wCx/+sAsv/hALP/4QC0/+EAtf/hALb/4QC3/+EAuP/hALn/4QC6/+EAu//hALz/6wC9/+sAvv/hAL//6wDA/+sAwf/rAML/6wDD/+QAyf/0AMr/9ADL//QAzP/uAM3/7gDO/+4Az//uAND/7gDR/+4A0v/uANP/7gDU/+4A1f/uANb/6wDX/+wA3P/oAN3/6wDe/+sA3//rAOD/6wDh/+sA4v/kAOb/9ADn//QA6P/0AOn/9ADq/+4A6//uAOz/7gEP/7IBEP+yARz/xgEe/9gBKwASAS0AEgE1/+EBNv/yAXkAEgADAKIAUgEy//MBM//zAF8Ac//rAHT/6wB1/+sAdv/rAHf/6wB4/+sAef/rAHr/6wB7/+sAfP/rAH3/6wB+/+sAgP/rAIH/6wCC/+sAg//rAIT/6wCF/+sAh//rAIj/6wCJ/+sAiv/rAIv/6wCM/+sAjf/rAI7/6wCP/+sAkP/rAJH/6wCS/+UAk//rAJT/6wCV/+sAlv/rAJn/7gCi/+4Aq//wAKz/8ACt//AArv/wAK//8ACw//AAsf/wALL/6wCz/+sAtP/rALX/6wC2/+sAt//rALj/6wC5/+sAuv/rALv/6wC8//AAvf/wAL7/6wC///AAwP/wAMH/8ADC//AAw//kAMn/5QDK/+UAy//lAMz/7gDN/+4Azv/uAM//7gDQ/+4A0f/uANL/7gDT/+4A1P/uANX/7gDW/+gA1//rANz/4wDd/+gA3v/oAN//6ADg/+gA4f/oAOL/5ADm/+UA5//lAOj/5QDp/+UA6v/uAOv/7gDs/+4BD//wARD/8AEW/+kBHv/TATX/6wABAKIAPwABANf/+AABAKIANAALAMP/7gDX//YA3P/qAOL/7gEWADMBGgASARz/8gEe/9oBIwA4ASUANgEnADgAAgDc//oBHv/sAAQA1//2ANz/8wDi//ABHgAVAAMA1//6ANz/8wEeABUACQCSAAAAyQAAAMoAAADLAAAA1wAAAOYAAADnAAAA6AAAAOkAAABrAAH/5AAC/+QAA//kAAT/5AAF/+QABv/kAAf/5AAI/+QACf/kAAr/5AAL/+QADP/kAA7/6gAP/+oAEP/qABH/6gAS/+oAIf/qACL/6gAj/+oAJP/qADD/6AA//+oAQP/qAEH/6gBC/+oAQ//qAET/6gBF/+oARv/qAEf/6gBI/+oAS//qAFb/6ABX/+gAWP/oAGP/6ABk//QAaf/uAGr/6gBr/+oAbP/qAG3/6gBu/+oAb//kAHP/6gB0/+oAdf/qAHb/6gB3/+oAeP/qAHn/6gB6/+oAe//qAHz/6gB9/+oAfv/qAID/6gCB/+oAgv/qAIP/6gCE/+oAhf/qAIf/6gCI/+oAif/qAIr/6gCL/+oAjP/qAI3/6gCO/+oAj//qAJD/6gCR/+oAkv/sAJP/6gCU/+oAlf/qAJb/6gCy/+oAs//qALT/6gC1/+oAtv/qALf/6gC4/+oAuf/qALr/6gC7/+oAvv/qAMn/7ADK/+wAy//sANb/5ADX/+oA3f/kAN7/5ADf/+QA4P/kAOH/5ADm/+wA5//sAOj/7ADp/+wBFgANAR7/8gE1/+oAEwAw/3UAUP+/AFn/9ABj/+AAZP/cAGn/1gBq/9YAb//qAJn/2gCi/9QAw/9+ANf/sQDc/5IA4v+nAQ3/5AEW//0BHP+8AR7/swE2/9AAzQAB/9oAAv/aAAP/2gAE/9oABf/aAAb/2gAH/9oACP/aAAn/2gAK/9oAC//aAAz/2gAN//IADv/eAA//3gAQ/94AEf/eABL/3gAT//IAFP/yABX/8gAW//IAF//yABj/8gAZ//IAGv/yABv/8gAc//IAHf/yAB7/8gAf//IAIP/yACH/3gAi/94AI//eACT/3gAl//IAJ//yACn/8gAq//IAK//yACz/8gAt//IALv/yAC//8gAw/9oAMf/yADL/8gAz//IANP/yADX/8gA2//IAN//yADj/8gA5//IAOv/yADv/8gA8//IAPf/yAD7/8gA//94AQP/eAEH/3gBC/94AQ//eAET/3gBF/94ARv/eAEf/3gBI/94ASf/yAEr/8gBL/94ATP/yAE3/8gBO//IAT//yAFD/3QBW/9cAV//XAFj/1wBZ/+4AWv/uAFv/7gBc/+4AXf/uAF7/7gBf/+4AYP/uAGH/7gBi/+4AY//cAGT/5ABp/9IAav/WAGv/1gBs/9YAbf/WAG7/1gBv/+4Ac//bAHT/2wB1/9sAdv/bAHf/2wB4/9sAef/bAHr/2wB7/9sAfP/bAH3/2wB+/9sAf//uAID/2wCB/9sAgv/bAIP/2wCE/9sAhf/bAIf/2wCI/9sAif/bAIr/2wCL/9sAjP/bAI3/2wCO/9sAj//bAJD/2wCR/9sAkv/KAJP/2wCU/9sAlf/bAJb/2wCX/+4ApP/uAKX/7gCm/+4Ap//uAKj/7gCp/+4Aqv/uAKv/6ACs/+gArf/oAK7/6ACv/+gAsP/oALH/6ACy/9sAs//bALT/2wC1/9sAtv/bALf/2wC4/9sAuf/bALr/2wC7/9sAvP/oAL3/6AC+/9sAv//oAMD/6ADB/+gAwv/oAMP/6ADJ/8oAyv/KAMv/ygDM/+AAzf/gAM7/4ADP/+AA0P/gANH/4ADS/+AA0//gANT/4ADV/+AA1v/GANf/zADc/9oA3f/GAN7/xgDf/8YA4P/GAOH/xgDi/+gA5v/KAOf/ygDo/8oA6f/KAOr/4ADr/+AA7P/gAR7/zwEr/+gBLf/oATX/2wE2//gBPf/yAXn/6AF6//IAgwAO/+YAD//mABD/5gAR/+YAEv/mACH/5gAi/+YAI//mACT/5gAw/5kAP//mAED/5gBB/+YAQv/mAEP/5gBE/+YARf/mAEb/5gBH/+YASP/mAEv/5gBQ/+MAVv/pAFf/6QBY/+kAY//kAGT/5ABp/+QAav/cAGv/3ABs/9wAbf/cAG7/3ABv/+4Ac//BAHT/wQB1/8EAdv/BAHf/wQB4/8EAef/BAHr/wQB7/8EAfP/BAH3/wQB+/8EAgP/BAIH/wQCC/8EAg//BAIT/wQCF/8EAh//BAIj/wQCJ/8EAiv/BAIv/wQCM/8EAjf/BAI7/wQCP/8EAkP/BAJH/wQCS/9wAk//BAJT/wQCV/8EAlv/BAKv/wACs/8AArf/AAK7/wACv/8AAsP/AALH/wACy/8EAs//BALT/wQC1/8EAtv/BALf/wQC4/8EAuf/BALr/wQC7/8EAvP/AAL3/wAC+/8EAv//AAMD/wADB/8AAwv/AAMP/tADJ/9wAyv/cAMv/3ADM/8wAzf/MAM7/zADP/8wA0P/MANH/zADS/8wA0//MANT/zADV/8wA1v/NANf/1wDc/8IA3f/NAN7/zQDf/80A4P/NAOH/zQDi/8YA5v/cAOf/3ADo/9wA6f/cAOr/zADr/8wA7P/MAQ//0AEQ/9ABEf/oARL/6AEWAAoBHP/gAR7/zgE1/8EBNv/kAI8AAf+mAAL/pgAD/6YABP+mAAX/pgAG/6YAB/+mAAj/pgAJ/6YACv+mAAv/pgAM/6YADv/jAA//4wAQ/+MAEf/jABL/4wAh/+MAIv/jACP/4wAk/+MAMP+IAD//4wBA/+MAQf/jAEL/4wBD/+MARP/jAEX/4wBG/+MAR//jAEj/4wBL/+MAUP/ZAFb/5gBX/+YAWP/mAGP/3gBk/+QAaf/cAGr/4ABr/+AAbP/gAG3/4ABu/+AAb//oAHP/pQB0/6UAdf+lAHb/pQB3/6UAeP+lAHn/pQB6/6UAe/+lAHz/pQB9/6UAfv+lAID/pQCB/6UAgv+lAIP/pQCE/6UAhf+lAIf/pQCI/6UAif+lAIr/pQCL/6UAjP+lAI3/pQCO/6UAj/+lAJD/pQCR/6UAkv/SAJP/pQCU/6UAlf+lAJb/pQCr/74ArP++AK3/vgCu/74Ar/++ALD/vgCx/74Asv+YALP/pQC0/6UAtf+lALb/pQC3/6UAuP+lALn/pQC6/6UAu/+lALz/vgC9/74Avv+lAL//vgDA/74Awf++AML/vgDD/6AAyf/SAMr/0gDL/9IAzP/AAM3/wADO/8AAz//AAND/wADR/8AA0v/AANP/wADU/8AA1f/AANb/wADX/8oA3P+YAN3/wADe/8AA3//AAOD/wADh/8AA4v+2AOb/0gDn/9IA6P/SAOn/0gDq/8AA6//AAOz/wAEP/7oBEP+6ARH/yQES/8kBFgAKARz/4AEe/8QBNf+lATb/5AAPADD/ewBQ/9sAY//mAGT/6QBp/9cAb//iAMP/kQDX/6IA3P+JAOL/oAEN//ABFgAPARz/0AEe/8ABNv/kAG0AAf/sAAL/7AAD/+wABP/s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/+wAk//sAJT/7ACV/+wAlv/sALL/7ACz/+wAtP/sALX/7AC2/+wAt//sALj/7AC5/+wAuv/sALv/7AC+/+wAw//0AQ3/7gEP/60BEP+tARz/1gEe/9oBKwAbAS0AGwE1/+wBPf/5AXkAGwF6//kADAAw/84AUP/wAGP/4wBk/+YAaf/eAG//8gCiABgA3P/3ARz/7AEeABEBI//0ASf/9AB8AAH/7QAC/+0AA//tAAT/7QAF/+0ABv/tAAf/7QAI/+0ACf/tAAr/7QAL/+0ADP/tAA7/2QAP/9kAEP/ZABH/2QAS/9kAIf/ZACL/2QAj/9kAJP/ZADD//AA//9kAQP/ZAEH/2QBC/9kAQ//ZAET/2QBF/9kARv/ZAEf/2QBI/9kAS//ZAFD/4ABW/7cAV/+3AFj/twBZ/+gAWv/oAFv/6ABc/+gAXf/oAF7/6ABf/+gAYP/oAGH/6ABi/+gAY/+6AGT/xgBq/6YAa/+mAGz/pgBt/6YAbv+mAHP/+AB0//gAdf/4AHb/+AB3//gAeP/4AHn/+AB6//gAe//4AHz/+AB9//gAfv/4AID/+ACB//gAgv/4AIP/+ACE//gAhf/4AIf/+ACI//gAif/4AIr/+ACL//gAjP/4AI3/+ACO//gAj//4AJD/+ACR//gAkv/pAJP/+ACU//gAlf/4AJb/+ACy//gAs//4ALT/+AC1//gAtv/4ALf/+AC4//gAuf/4ALr/+AC7//gAvv/4AMn/6QDK/+kAy//pANb/7ADX//AA3P/1AN3/7ADe/+wA3//sAOD/7ADh/+wA5v/pAOf/6QDo/+kA6f/pAQ3/+AEW/+sBGv+sAR7/6AEr/7sBLf+7ATL/tgEz/7YBNf/4AXn/uwC5AAH/2gAC/9oAA//aAAT/2gAF/9oABv/aAAf/2gAI/9oACf/aAAr/2gAL/9oADP/aAA3/7gAO/8UAD//FABD/xQAR/8UAEv/FABP/7gAU/+4AFf/uABb/7gAX/+4AGP/uABn/7gAa/+4AG//uABz/7gAd/+4AHv/uAB//7gAg/+4AIf/FACL/xQAj/8UAJP/FACX/7gAn/+4AKf/uACr/7gAr/+4ALP/uAC3/7gAu/+4AL//uADD/6AAx/+4AMv/uADP/7gA0/+4ANf/uADb/7gA3/+4AOP/uADn/7gA6/+4AO//uADz/7gA9/+4APv/uAD//xQBA/8UAQf/FAEL/xQBD/8UARP/FAEX/xQBG/8UAR//FAEj/xQBJ/+4ASv/uAEv/xQBM/+4ATf/uAE7/7gBP/+4AUP/WAFb/wABX/8AAWP/AAFn/4ABa/+AAW//gAFz/4ABd/+AAXv/gAF//4ABg/+AAYf/gAGL/4ABj/8gAZP/aAGn/wABq/8kAa//JAGz/yQBt/8kAbv/JAG//2gBz/9YAdP/WAHX/1gB2/9YAd//WAHj/1gB5/9YAev/WAHv/1gB8/9YAff/WAH7/1gCA/9YAgf/WAIL/1gCD/9YAhP/WAIX/1gCH/9YAiP/WAIn/1gCK/9YAi//WAIz/1gCN/9YAjv/WAI//1gCQ/9YAkf/WAJL/1QCT/9YAlP/WAJX/1gCW/9YAsv/WALP/1gC0/9YAtf/WALb/1gC3/9YAuP/WALn/1gC6/9YAu//WAL7/1gDD/94Ayf/VAMr/1QDL/9UAzP/QAM3/0ADO/9AAz//QAND/0ADR/9AA0v/QANP/0ADU/9AA1f/QANb/rwDX/80A3P/cAN3/rwDe/68A3/+vAOD/rwDh/68A5v/VAOf/1QDo/9UA6f/VAOr/0ADr/9AA7P/QAQ3/5AER//QBEv/0ARr/3AEe/8EBK//oAS3/6AE1/9YBPf/uAXn/6AF6/+4ABAAw/9YAUP/4AGn/7gEc//IAAwBQ//IA3P/0ARwAFAA1AAH/4gAC/+IAA//iAAT/4gAF/+IABv/iAAf/4gAI/+IACf/iAAr/4gAL/+IADP/iAA4ACgAPAAoAEAAKABEACgASAAoAIQAKACIACgAjAAoAJAAKADD/4AA/AAoAQAAKAEEACgBCAAoAQwAKAEQACgBFAAoARgAKAEcACgBIAAoASwAKAFD/8gBW/+kAV//pAFj/6QBj/+oAZP/yAGn/6QBq/9sAa//bAGz/2wBt/9sAbv/bAQ//1gEQ/9YBJQAPASsABQEtAAUBMv/iATP/4gF5AAUAagAB/8gAAv/IAAP/yAAE/8gABf/IAAb/yAAH/8gACP/IAAn/yAAK/8gAC//IAAz/yAAO//gAD//4ABD/+AAR//gAEv/4ACH/+AAi//gAI//4ACT/+AAw/3sAP//4AED/+ABB//gAQv/4AEP/+ABE//gARf/4AEb/+ABH//gASP/4AEv/+ABQ//MAVv/qAFf/6gBY/+oAaf/oAG//+ABz//EAdP/xAHX/8QB2//EAd//xAHj/8QB5//EAev/xAHv/8QB8//EAff/xAH7/8QCA//EAgf/xAIL/8QCD//EAhP/xAIX/8QCH//EAiP/xAIn/8QCK//EAi//xAIz/8QCN//EAjv/xAI//8QCQ//EAkf/xAJP/8QCU//EAlf/xAJb/8QCy//EAs//xALT/8QC1//EAtv/xALf/8QC4//EAuf/xALr/8QC7//EAvv/xAMP/7gDW//QA1//6ANz/6gDd//QA3v/0AN//9ADg//QA4f/0AOL/7gEN//YBD//QARD/0AEc/9YBHv/wASMAHAElABoBJwAaASsAFAEtABQBNf/xATb/9AF5ABQABwAw/9AAUP/0AGr/5ADX/+AA3P/wAR7/8gElACEADQAw/9oAUP/yAFb/8ABX//AAWP/wAGP/9ABk//kAaf/sAGr/5ABr/+QAbP/kAG3/5ABu/+QACAAw/+EAUP/uAGP/8gBq//IBHv/mASMAGQElABoBJwAaAA0AMP/uAFD/6wBj/6YAaf/aAG//7gCi//gA1//KANz/2ADd/8wBDf/kARb/zwEa/4QBHv/jAAQAQwAAAmECwgADAAcACwAPAAAzESERJSERIRc3FwcTFwcnQwIe/lgBM/7NFzfOOAU41zgCwv0+dgHXoDfNOAELOdc5AAACAA8AAALKAsIABwALAAAzATMBIwMzAyc1IRUPARiOARWm1DnXBAGBAsL9PgJK/baAgID//wAPAAACygPXAiYAAQAAAAcBXwDLANz//wAPAAACygOtAiYAAQAAAAcBZACGANwAAwAPAAACygPIAAcACwATAAAzATMBIwMzAyc1IRUDFwcjJzcXJw8BGI4BFabUOdcEAYE3MpJYkjLGdALC/T4CSv22gICAA0hCkZFCegH//wAPAAACygPIAiYAAQAAAAcBYgCGANz//wAPAAACygOoAiYAAQAAAAcBXAB1ANz//wAPAAACygPXAiYAAQAAAAcBXgC5ANz//wAPAAACygOOAiYAAQAAAAcBZwCFANz//wAP/ykC5ALCAiYAAQAAAAcBawHFAAD//wAPAAACygOVAiYAAQAAAAcBZQDBAH3//wAPAAACygOdAiYAAQAAAAcBZgBzANwABgAPAAADuwLCAAUACQANABEAFQAZAAAzATMVIwMnNSEVFzUhFSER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) format(\"truetype\");font-style:normal;font-weight:100 900;font-display:swap;}\n.cd-root {\n  --cd-bg: #f8f9fb;\n  --cd-card: #ffffff;\n  --cd-text: #121926;\n  --cd-muted: #85909e;\n  --cd-line: #e5e8ed;\n  --cd-field: #f0f3f7;\n  --cd-icon-bg: color-mix(in srgb, var(--cd-brand) 11%, white);\n  min-height: 100dvh;\n  background: #e9edf3;\n  color: var(--cd-text);\n  font-family: \"Outfit\", \"Inter\", system-ui, sans-serif;\n  line-height: 1.5;\n  -webkit-font-smoothing: antialiased;\n}\n\n.cd-root[data-mode=\"dark\"] {\n  --cd-bg: #10141c;\n  --cd-card: #1a202c;\n  --cd-text: #f5f6fa;\n  --cd-muted: #a1adbd;\n  --cd-line: #303846;\n  --cd-field: #242c39;\n  --cd-icon-bg: color-mix(in srgb, var(--cd-brand) 22%, #1a202c);\n  background: #090c12;\n}\n\n.cd-root *,\n.cd-root *::before,\n.cd-root *::after {\n  box-sizing: border-box;\n}\n\n.cd-root button,\n.cd-root input,\n.cd-root select {\n  font: inherit;\n}\n\n.cd-root button {\n  cursor: pointer;\n  min-height: 44px;\n  -webkit-tap-highlight-color: transparent;\n}\n\n.cd-root button:disabled {\n  cursor: not-allowed;\n  opacity: 0.5;\n}\n\n.cd-root button:focus-visible,\n.cd-root input:focus-visible,\n.cd-root select:focus-visible {\n  outline: 3px solid var(--cd-brand);\n  outline-offset: 3px;\n}\n\n.cd-root button,\n.cd-root input,\n.cd-root select {\n  max-width: 100%;\n}\n\n.cd-shell {\n  position: relative;\n  width: 100%;\n  max-width: 480px;\n  min-height: 100dvh;\n  margin: 0 auto;\n  background: var(--cd-bg);\n  box-shadow: 0 0 55px rgb(20 30 55 / 7%);\n}\n\n.cd-header {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 16px;\n  min-height: 108px;\n  padding: 20px 24px 26px;\n  background: var(--cd-brand);\n  color: var(--cd-on-brand);\n}\n\n.cd-brand {\n  display: flex;\n  align-items: center;\n  gap: 14px;\n  min-width: 0;\n  padding: 0;\n  border: 0;\n  background: transparent;\n  color: inherit;\n  text-align: left;\n}\n\n.cd-brand > span:last-child {\n  display: flex;\n  flex-direction: column;\n  min-width: 0;\n}\n\n.cd-brand strong {\n  font-size: 20px;\n  font-weight: 600;\n  overflow-wrap: anywhere;\n}\n\n.cd-brand small {\n  margin-top: 2px;\n  font-size: 11px;\n  color: inherit;\n  opacity: 0.75;\n}\n\n.cd-logo,\n.cd-avatar {\n  display: grid;\n  place-items: center;\n  flex-shrink: 0;\n  width: 54px;\n  height: 54px;\n  overflow: hidden;\n  border: 0;\n  border-radius: 16px;\n  background: rgb(255 255 255 / 16%);\n  color: inherit;\n  font-size: 24px;\n  font-weight: 600;\n}\n\n.cd-logo img {\n  display: block;\n  width: 100%;\n  height: 100%;\n  object-fit: contain;\n  background: #fff;\n}\n\n.cd-avatar {\n  width: 48px;\n  height: 48px;\n  border-radius: 15px;\n  font-size: 20px;\n}\n\n.cd-content {\n  position: relative;\n  min-height: calc(100dvh - 108px);\n  margin-top: -16px;\n  padding: 24px 24px calc(108px + env(safe-area-inset-bottom));\n  border-radius: 28px 28px 0 0;\n  background: var(--cd-bg);\n}\n\n.cd-content > section {\n  margin-bottom: 24px;\n}\n\n.cd-heading {\n  margin: 0 0 24px;\n}\n\n.cd-heading small {\n  display: block;\n  margin-bottom: 6px;\n  color: var(--cd-muted);\n  font-size: 10px;\n  font-weight: 500;\n  letter-spacing: 1.3px;\n}\n\n.cd-root .cd-heading h1 {\n  margin: 0;\n  color: var(--cd-text);\n  font-size: 27px;\n  font-weight: 600;\n  line-height: 1.3;\n  letter-spacing: -0.5px;\n  text-align: left;\n}\n\n.cd-root p {\n  margin: 8px 0;\n  color: var(--cd-muted);\n  font-size: 14px;\n  line-height: 1.6;\n}\n\n.cd-root h2 {\n  margin: 0 0 20px;\n  color: inherit;\n  font-size: 21px;\n  font-weight: 500;\n  line-height: 1.35;\n}\n\n.cd-root h3 {\n  margin: 14px 0 8px;\n  color: inherit;\n  font-size: 21px;\n  font-weight: 500;\n}\n\n.cd-wallet {\n  padding: 26px;\n  border: 0;\n  border-radius: 26px;\n  background: var(--cd-brand);\n  color: var(--cd-on-brand);\n  box-shadow: 0 14px 30px\n    color-mix(in srgb, var(--cd-brand) 18%, transparent);\n}\n\n.cd-between {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 12px;\n  font-size: 17px;\n}\n\n.cd-between > span {\n  opacity: 0.85;\n}\n\n.cd-wallet .cd-between button {\n  min-height: 36px;\n  padding: 4px 8px;\n  border: 0;\n  background: transparent;\n  color: inherit;\n  font-size: 13px;\n}\n\n.cd-wallet > strong {\n  display: block;\n  margin: 15px 0 18px;\n  font-size: clamp(34px, 9vw, 46px);\n  font-weight: 600;\n  line-height: 1.3;\n  letter-spacing: -1px;\n  overflow-wrap: anywhere;\n}\n\n.cd-wallet p {\n  color: inherit;\n  font-size: 12px;\n  opacity: 0.78;\n}\n\n.cd-wallet-actions {\n  display: flex;\n  gap: 12px;\n  margin-top: 24px;\n}\n\n.cd-wallet-actions button {\n  flex: 1;\n  min-width: 0;\n  min-height: 52px;\n  padding: 12px 8px;\n  border: 0;\n  border-radius: 16px;\n  background: rgb(255 255 255 / 15%);\n  color: inherit;\n  font-size: 16px;\n  font-weight: 500;\n}\n\n.cd-announcement {\n  display: flex;\n  align-items: center;\n  gap: 16px;\n  min-height: 100px;\n  padding: 20px;\n  border: 1px solid #d9eeea;\n  border-radius: 20px;\n  background: #edf8f6;\n  color: #253945;\n}\n\n.cd-announcement > span {\n  color: #20b58c;\n  font-size: 30px;\n}\n\n.cd-announcement strong {\n  font-size: 17px;\n  font-weight: 500;\n}\n\n.cd-announcement p {\n  margin: 4px 0 0;\n  color: #687f83;\n  font-size: 13px;\n}\n\n.cd-section-title {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 12px;\n  margin: 8px 0 20px;\n}\n\n.cd-section-title h2 {\n  margin: 0;\n  font-size: 21px;\n}\n\n.cd-section-title > span {\n  color: var(--cd-muted);\n  font-size: 11px;\n}\n\n.cd-services {\n  display: grid;\n  grid-template-columns: repeat(4, minmax(0, 1fr));\n  gap: 12px;\n  margin: 0 0 32px;\n}\n\n.cd-services button {\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  gap: 11px;\n  min-width: 0;\n  padding: 0;\n  border: 0;\n  border-radius: 0;\n  background: transparent;\n  color: var(--cd-text);\n}\n\n.cd-service-icon {\n  display: grid;\n  place-items: center;\n  width: 66px;\n  height: 66px;\n  border-radius: 19px;\n  background: var(--cd-icon-bg);\n  color: var(--cd-brand);\n  font-size: 31px;\n  line-height: 1;\n}\n\n.cd-services button:last-child .cd-service-icon {\n  background: #e3f4ef;\n  color: #20b58c;\n}\n\n.cd-services strong {\n  font-size: 14px;\n  font-weight: 400;\n  text-align: center;\n  white-space: nowrap;\n}\n\n.cd-services small {\n  display: none;\n}\n\n.cd-card {\n  padding: 24px;\n  border: 0;\n  border-radius: 24px;\n  background: var(--cd-card);\n  box-shadow: 0 4px 22px rgb(25 35 55 / 3%);\n}\n\n.cd-empty {\n  padding: 38px 8px;\n  text-align: center;\n}\n\n.cd-empty > span {\n  display: grid;\n  place-items: center;\n  width: 100px;\n  height: 100px;\n  margin: 12px auto 28px;\n  border-radius: 50%;\n  background: var(--cd-field);\n  color: var(--cd-muted);\n  font-size: 46px;\n}\n\n.cd-empty p {\n  max-width: 290px;\n  margin: 12px auto;\n  font-size: 16px;\n}\n\n.cd-link,\n.cd-back {\n  border: 0;\n  background: transparent;\n  color: var(--cd-brand);\n  font-weight: 500;\n}\n\n.cd-link {\n  padding: 0;\n  font-size: 15px;\n}\n\n.cd-back {\n  margin-bottom: 16px;\n  padding: 0;\n  font-size: 16px;\n}\n\n.cd-service-tabs {\n  position: sticky;\n  top: 0;\n  z-index: 5;\n  display: grid;\n  grid-template-columns: repeat(4, minmax(0, 1fr));\n  gap: 0;\n  margin: 0 -24px 26px;\n  padding: 0 12px;\n  border-bottom: 1px solid var(--cd-line);\n  background: var(--cd-card);\n}\n\n.cd-service-tabs button {\n  position: relative;\n  min-width: 0;\n  min-height: 66px;\n  padding: 14px 4px;\n  border: 0;\n  border-radius: 0;\n  background: transparent;\n  color: var(--cd-muted);\n  font-size: 14px;\n}\n\n.cd-service-tabs button[aria-pressed=\"true\"] {\n  background: transparent;\n  color: var(--cd-brand);\n}\n\n.cd-service-tabs button[aria-pressed=\"true\"]::after {\n  position: absolute;\n  right: 12px;\n  bottom: 0;\n  left: 12px;\n  height: 4px;\n  border-radius: 4px 4px 0 0;\n  background: var(--cd-brand);\n  content: \"\";\n}\n\n.cd-chips {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 12px;\n}\n\n.cd-chips button {\n  min-height: 52px;\n  padding: 12px 22px;\n  border: 1.5px solid var(--cd-line);\n  border-radius: 14px;\n  background: var(--cd-card);\n  color: var(--cd-text);\n  font-size: 16px;\n}\n\n.cd-chips button[aria-pressed=\"true\"] {\n  border-color: var(--cd-brand);\n  background: var(--cd-brand);\n  color: var(--cd-on-brand);\n}\n\n.cd-fields {\n  display: grid;\n  gap: 20px;\n}\n\n.cd-fields h2 {\n  margin-bottom: 8px;\n}\n\n.cd-fields label {\n  display: grid;\n  gap: 10px;\n  margin: 0;\n  color: var(--cd-text);\n  font-size: 16px;\n}\n\n.cd-fields input,\n.cd-fields select {\n  width: 100%;\n  min-width: 0;\n  min-height: 64px;\n  margin: 0;\n  padding: 18px 20px;\n  border: 1.5px solid transparent;\n  border-radius: 17px;\n  background: var(--cd-field);\n  color: var(--cd-text);\n  font-size: 16px;\n}\n\n.cd-fields input::placeholder {\n  color: var(--cd-muted);\n}\n\n.cd-fields input:focus,\n.cd-fields select:focus {\n  border-color: var(--cd-brand);\n}\n\n.cd-root .cd-muted {\n  color: var(--cd-muted);\n  font-size: 13px;\n}\n\n.cd-primary {\n  width: 100%;\n  min-height: 64px !important;\n  margin-top: 8px;\n  padding: 16px 20px;\n  border: 0;\n  border-radius: 19px;\n  background: var(--cd-brand);\n  color: var(--cd-on-brand);\n  font-size: 20px !important;\n  font-weight: 500;\n}\n\n.cd-details {\n  margin: 0;\n}\n\n.cd-details > div {\n  display: flex;\n  align-items: flex-start;\n  justify-content: space-between;\n  gap: 18px;\n  padding: 15px 0;\n  border-bottom: 1px solid var(--cd-line);\n  font-size: 14px;\n}\n\n.cd-details > div:last-child {\n  border-bottom: 0;\n}\n\n.cd-details dt {\n  flex-shrink: 0;\n  color: var(--cd-muted);\n}\n\n.cd-details dd {\n  min-width: 0;\n  margin: 0;\n  text-align: right;\n  overflow-wrap: anywhere;\n}\n\n.cd-profile {\n  padding: 28px 20px;\n  border-radius: 24px;\n  background: var(--cd-card);\n  color: var(--cd-text);\n  text-align: center;\n  overflow-wrap: anywhere;\n}\n\n.cd-profile p {\n  color: var(--cd-muted);\n}\n\n.cd-profile > span {\n  color: var(--cd-muted);\n  font-size: 13px;\n}\n\n.cd-profile-avatar {\n  display: grid;\n  place-items: center;\n  width: 76px;\n  height: 76px;\n  margin: 0 auto 18px;\n  border-radius: 22px;\n  background: var(--cd-brand);\n  color: var(--cd-on-brand);\n  font-size: 31px;\n  font-weight: 500;\n}\n\n.cd-setting {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  gap: 14px;\n  padding: 19px 0;\n}\n\n.cd-setting + .cd-setting {\n  border-top: 1px solid var(--cd-line);\n}\n\n.cd-setting strong {\n  font-size: 17px;\n  font-weight: 500;\n}\n\n.cd-setting p {\n  max-width: 245px;\n  margin: 4px 0 0;\n  font-size: 14px;\n}\n\n.cd-badge {\n  flex-shrink: 0;\n  padding: 6px 9px;\n  border-radius: 9px;\n  background: var(--cd-field);\n  color: var(--cd-muted);\n  font-size: 10px;\n}\n\n.cd-logout {\n  width: 100%;\n  min-height: 60px !important;\n  padding: 16px;\n  border: 0;\n  border-radius: 18px;\n  background: #fbf0f2;\n  color: #e45761;\n  font-size: 20px !important;\n  font-weight: 500;\n}\n\n.cd-bottom {\n  position: fixed;\n  bottom: 0;\n  left: 50%;\n  z-index: 30;\n  display: grid;\n  grid-template-columns: repeat(4, minmax(0, 1fr));\n  width: 100%;\n  max-width: 480px;\n  padding: 8px 10px max(12px, env(safe-area-inset-bottom));\n  transform: translateX(-50%);\n  border-top: 1px solid var(--cd-line);\n  background: var(--cd-card);\n}\n\n.cd-bottom button {\n  position: relative;\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  justify-content: center;\n  gap: 5px;\n  min-width: 0;\n  min-height: 68px;\n  padding: 12px 4px 4px;\n  border: 0;\n  border-radius: 0;\n  background: transparent;\n  color: #9aa6b5;\n  font-size: 13px;\n  font-weight: 400;\n}\n\n.cd-bottom button > span {\n  font-size: 29px;\n  line-height: 1.1;\n}\n\n.cd-bottom button[aria-current=\"page\"] {\n  background: transparent;\n  color: var(--cd-brand);\n  font-weight: 600;\n}\n\n.cd-bottom button[aria-current=\"page\"]::before {\n  position: absolute;\n  top: 0;\n  left: 50%;\n  width: 26px;\n  height: 4px;\n  transform: translateX(-50%);\n  border-radius: 4px;\n  background: var(--cd-brand);\n  content: \"\";\n}\n\n.cd-root[data-mode=\"dark\"] .cd-announcement {\n  border-color: #244c45;\n  background: #17312d;\n  color: #dcefe9;\n}\n\n.cd-root[data-mode=\"dark\"] .cd-announcement p {\n  color: #a5c4bc;\n}\n\n.cd-root[data-mode=\"dark\"] .cd-services button:last-child .cd-service-icon {\n  background: #17372e;\n  color: #35d1a4;\n}\n\n.cd-root[data-mode=\"dark\"] .cd-logout {\n  background: #342029;\n  color: #ff929b;\n}\n\n@media (max-width: 360px) {\n  .cd-header {\n    padding-right: 16px;\n    padding-left: 16px;\n  }\n\n  .cd-content {\n    padding-right: 16px;\n    padding-left: 16px;\n  }\n\n  .cd-service-tabs {\n    margin-right: -16px;\n    margin-left: -16px;\n  }\n\n  .cd-wallet,\n  .cd-card {\n    padding: 20px;\n  }\n\n  .cd-services {\n    gap: 8px;\n  }\n\n  .cd-service-icon {\n    width: 56px;\n    height: 56px;\n  }\n\n  .cd-services strong {\n    font-size: 12px;\n  }\n\n  .cd-wallet-actions button {\n    font-size: 14px;\n  }\n\n  .cd-setting {\n    flex-wrap: wrap;\n  }\n}\n\n@media (prefers-reduced-motion: no-preference) {\n  .cd-root button {\n    transition: opacity 0.15s ease, filter 0.15s ease;\n  }\n\n  .cd-root button:not(:disabled):active {\n    filter: brightness(0.93);\n  }\n}\n.cd-service-icon svg {\n  display: block;\n  width: 29px;\n  height: 29px;\n}\n\n.cd-bottom button > span {\n  display: grid;\n  place-items: center;\n  width: 30px;\n  height: 30px;\n}\n\n.cd-bottom svg {\n  display: block;\n  width: 26px;\n  height: 26px;\n}\n\n\n/* Provider secondary color: app header */\n.cd-root .cd-header {\n  background: var(--cd-secondary);\n  color: var(--cd-on-secondary);\n}\n\n/* Provider primary color: logo and avatar */\n.cd-root .cd-header .cd-logo,\n.cd-root .cd-header .cd-avatar {\n  background: var(--cd-brand);\n  color: var(--cd-on-brand);\n}\n\n/* Provider secondary color: profile card */\n.cd-root .cd-profile {\n  background: var(--cd-secondary);\n  color: var(--cd-on-secondary);\n}\n\n.cd-root .cd-profile h2,\n.cd-root .cd-profile p,\n.cd-root .cd-profile > span {\n  color: inherit;\n}\n\n.cd-root .cd-profile p,\n.cd-root .cd-profile > span {\n  opacity: 0.8;\n}\n/* Customer app: history, receipts and referral layout */\n.cd-root .cd-history { min-width:0; }\n.cd-root .cd-empty > svg { width:48px;height:48px;color:var(--cd-muted); }\n.cd-transaction { border-bottom:1px solid var(--cd-line); }\n.cd-root .cd-transaction-button { display:flex;align-items:center;gap:10px;width:100%;padding:16px 0;text-align:left;border:0;background:transparent;color:var(--cd-text); }\n.cd-transaction-icon { display:grid;place-items:center;background:var(--cd-field);border-radius:14px;width:42px;height:42px;flex-shrink:0; }\n.cd-transaction-icon svg { width:23px;height:23px; }\n.cd-transaction-description { display:grid;gap:4px;flex:1;min-width:0; }\n.cd-transaction-description small { color:var(--cd-muted);font-size:11px; }\n.cd-transaction-button strong { font-size:13px; }\n.cd-credit { color:#087f61; }\n.cd-root[data-mode=dark] .cd-credit { color:#5fdbb2; }\n.cd-receipt { padding:0 8px 14px; }\n.cd-pagination { display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:18px;font-size:12px; }\n.cd-root .cd-pagination button { border:1px solid var(--cd-line);border-radius:12px;background:var(--cd-card);color:var(--cd-text);padding:8px 12px; }\n.cd-root .cd-service-tabs button { display:flex;align-items:center;flex-direction:column;gap:8px;flex:1; }\n.cd-service-tabs svg { display:block;width:24px;height:24px; }\n.cd-reward-tabs { display:flex;border-bottom:1px solid var(--cd-line);margin-bottom:24px; }\n.cd-root .cd-reward-tabs button { flex:1;border:0;background:transparent;padding:12px 4px;color:var(--cd-muted);border-bottom:3px solid transparent; }\n.cd-root .cd-reward-tabs button[aria-pressed=true] { color:var(--cd-brand);border-bottom-color:var(--cd-brand);font-weight:700; }\n.cd-referral-card { padding:32px 20px;text-align:center;border-radius:24px;background:var(--cd-secondary);color:var(--cd-on-secondary); }\n.cd-referral-card > svg { width:52px;height:52px;margin:0 auto 20px;display:block; }\n.cd-root .cd-referral-card p { color:inherit; }\n.cd-root .cd-referral-card button { margin-top:16px;border:1px solid currentColor;border-radius:24px;background:transparent;color:inherit;padding:10px 22px; }\n.cd-referral-step { display:flex;gap:18px;align-items:flex-start;margin:26px 0; }\n.cd-referral-step > span { display:grid;place-items:center;width:44px;height:44px;flex-shrink:0;border-radius:14px;background:var(--cd-brand);color:var(--cd-on-brand);font-size:20px;font-weight:700; }\n.cd-root .cd-referral-step h3 { margin:0 0 6px; }\n.cd-root .cd-referral-step p { margin:0; }\n.cd-root .cd-logout { color:#c33845;background:#fff0f2;border-color:transparent; }\n.cd-root[data-mode=dark] .cd-logout { color:#ff9ca6;background:#3b2029; }\n@media(max-width:360px) { .cd-transaction-icon {display:none;} .cd-transaction-button strong {font-size:12px;} .cd-service-tabs {gap:2px;} }\n\n/* Separate account forms, presented as mobile bottom sheets. */\n.cd-root .cd-account-row { display:flex;align-items:center;gap:14px;width:100%;padding:18px 0;background:transparent;border:0;color:var(--cd-text);text-align:left; }\n.cd-account-row-icon { width:46px;height:46px;border-radius:14px;background:var(--cd-field);display:grid;place-items:center;flex-shrink:0;font-size:22px;font-weight:800; }\n.cd-account-row-icon svg { width:25px;height:25px; }\n.cd-account-row > span:nth-child(2) { display:grid;gap:5px;flex:1;min-width:0; }\n.cd-account-row strong { font-size:16px;font-weight:650; }\n.cd-account-row small { color:var(--cd-muted);font-size:12px; }\n.cd-account-row > span:last-child { color:var(--cd-muted);font-size:26px; }\n.cd-root .cd-account-sheet { position:fixed;inset:auto 0 0;width:min(100%,480px);max-width:100%;max-height:90dvh;margin:0 auto;padding:0;border:0;border-radius:28px 28px 0 0;background:var(--cd-card);color:var(--cd-text);overflow-y:auto;overscroll-behavior:contain;box-shadow:0 -12px 60px #0002; }\n.cd-account-sheet::backdrop { background:rgb(0 0 0 / 48%); }\n.cd-sheet-handle { width:42px;height:5px;border-radius:10px;background:var(--cd-line);margin:14px auto 8px; }\n.cd-sheet-heading { display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 22px 16px;border-bottom:1px solid var(--cd-line); }\n.cd-root .cd-sheet-heading h2 { margin:0;font-size:22px; }\n.cd-root .cd-sheet-heading button { background:transparent;border:0;color:var(--cd-muted);font-size:32px;min-width:44px; }\n.cd-sheet-body { padding:22px; }\n.cd-root .cd-sheet-body > .cd-card { padding:0;border:0;border-radius:0;box-shadow:none;margin:0; }\n.cd-sheet-body > .cd-card > h2 { display:none; }\n.cd-sheet-footer { padding:0 22px max(22px,env(safe-area-inset-bottom)); }\n.cd-root .cd-sheet-footer button { width:100%;border:1px solid var(--cd-line);border-radius:16px;padding:12px;background:transparent;color:var(--cd-text); }\n@media(prefers-reduced-motion:no-preference) { .cd-account-sheet[open] { animation:cd-sheet-enter .18s ease-out; } @keyframes cd-sheet-enter { from {transform:translateY(30px);opacity:.4;} to {transform:translateY(0);opacity:1;} } }\n\n/* Home proportions matched to the supplied reference; provider colours remain dynamic. */\n.cd-root .cd-header-home { min-height:106px;padding:24px 20px 28px;gap:12px; }\n.cd-root .cd-home-avatar,.cd-root .cd-home-bell { display:grid;place-items:center;width:44px;height:44px;flex-shrink:0;border:0;border-radius:13px;background:color-mix(in srgb,var(--cd-on-secondary) 15%,transparent);color:var(--cd-on-secondary); }\n.cd-home-avatar { font-size:20px;font-weight:600; }\n.cd-home-bell svg { width:24px;height:24px; }\n.cd-home-welcome { display:grid;gap:2px;flex:1;min-width:0; }\n.cd-home-welcome small { font-size:13px;letter-spacing:.4px;opacity:.75; }\n.cd-home-welcome strong { font-size:21px;line-height:1.25;font-weight:500; }\n.cd-root.cd-home-view .cd-content { margin-top:-16px;padding:20px 20px calc(88px + env(safe-area-inset-bottom));border-radius:28px 28px 0 0; }\n.cd-root.cd-home-view .cd-content > section { margin-bottom:22px; }\n.cd-root .cd-wallet { padding:22px;border-radius:24px; }\n.cd-root .cd-wallet .cd-between { font-size:15px; }\n.cd-root .cd-wallet .cd-between button { display:grid;place-items:center;padding:3px;width:30px;min-height:30px; }\n.cd-wallet .cd-between svg { width:22px;height:22px; }\n.cd-root .cd-wallet > strong { font-size:clamp(30px,8.6vw,42px);margin:10px 0 20px;font-weight:600;line-height:1.25;letter-spacing:-.8px; }\n.cd-root .cd-wallet-actions { margin-top:18px;gap:10px; }\n.cd-root .cd-wallet-actions button { display:flex;align-items:center;justify-content:center;gap:7px;min-height:44px;padding:10px 6px;border-radius:13px;font-size:14px;font-weight:500; }\n.cd-wallet-actions svg { width:18px;height:18px; }\n.cd-root.cd-home-view .cd-announcement { min-height:78px;padding:16px 18px;gap:14px;margin-top:20px;border-radius:19px; }\n.cd-home-view .cd-announcement > span { display:grid;place-items:center;flex-shrink:0;width:43px;height:43px;background:#d2f0f3;border-radius:14px;color:#16a8b8; }\n.cd-announcement svg { width:25px;height:25px; }\n.cd-root.cd-home-view .cd-announcement strong { font-size:14px;font-weight:400;line-height:1.5; }\n.cd-root.cd-home-view .cd-announcement p { font-size:11px;margin:3px 0 0; }\n.cd-root.cd-home-view .cd-section-title { margin:30px 0 24px; }\n.cd-root.cd-home-view .cd-section-title h2 { display:flex;align-items:center;gap:9px;font-size:18px;font-weight:500; }\n.cd-section-title h2 > svg { width:19px;height:19px;color:var(--cd-muted);flex-shrink:0; }\n.cd-root.cd-home-view .cd-services { gap:9px;margin:40px 0 30px; }\n.cd-root.cd-home-view .cd-service-icon { width:53px;height:53px;border-radius:15px;background:var(--cd-line);color:var(--cd-text); }\n.cd-root.cd-home-view .cd-service-icon svg { width:28px;height:28px; }\n.cd-root.cd-home-view .cd-services button:last-child .cd-service-icon { background:#e3f4ef;color:#20b58c; }\n.cd-root.cd-home-view .cd-services strong { font-size:13px;font-weight:400; }\n.cd-root.cd-home-view .cd-services button { gap:10px; }\n.cd-root.cd-home-view .cd-home-transactions .cd-section-title { margin-top:34px;margin-bottom:18px; }\n.cd-root .cd-home-transactions .cd-link { font-size:13px;color:var(--cd-text);font-weight:400; }\n.cd-home-history { background:var(--cd-card);border-radius:22px;padding:8px 14px; }\n.cd-home-history .cd-history > .cd-section-title { display:none; }\n.cd-root .cd-home-history .cd-empty { padding:18px 6px; }\n.cd-root .cd-home-history .cd-empty > svg { display:none; }\n.cd-root .cd-home-history .cd-empty h3 { font-size:15px;margin:4px 0; }\n.cd-root .cd-home-history .cd-empty p { font-size:12px;margin:4px auto; }\n.cd-root .cd-bottom { padding-top:9px;padding-bottom:max(9px,env(safe-area-inset-bottom)); }\n.cd-root .cd-bottom button { font-size:12px; }\n#cd-wallet-history { scroll-margin-top:18px; }\n.cd-root[data-mode=dark] .cd-announcement > span { background:#16424a;color:#6fe6ed; }\n@media(max-width:360px) { .cd-root.cd-home-view .cd-content {padding-left:16px;padding-right:16px;} .cd-root .cd-header-home {padding-left:16px;padding-right:16px;} .cd-root .cd-wallet {padding:20px;} .cd-root.cd-home-view .cd-services strong {font-size:12px;} }\n\n/* Reference home: one self-contained layout, independent of stale external CSS. */\n.cd-root.cd-home-view { --cd-bg:#f8f9fb;--cd-card:#fff;--cd-text:#111827;--cd-muted:#98a3b3;--cd-line:#e6e7e9;--cd-field:#f0f1f3;--cd-brand:#000;--cd-on-brand:#fff;--cd-secondary:#000;--cd-on-secondary:#fff;font-family:\"Outfit\",system-ui,sans-serif; }\n.cd-root.cd-home-view .cd-header-home { box-sizing:border-box!important;display:flex!important;align-items:center!important;justify-content:flex-start!important;height:90px!important;min-height:90px!important;gap:12px!important;padding:20px 20px 0!important;background:#000!important;color:white!important; }\n.cd-root.cd-home-view .cd-home-avatar,.cd-root.cd-home-view .cd-home-bell { display:grid!important;place-items:center!important;width:44px!important;height:44px!important;min-height:44px!important;flex:0 0 44px!important;border:0!important;padding:0!important;border-radius:13px!important;background:#292929!important;color:#fff!important; }\n.cd-root.cd-home-view .cd-home-avatar {font-size:20px!important;font-weight:500!important;}\n.cd-root.cd-home-view .cd-home-bell svg {display:block!important;width:23px!important;height:23px!important;max-width:23px!important;}\n.cd-root.cd-home-view .cd-home-welcome {display:flex!important;flex-direction:column!important;align-items:flex-start!important;gap:1px!important;flex:1!important;}\n.cd-root.cd-home-view .cd-home-welcome small {font-size:14px!important;line-height:20px!important;letter-spacing:.5px!important;color:#b5b5b5!important;opacity:1!important;}\n.cd-root.cd-home-view .cd-home-welcome strong {font-size:21px!important;line-height:25px!important;font-weight:400!important;}\n.cd-root.cd-home-view .cd-content {margin-top:0!important;border-radius:28px 28px 0 0!important;padding:20px 20px 100px!important;background:#f8f9fb!important;}\n.cd-root.cd-home-view .cd-shell {background:#000!important;}\n.cd-root.cd-home-view .cd-wallet {height:174px!important;min-height:174px!important;padding:20px 22px!important;border-radius:22px!important;color:#fff!important;background:linear-gradient(110deg,#000,#191919)!important;box-shadow:0 12px 22px #0003!important;}\n.cd-root.cd-home-view .cd-wallet:has(> p) {height:auto!important;min-height:174px!important;}\n.cd-root.cd-home-view .cd-wallet .cd-between {height:21px!important;display:flex!important;justify-content:space-between!important;font-size:15px!important;color:#bcbcbc!important;}\n.cd-root.cd-home-view .cd-wallet .cd-between button {display:grid!important;place-items:center!important;width:23px!important;height:23px!important;min-height:23px!important;padding:0!important;}\n.cd-root.cd-home-view .cd-wallet .cd-between svg {display:block!important;width:20px!important;height:20px!important;}\n.cd-root.cd-home-view .cd-wallet > strong {font-size:34px!important;font-weight:500!important;line-height:43px!important;margin:10px 0 19px!important;letter-spacing:-.7px!important;}\n.cd-root.cd-home-view .cd-wallet-actions {display:flex!important;flex-direction:row!important;gap:10px!important;margin-top:0!important;}\n.cd-root.cd-home-view .cd-wallet-actions button {display:flex!important;flex-direction:row!important;align-items:center!important;justify-content:center!important;gap:7px!important;flex:1!important;height:42px!important;min-height:42px!important;padding:8px 4px!important;border:0!important;border-radius:12px!important;background:#303030!important;color:white!important;font-size:16px!important;font-weight:400!important;line-height:24px!important;white-space:nowrap!important;}\n.cd-root.cd-home-view .cd-wallet-actions svg {display:block!important;width:17px!important;height:17px!important;max-width:17px!important;flex:0 0 17px!important;}\n.cd-root.cd-home-view .cd-content > .cd-announcement {margin:20px 2px 0!important;}\n.cd-root.cd-home-view .cd-announcement {display:flex!important;align-items:center!important;gap:14px!important;height:79px!important;min-height:79px!important;padding:16px 20px!important;border:1px solid #d0e9ec!important;border-radius:18px!important;background:linear-gradient(110deg,#e7f5f8,#f0f8fa)!important;color:#17202d!important;}\n.cd-root.cd-home-view .cd-announcement > span {display:grid!important;place-items:center!important;width:42px!important;height:42px!important;flex:0 0 42px!important;border-radius:13px!important;background:#cceef2!important;color:#11adc0!important;}\n.cd-root.cd-home-view .cd-announcement svg {display:block!important;width:24px!important;height:24px!important;}\n.cd-root.cd-home-view .cd-announcement strong {display:block!important;font-size:15px!important;line-height:21px!important;font-weight:400!important;}\n.cd-root.cd-home-view .cd-banner-dots {display:flex;justify-content:center;align-items:center;gap:5px;height:25px;margin:0 0 11px;}\n.cd-root.cd-home-view .cd-banner-dots button {position:relative;min-height:24px;width:6px;padding:0;border:0;background:transparent;}\n.cd-root.cd-home-view .cd-banner-dots button::after {content:\"\";position:absolute;top:11px;left:0;width:6px;height:3px;border-radius:4px;background:#d6d7d8;}\n.cd-root.cd-home-view .cd-banner-dots button[aria-pressed=true] {width:20px;}\n.cd-root.cd-home-view .cd-banner-dots button[aria-pressed=true]::after {width:20px;background:#000;}\n.cd-root.cd-home-view .cd-section-title {margin:0 2px 0!important;min-height:25px;}\n.cd-root.cd-home-view .cd-section-title h2 {display:flex;align-items:center;gap:10px;font-size:18px!important;font-weight:500!important;line-height:25px!important;}\n.cd-root.cd-home-view .cd-section-title h2 svg {display:block;width:16px!important;height:16px!important;color:#687889;}\n.cd-root.cd-home-view .cd-services {margin:48px 0 0!important;gap:10px!important;}\n.cd-root.cd-home-view .cd-services button {gap:8px!important;}\n.cd-root.cd-home-view .cd-service-icon {width:52px!important;height:52px!important;min-height:52px!important;border-radius:15px!important;background:#e4e5e7!important;color:#000!important;}\n.cd-root.cd-home-view .cd-service-icon svg {display:block!important;width:26px!important;height:26px!important;}\n.cd-root.cd-home-view .cd-services button:last-child .cd-service-icon {background:#e4f4ef!important;color:#1ab78d!important;}\n.cd-root.cd-home-view .cd-services strong {font-size:13px!important;line-height:20px!important;font-weight:400!important;}\n.cd-root.cd-home-view .cd-services small {display:none!important;}\n.cd-root.cd-home-view .cd-home-transactions {margin-top:30px!important;}\n.cd-root.cd-home-view .cd-home-transactions .cd-section-title {margin:0 2px 16px!important;}\n.cd-root.cd-home-view .cd-home-transactions .cd-link {font-size:14px!important;color:#000!important;}\n.cd-root.cd-home-view .cd-home-history {border-radius:22px;background:linear-gradient(100deg,#f1f1f1,#eee);min-height:68px;}\n.cd-root.cd-home-view .cd-home-history .cd-transaction-button {padding:12px 0;}\n.cd-root.cd-home-view .cd-bottom {background:white!important;border-top:1px solid #f1f1f1!important;padding:10px 5px max(10px,env(safe-area-inset-bottom))!important;}\n.cd-root.cd-home-view .cd-bottom button {color:#9aa6b5!important;gap:4px!important;font-size:12px!important;line-height:17px!important;font-weight:400!important;}\n.cd-root.cd-home-view .cd-bottom button[aria-current=page] {color:black!important;font-weight:500!important;}\n.cd-root.cd-home-view .cd-bottom button[aria-current=page]::before {background:black!important;width:20px!important;height:3px!important;}\n.cd-root.cd-home-view .cd-bottom svg {width:25px!important;height:25px!important;}\n"}</style>
      <style>{`
        .cd-root .cd-service-icon svg { display:block; width:29px; height:29px; }
        .cd-root .cd-bottom button > span { display:grid; place-items:center; width:30px; height:30px; }
        .cd-root .cd-bottom svg { display:block; width:26px; height:26px; }
      `}</style>
      <style>{`
.cd-root.cd-reference-view {font-family:Outfit,system-ui,sans-serif;--cd-bg:#f8f9fb;--cd-text:#121a27;--cd-muted:#929ba6;--cd-line:#e8eaed;}
.cd-root.cd-reference-view[data-mode=dark]{--cd-bg:#10151e;--cd-card:#1a2230;--cd-text:#f4f6fb;--cd-muted:#a6b1bf;--cd-line:#303c4f;}
.cd-root.cd-reference-view .cd-shell {max-width:480px;}
.cd-root.cd-reference-view .cd-content {padding:18px 20px 110px;}
.cd-root.cd-reference-view .cd-header:not(.cd-header-home){position:relative;justify-content:center;border:0;background:var(--cd-bg);padding:20px;height:72px;}
.cd-root.cd-reference-view .cd-header h1{font-size:22px;font-weight:500;margin:0;}
.cd-root.cd-reference-view .cd-page-back {position:absolute;left:14px;top:12px;font-size:34px;line-height:44px;background:none;border:0;color:inherit;}
.cd-root.cd-reference-view .cd-card{border:0;border-radius:20px;padding:20px;margin-bottom:16px;box-shadow:0 6px 26px #17203003;}
.cd-root.cd-reference-view h2{font-weight:500;font-size:17px;}
.cd-root.cd-reference-view h2 > svg{width:16px;height:16px;vertical-align:middle;margin-right:6px;}
.cd-root.cd-reference-view .cd-sr-only{position:absolute;width:1px;height:1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;}
.cd-root.cd-reference-view .cd-fields{gap:16px;}
.cd-root.cd-reference-view .cd-fields input,.cd-root.cd-reference-view .cd-fields select {background:var(--cd-bg);border:0;min-height:49px;border-radius:10px;padding:12px;font-size:14px;}
.cd-root.cd-reference-view .cd-fields label{font-size:12px;gap:8px;}
.cd-root.cd-reference-view .cd-primary{background:var(--cd-brand);color:var(--cd-on-brand);border-radius:14px;min-height:48px;font-weight:500;}
.cd-root.cd-reference-view .cd-chips {gap:9px;}
.cd-root.cd-reference-view .cd-chips button{font-size:12px;font-weight:400;border-radius:10px;padding:9px 16px;min-height:38px;}
.cd-root.cd-reference-view .cd-service-tabs{display:grid;grid-template-columns:repeat(4,1fr);gap:0;overflow:visible;background:var(--cd-card);margin:-18px -20px 20px;border-radius:20px 20px 0 0;padding:0 8px;border-bottom:1px solid var(--cd-line);}
.cd-root.cd-reference-view .cd-service-tabs button{position:relative;display:flex;flex-direction:column;align-items:center;gap:7px;padding:14px 2px 18px;background:none;border:0;border-radius:0;color:var(--cd-muted);font-size:12px;}
.cd-root.cd-reference-view .cd-service-tabs svg{display:block;width:20px;height:20px;}
.cd-root.cd-reference-view .cd-service-tabs button[aria-pressed=true]{color:var(--cd-brand);background:none;}
.cd-root.cd-reference-view .cd-service-tabs button[aria-pressed=true]::after{content:"";position:absolute;bottom:0;left:32%;right:32%;height:3px;background:var(--cd-brand);border-radius:4px;}
.cd-root.cd-reference-view.cd-service-view .cd-bottom{display:none;}
.cd-root.cd-reference-view.cd-service-view .cd-content{padding-bottom:30px;}
.cd-root.cd-reference-view .cd-bottom{max-width:480px;background:var(--cd-card)!important;}
.cd-root.cd-reference-view .cd-bottom button[aria-current=page]{background:none!important;color:var(--cd-brand)!important;}
.cd-root.cd-reference-view .cd-bottom button[aria-current=page]::before{background:var(--cd-brand)!important;}
.cd-root.cd-reference-view .cd-wallet{border-radius:22px;background:var(--cd-brand);color:var(--cd-on-brand);padding:24px;}
.cd-root.cd-reference-view .cd-wallet-actions button{border-radius:30px;}
.cd-root.cd-reference-view .cd-account-row{border:0;padding:14px 0;gap:14px;min-height:76px;}
.cd-root.cd-reference-view .cd-account-row > span:nth-child(2){flex:1;min-width:0;}
.cd-root.cd-reference-view .cd-account-row strong{font-size:16px;font-weight:500;}
.cd-root.cd-reference-view .cd-account-row small{font-size:13px;line-height:1.5;color:var(--cd-muted);}
.cd-root.cd-reference-view .cd-account-row-icon{width:44px;height:44px;border-radius:13px;background:var(--cd-bg);color:var(--cd-text);font-size:25px;display:grid;place-items:center;flex-shrink:0;}
.cd-root.cd-reference-view .cd-account-row-icon svg{width:22px;height:22px;}
.cd-root.cd-reference-view .cd-logout{border:0;color:#df535c;background:#df535c0c;border-radius:16px;margin-top:10px;}
.cd-root.cd-reference-view .cd-switch{width:52px;height:32px;border-radius:24px;background:#e0e6ed;position:relative;flex:0 0 52px;}
.cd-root.cd-reference-view .cd-switch:after{content:"";position:absolute;width:23px;height:23px;left:5px;top:4.5px;background:#96a4b8;border-radius:50%;}
.cd-root.cd-reference-view .cd-switch.is-on{background:var(--cd-brand);}
.cd-root.cd-reference-view .cd-switch.is-on:after{left:24px;background:var(--cd-on-brand);}
.cd-root.cd-reference-view .cd-reward-tabs{display:grid;grid-template-columns:repeat(3,1fr);border-bottom:1px solid var(--cd-line);margin:0 -20px 24px;padding:0 12px;}
.cd-root.cd-reference-view .cd-reward-tabs button{position:relative;border:0;background:none;color:var(--cd-muted);border-radius:0;padding:12px 3px 16px;}
.cd-root.cd-reference-view .cd-reward-tabs button[aria-pressed=true]{color:var(--cd-brand);background:none;}
.cd-root.cd-reference-view .cd-reward-tabs button[aria-pressed=true]:after{content:"";position:absolute;bottom:0;height:3px;border-radius:3px;background:var(--cd-brand);left:20%;right:20%;}
.cd-root.cd-reference-view .cd-referral-card{background:var(--cd-secondary);color:var(--cd-on-secondary);padding:28px 20px;border-radius:22px;text-align:center;margin-bottom:24px;}
.cd-root.cd-reference-view .cd-referral-card > svg{width:48px;height:48px;}
.cd-root.cd-reference-view .cd-referral-step{display:flex;gap:16px;padding:18px 0;align-items:center;}
.cd-root.cd-reference-view .cd-referral-step > span{display:grid;place-items:center;background:var(--cd-brand);color:var(--cd-on-brand);width:42px;height:42px;border-radius:12px;flex:0 0 42px;}
.cd-root.cd-reference-view .cd-account-sheet{font-family:Outfit,system-ui,sans-serif;max-width:480px;width:100%;border-radius:24px 24px 0 0;}
.cd-root.cd-reference-view .cd-home-avatar img{width:100%;height:100%;object-fit:contain;}
/* Provider theme takes priority over the old fixed reference colors. */
.cd-root.cd-reference-view.cd-home-view .cd-header-home,.cd-root.cd-reference-view.cd-home-view .cd-shell{background:var(--cd-secondary)!important;color:var(--cd-on-secondary)!important;}
.cd-root.cd-reference-view.cd-home-view .cd-content{background:var(--cd-bg)!important;}
.cd-root.cd-reference-view.cd-home-view .cd-wallet{background:var(--cd-brand)!important;color:var(--cd-on-brand)!important;}
.cd-root.cd-reference-view.cd-home-view .cd-wallet .cd-between,.cd-root.cd-reference-view.cd-home-view .cd-wallet-actions button{color:var(--cd-on-brand)!important;}
.cd-root.cd-reference-view.cd-home-view .cd-wallet-actions button{background:color-mix(in srgb,var(--cd-on-brand) 16%,transparent)!important;}
.cd-root.cd-reference-view.cd-home-view .cd-home-bell,.cd-root.cd-reference-view.cd-home-view .cd-home-avatar{background:color-mix(in srgb,var(--cd-on-secondary) 14%,transparent)!important;color:var(--cd-on-secondary)!important;}
.cd-root.cd-reference-view.cd-home-view .cd-home-welcome small{color:var(--cd-on-secondary)!important;opacity:.7!important;}
.cd-root.cd-reference-view.cd-home-view .cd-service-icon{color:var(--cd-brand)!important;}
`}</style>
      <div className="cd-shell">
        <header className={`cd-header${!service && tab === "home" ? " cd-header-home" : ""}`}>
          {!service && tab === "home" ? <>
            <button className="cd-home-avatar" onClick={() => go("profile")} aria-label="Open profile">{props.logoUrl && props.logoUrl !== failedLogo ? <img src={props.logoUrl} alt="" onError={() => setFailedLogo(props.logoUrl)}/> : customerName.slice(0, 1).toUpperCase()}</button>
            <div className="cd-home-welcome"><small>{greeting()}</small><strong>Welcome</strong></div>
            <button className="cd-home-bell" aria-label="Open notifications" onClick={() => setAccountSheet("notifications")}><HomeIcon name="bell"/></button>
          </> : <>
            {service && <button type="button" className="cd-page-back" aria-label="Back to Home" onClick={() => setService(null)}>‹</button>}
            <h1>{service ? "Bill Payments" : tab === "rewards" ? "Refer & Earn" : tab === "wallet" ? "Wallet" : "Profile"}</h1>
          </>}
        </header>

        <main className="cd-content">
          {walletError && <section className="cd-card" role="alert"><h2>Could not load wallet</h2><p>{walletError}</p><button disabled={walletBusy} onClick={() => void refreshWallet(false)}>Retry Wallet</button></section>}
          {catalogLoading && <p role="status" className="cd-muted">Loading your provider’s services…</p>}
          {catalogError && <section className="cd-card" role="alert"><h2>Could not load services</h2><p>{catalogError}</p><button onClick={() => setRefresh((r) => r + 1)}>Retry</button></section>}

          {service ? (
            <>

              <div className="cd-service-tabs" aria-label="Bill payment services">
                {services.map((s) => <button key={s.name} aria-pressed={service === s.name} onClick={() => open(s.name)}><span aria-hidden="true">{s.icon}</span>{s.name}</button>)}
              </div>

              {!catalogLoading && !catalogError && !serviceEnabled(service) ? (
                <section className="cd-card"><h2>Service unavailable</h2><p>This service is not enabled by your provider.</p></section>
              ) : service === "Data" || service === "Airtime" ? (
                <>
                  <section className="cd-card">
                    <h2><AppIcon name="data"/> Network Provider</h2>
                    <div className="cd-chips">{networks.map((n) => <button key={n} aria-pressed={network === n} onClick={() => { setNetwork(n); setPlanId(""); setDataType("all"); }}>{n}</button>)}</div>
                  </section>
                  {service === "Data" && <section className="cd-card cd-fields"><h2>Data Type</h2>                        <label><span className="cd-sr-only">Data Type</span>
                          <select value={dataType} onChange={(e) => { setDataType(e.target.value); setPlanId(""); }} disabled={catalogLoading || !!catalogError || !types.length}>
                            <option value="all">All types</option>
                            {types.map((t) => <option key={t} value={t}>{t}</option>)}
                          </select>
                        </label>
</section>}
                  <section className="cd-card cd-fields">
                    <h2>Purchase Details</h2>
                    <label>Phone Number<input type="tel" autoComplete="tel" placeholder="08012345678" value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
                    {service === "Data" ? (
                      <>
                        <label>Data Plan
                          <select value={selectedPlan?.id ?? ""} onChange={(e) => setPlanId(e.target.value)} disabled={catalogLoading || !!catalogError || !availablePlans.length}>
                            <option value="">{catalogLoading ? "Loading plans…" : "Select a plan"}</option>
                            {availablePlans.map((p) => <option key={p.id} value={p.id}>{p.plan_name} · {money(p.selling_price)}{p.validity ? ` · ${p.validity}` : ""}</option>)}
                          </select>
                        </label>
                        {!catalogLoading && !catalogError && !availablePlans.length && <p className="cd-muted">No available plans for this network and type.</p>}
                        
                      </>
                    ) : (
                      <>
                        <label>Amount (₦)<input type="number" min="1" step="1" placeholder="Enter amount" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
                        <div className="cd-chips">{[100, 200, 500, 1000, 2000, 5000].map((a) => <button key={a} aria-pressed={amount === String(a)} onClick={() => setAmount(String(a))}>₦{a.toLocaleString()}</button>)}</div>
                      </>
                    )}
                  </section>
                  <div>
                    {service === "Data" && props.customerPinDb ? <DataPurchaseSheet db={props.customerPinDb} businessId={props.businessId} plan={selectedPlan} phone={phone} onRefresh={() => { void refreshWallet(); }}/> : <button className="cd-primary" disabled>Purchases unavailable</button>}
                  </div>
                </>
              )  : service === "Cable TV" ? <>
                <section className="cd-card"><h2>Select Provider</h2><div className="cd-chips">{["DSTV", "GOTV", "StarTimes", "ShowMax"].map(name => <button key={name} aria-pressed={cableProvider === name} onClick={() => setCableProvider(name)}>{name}</button>)}</div></section>
                <section className="cd-card cd-fields"><h2>Subscription Details</h2><label>Smart Card Number<input inputMode="numeric" autoComplete="off" placeholder="Enter smart card number" value={smartCard} maxLength={30} onChange={e => setSmartCard(e.target.value.replace(/[^0-9]/g, ""))}/></label><label>Select Package<select disabled><option>Packages are not available yet</option></select></label></section><p className="cd-muted">Your provider is preparing cable subscriptions.</p><button className="cd-primary" disabled>Subscribe — unavailable</button>
              </> : <>
                <section className="cd-card cd-fields"><h2>Electricity Details</h2><label>Electricity Provider<select disabled><option>Providers are not available yet</option></select></label><label>Meter Type<select value={meterType} onChange={e => setMeterType(e.target.value)}><option value="prepaid">Prepaid</option><option value="postpaid">Postpaid</option></select></label><label>Meter Number<input inputMode="numeric" placeholder="Enter meter number" maxLength={30} value={meter} onChange={e => setMeter(e.target.value.replace(/[^0-9]/g, ""))}/></label></section><button className="cd-primary" disabled>Verify Meter Number</button><p className="cd-muted">Meter verification will open when your provider connects electricity services.</p>
              </>}
            </>
          ) : (
            <>
              {tab === "home" && <>
                {walletCard}
                <section className="cd-announcement"><span aria-hidden="true"><HomeIcon name="tag"/></span><div><strong>{["Manage your everyday payments", "Airtime and data from your provider", "Fund your wallet by bank transfer", "View your wallet activity in History"][bannerIndex]}</strong></div></section>
                <div className="cd-banner-dots" aria-label="Announcements">{[0,1,2,3].map(index => <button key={index} type="button" aria-label={`Show announcement ${index + 1}`} aria-pressed={bannerIndex === index} onClick={() => setBannerIndex(index)}/>)}</div>
                <section>
                  <div className="cd-section-title"><h2><HomeIcon name="grid"/> Quick Actions</h2></div>
                  <div className="cd-services">{services.map((s) => <button key={s.name} onClick={() => open(s.name)}><span className="cd-service-icon" aria-hidden="true">{s.icon}</span><strong>{s.name === "Data" ? "Buy Data" : s.name}</strong><small>{catalogLoading ? "Loading…" : catalogError ? "Unavailable" : serviceEnabled(s.name) ? s.detail : "Not enabled"}</small></button>)}</div>
                </section>
                <section className="cd-home-transactions"><div className="cd-section-title"><h2><HomeIcon name="receipt"/> Recent Transactions</h2><button className="cd-link" onClick={() => go("wallet")}>See All</button></div><div className="cd-home-history">{history(true)}</div></section>
              </>}

              {tab === "wallet" && <>
                
                {walletCard}
                {wallet?.status === "not_created" && <section className="cd-card"><h2>Set up your wallet</h2><p>This creates your wallet account with {props.businessName}. No payment is collected.</p><button className="cd-primary" disabled={walletBusy} onClick={() => void refreshWallet(true)}>Set Up Wallet</button></section>}
                <section id="cd-wallet-history" className="cd-card"><div className="cd-section-title"><h2>Wallet activity</h2><button className="cd-link" disabled={walletBusy} onClick={() => void refreshWallet(false)}>Refresh Balance</button></div>{history()}</section>
              </>}

              {tab === "rewards" && <>
                
                <div className="cd-reward-tabs" aria-label="Rewards sections">{["Overview", "History", "Rewards"].map(name => <button key={name} aria-pressed={rewardTab === name} onClick={() => setRewardTab(name)}>{name}</button>)}</div>
                {rewardTab === "Overview" ? <>
                  <section className="cd-referral-card"><AppIcon name="rewards"/><h2>Your Referral Code</h2><p>Referrals are not enabled yet.</p><button disabled>Share referral link</button></section>
                  <section className="cd-card"><h2>How Referrals Work</h2>{[["Share Your Code", "When referrals open, share your personal link with friends and family."], ["Friend Registers", "Your friend registers with your provider using your link."], ["Earn Rewards", "Your provider’s published reward rules will explain eligibility and payouts."]].map(([title, text], i) => <div className="cd-referral-step" key={title}><span>{i + 1}</span><div><h3>{title}</h3><p>{text}</p></div></div>)}</section>
                </> : <section className="cd-card cd-empty"><AppIcon name="rewards"/><h2>{rewardTab === "History" ? "Referral history" : "Your rewards"}</h2><p>Your provider has not enabled the referral programme yet.</p></section>}

              </>}

              {tab === "profile" && <>
                
                <section className="cd-card cd-account-menu"><h2>Account</h2>
                  <button type="button" className="cd-account-row" onClick={() => setAccountSheet("profile")}><span className="cd-account-row-icon"><AppIcon name="profile"/></span><span><strong>Edit Profile</strong><small>Update your personal information</small></span><span aria-hidden="true">›</span></button>
                  <button type="button" className="cd-account-row" onClick={() => setAccountSheet("pin")}><span className="cd-account-row-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><rect x="5" y="10" width="14" height="12" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4M12 15v3"/></svg></span><span><strong>Transaction PIN</strong><small>Manage your transaction PIN</small></span><span aria-hidden="true">›</span></button>
                  <button type="button" className="cd-account-row" onClick={() => setAccountSheet("password")}><span className="cd-account-row-icon" aria-hidden="true">•••</span><span><strong>Change Password</strong><small>Update your login password</small></span><span aria-hidden="true">›</span></button>
                </section>

                {accountSheet && accountSheet !== "notifications" && <AccountSheet title={accountSheet === "profile" ? "Edit Profile" : accountSheet === "password" ? "Change Password" : "Transaction PIN"} busy={sheetBusy} onClose={() => setAccountSheet(null)}>
                  {accountSheet === "profile" && (props.loadProfile && props.saveProfile ? <ProfileEditor key={props.businessId} businessId={props.businessId} load={props.loadProfile} save={props.saveProfile} onSaved={setProfileName} onBusy={setSheetBusy}/> : <p>Profile editing is being connected.</p>)}
                  {accountSheet === "password" && (props.changePassword && props.requestPasswordCode ? <PasswordSettings change={props.changePassword} requestCode={props.requestPasswordCode} onBusy={setSheetBusy}/> : <p>Password settings are being connected.</p>)}
                  {accountSheet === "pin" && (props.customerPinDb ? <CustomerPinSettings key={props.businessId} db={props.customerPinDb} businessId={props.businessId} onBusy={setSheetBusy}/> : <p>PIN settings are unavailable. Please reload the app.</p>)}
                </AccountSheet>}

                <section className="cd-card cd-account-menu"><h2>My Provider</h2>
                  <div className="cd-account-row"><span className="cd-account-row-icon"><AppIcon name="home"/></span><span><strong>{props.businessName}</strong><small>Your service provider</small></span></div>
                  <div className="cd-account-row"><span className="cd-account-row-icon"><HomeIcon name="grid"/></span><span><strong>{props.businessName}</strong><small>App name</small></span></div>
                  <div className="cd-account-row"><span className="cd-account-row-icon"><AppIcon name="profile"/></span><span><strong>WhatsApp Support</strong><small>Support contact has not been configured</small></span></div>
                  <div className="cd-account-row"><span className="cd-account-row-icon">☆</span><span><strong>Rate Provider</strong><small>Ratings are not available yet</small></span></div>
                </section>
                <section className="cd-card cd-account-menu"><h2>Preferences</h2>
                  <button type="button" className="cd-account-row" disabled={!props.onAppearanceChange} onClick={() => props.onAppearanceChange?.((props.appearance ?? "light") === "dark" ? "light" : "dark")}>
                    <span className="cd-account-row-icon">☼</span><span><strong>Dark Mode</strong><small>{props.appearance === "dark" ? "Dark theme enabled" : "Light theme enabled"}</small></span><span role="switch" aria-checked={props.appearance === "dark"} className={`cd-switch ${props.appearance === "dark" ? "is-on" : ""}`}/>
                  </button>
                  <div className="cd-account-row"><span className="cd-account-row-icon"><HomeIcon name="bell"/></span><span><strong>Notifications</strong><small>Push notifications are not connected yet</small></span><span className="cd-switch" aria-hidden="true"/></div>
                  <div className="cd-account-row"><span className="cd-account-row-icon">◎</span><span><strong>Biometric Auth</strong><small>Biometric sign-in is not connected yet</small></span><span className="cd-switch" aria-hidden="true"/></div>
                </section>
                <button className="cd-logout" disabled={props.busy} onClick={() => void props.onLogout()}>{props.busy ? "Signing out…" : "Logout"}</button>
              </>}
            </>
          )}
        </main>

        {accountSheet === "notifications" && <AccountSheet title="Notifications" busy={false} onClose={() => setAccountSheet(null)}><div className="cd-empty"><h3>Notifications are coming soon</h3><p>You can view your completed wallet activity in History.</p></div></AccountSheet>}

        <nav className="cd-bottom" aria-label="Customer navigation">
          {([
            { id: "home", label: "Home", icon: "⌂" },
            { id: "wallet", label: "Wallet", icon: "▣" },
            { id: "rewards", label: "Rewards", icon: "◇" },
            { id: "profile", label: "Profile", icon: "♙" },
          ] as const).map((t) => <button key={t.id} aria-current={!service && tab === t.id ? "page" : undefined} onClick={() => go(t.id)}><span aria-hidden="true"><AppIcon name={t.id} /></span>{t.label}</button>)}
        </nav>
      </div>
    </div>
  );
}
// END OF FILE