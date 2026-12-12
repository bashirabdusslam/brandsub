import {useLoginCooldown} from "./useLoginCooldown";
import {stopCustomerPush} from "./useCustomerNotifications";
import { chooseGuestStore, isDefaultOfficialEntry, officialStore } from "./customerStoreEntry";
import { useProviderAppTheme } from "./useProviderAppTheme";
import "./LunoSubTheme.css";
import "./KasuwaTheme.css";
import "./CustomerBiometric.css";
import { useCustomerBiometricLock } from "./useCustomerBiometricLock";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { customerDb } from "./customerAuthClient";
import type { User } from "@supabase/supabase-js";
import "./BrandSubCustomerPortal.css";
import { useProviderSystemTheme } from "./useProviderSystemTheme";
import { useProviderLauncher } from "./useProviderLauncher";
import { useInstallProvider, markInstallProviderApplied } from "./useInstallProvider";
import { useCustomerBrowserNavigation } from "./useCustomerBrowserNavigation";
import { useCustomerAndroidBack } from "./useCustomerAndroidBack";
import BrandSubCustomerDashboard from "./BrandSubCustomerDashboard";
import JoinProviderPanel from "./JoinProviderPanel";
import type { JoinableProvider } from "./JoinProviderPanel";
import type { ProviderEntryLink } from "./customerStoreEntry";
import brandSubMark from "./assets/brandsub-mark.png";

type Step =
  | "landing"
  | "register"
  | "login"
  | "verify"
  | "complete"
  | "account";

type Provider = {
  business_id: string;
  business_name: string;
  business_slug: string;
  primary_color?: string | null;
  secondary_color?: string | null;
  accent_color?: string | null;
  logo_url?: string | null;
  logo_path?: string | null;
  brand_name?: string | null;
  branding?: Record<string, unknown> | null;
  theme?: Record<string, unknown> | null;
  [key: string]: unknown;
};

type Account = {
  id: string;
  business_id: string;
  user_id: string;
  display_name: string;
  account_status: "active" | "blocked";
  created_at: string;
};

type FormFields = {
  name: string;
  username: string;
  phone: string;
  email: string;
  password: string;
  confirmPassword: string;
};

const emptyForm: FormFields = {
  name: "",
  username: "",
  phone: "",
  email: "",
  password: "",
  confirmPassword: "",
};

function errorMessage(value: unknown): string {
  const detail = value && typeof value === "object" ? value as Record<string, unknown> : null;
  const text = value instanceof Error ? value.message
    : typeof detail?.message === "string" ? detail.message : "";
  if (text.includes("brandsub_customer_username_global_unique") ||
      (detail?.code === "23505" && /username/i.test(text))) {
    return "Username already taken. Choose another username.";
  }
  return text || "Something went wrong. Please try again.";
}

function isRecord(
  value: unknown
): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

function isProvider(value: unknown): value is Provider {
  return (
    isRecord(value) &&
    typeof value.business_id === "string" &&
    typeof value.business_name === "string" &&
    typeof value.business_slug === "string"
  );
}

function isAccount(value: unknown): value is Account {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.business_id === "string" &&
    typeof value.user_id === "string" &&
    typeof value.display_name === "string" &&
    (
      value.account_status === "active" ||
      value.account_status === "blocked"
    )
  );
}

function firstString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  return null;
}

function validHex(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const hex = value.trim();

  if (!/^#(?:[\da-fA-F]{3}|[\da-fA-F]{6})$/.test(hex)) {
    return null;
  }

  if (hex.length === 4) {
    return (
      "#" +
      [...hex.slice(1)]
        .map((char) => char + char)
        .join("")
        .toLowerCase()
    );
  }

  return hex.toLowerCase();
}

function hexRgb(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

function blendHex(
  source: string,
  target: string,
  fraction: number
): string {
  const a = hexRgb(source);
  const b = hexRgb(target);

  const blend = (index: 0 | 1 | 2): string => {
    const value = Math.round(
      a[index] * (1 - fraction) +
      b[index] * fraction
    );

    return value.toString(16).padStart(2, "0");
  };

  return `#${blend(0)}${blend(1)}${blend(2)}`;
}

function readableForeground(background: string): string {
  const [red, green, blue] = hexRgb(background);

  const linear = (value: number): number => {
    const x = value / 255;

    return x <= 0.04045
      ? x / 12.92
      : ((x + 0.055) / 1.055) ** 2.4;
  };

  const luminance =
    0.2126 * linear(red) +
    0.7152 * linear(green) +
    0.0722 * linear(blue);

  return luminance > 0.179
    ? "#13213b"
    : "#ffffff";
}

function safeLogoUrl(value: unknown): string | null {
  if (
    typeof value !== "string" ||
    value.length > 2048
  ) {
    return null;
  }

  try {
    const url = new URL(value);

    return url.protocol === "https:"
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

function getBrand(provider: Provider | null): {
  name: string;
  logo: string | null;
  css: CSSProperties;
  custom: boolean;
} {
  const data: Record<string, unknown> = provider ?? {};

  const branding = isRecord(data.branding)
    ? data.branding
    : {};

  const theme = isRecord(data.theme)
    ? data.theme
    : {};

  const settings = isRecord(data.brand_settings)
    ? data.brand_settings
    : {};

  const primary =
    validHex(
      firstString(
        data.primary_color,
        data.brand_primary_color,
        data.theme_color,
        branding.primary_color,
        branding.primaryColor,
        branding.primary,
        theme.primary_color,
        theme.primaryColor,
        theme.primary,
        settings.primary_color,
        settings.primaryColor
      )
    ) ?? "#2839e8";

  const secondary =
    validHex(
      firstString(
        data.secondary_color,
        data.brand_secondary_color,
        branding.secondary_color,
        branding.secondaryColor,
        branding.secondary,
        theme.secondary_color,
        theme.secondaryColor,
        theme.secondary,
        settings.secondary_color,
        settings.secondaryColor
      )
    ) ?? "#101f4b";

  const accent =
    validHex(
      firstString(
        data.accent_color,
        branding.accent_color,
        branding.accentColor,
        theme.accent_color,
        theme.accentColor
      )
    ) ?? primary;

  const logo = safeLogoUrl(
    firstString(
      data.logo_url,
      data.business_logo_url,
      data.brand_logo_url,
      branding.logo_url,
      branding.logoUrl,
      branding.logo,
      theme.logo_url,
      settings.logo_url
    )
  );

  const name =
    firstString(
      data.brand_name,
      branding.brand_name,
      branding.brandName,
      data.business_name
    ) ?? "BrandSub";

  const css = {
    "--cp-primary": primary,
    "--cp-secondary": secondary,
    "--cp-on-secondary": readableForeground(secondary),
    "--cp-primary-rgb": hexRgb(primary).join(", "),
    "--cp-primary-soft": blendHex(
      primary,
      "#ffffff",
      0.91
    ),
    "--cp-primary-border": blendHex(
      primary,
      "#ffffff",
      0.75
    ),
    "--cp-on-primary": readableForeground(primary),
    "--cp-dark": blendHex(
      secondary,
      "#0d1939",
      0.65
    ),
    "--cp-accent": accent,
    "--cp-hero-start": blendHex(
      secondary,
      "#0d1939",
      0.72
    ),
    "--cp-hero-mid": blendHex(
      primary,
      "#121b45",
      0.45
    ),
    "--cp-hero-end": blendHex(
      primary,
      "#101a44",
      0.12
    ),
  } as CSSProperties;

  return {
    name,
    logo,
    css,
    custom:
      primary !== "#2839e8" ||
      secondary !== "#101f4b" ||
      !!logo,
  };
}

const rememberedProviderKey = "brandsub-customer-provider-v1";
function readRememberedProvider(): Provider | null {
  try {
    const value = JSON.parse(localStorage.getItem(rememberedProviderKey) ?? "null");
    const requestedSlug = new URLSearchParams(window.location.search).get("provider");
    if (isProvider(value) && (!requestedSlug || value.business_slug === requestedSlug)) return value;
  } catch { /* Start without remembered branding if storage is unavailable. */ }
  return null;
}

export default function BrandSubCustomerPortal() {
  const [appearance, setAppearance] = useState<"light" | "dark">(() => {
    try {
      const saved = localStorage.getItem("brandsub-customer-appearance");
      if (saved === "light" || saved === "dark") return saved;
    } catch { /* Use the device preference when storage is unavailable. */ }
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });
  useEffect(() => {
    try { localStorage.setItem("brandsub-customer-appearance", appearance); } catch { /* Theme still works for this visit. */ }
  }, [appearance]);
  const [step, setStep] = useState<Step>(() => new URLSearchParams(window.location.search).get("screen") === "register" ? "register" : "login");
  const [restoringSession, setRestoringSession] = useState(true);
  const installReferral = useInstallProvider();
  const [installSelectionReady, setInstallSelectionReady] = useState(false);
  const [downloadProviderSlug, setDownloadProviderSlug] = useState<string | null>(null);
  const installChoiceHandled = useRef(false);
  const defaultOfficialEntry = useRef(isDefaultOfficialEntry(new URLSearchParams(window.location.search), readRememberedProvider()?.business_slug));

  const [loginIdentifier, setLoginIdentifier] = useState("");
  const [loginKind, setLoginKind] = useState<"Phone" | "Username" | "Email">("Phone");
  const loginLock = useRef(false);
  const loginCooldown = useLoginCooldown();
  const registrationIntent = useRef(Boolean(new URLSearchParams(window.location.search).get("provider")));

  // A selected provider is a portal boundary, never permission to access an account.
  const [portalProviderSlug, setPortalProviderSlug] = useState<string | null>(() =>
    new URLSearchParams(window.location.search).get("provider") || readRememberedProvider()?.business_slug || null
  );

  const [providers, setProviders] =
    useState<Provider[]>([]);

  const [provider, setProvider] =
    useState<Provider | null>(readRememberedProvider);

  useEffect(() => {
    if (!provider) return;
    try { localStorage.setItem(rememberedProviderKey, JSON.stringify(provider)); }
    catch { /* Branding still works for the current visit. */ }
  }, [provider]);

  const [form, setForm] =
    useState<FormFields>(emptyForm);

  const [user, setUser] =
    useState<User | null>(null);
  const biometric = useCustomerBiometricLock(user?.id ?? null);

  const [account, setAccount] =
    useState<Account | null>(null);

  const [loadingProviders, setLoadingProviders] =
    useState(true);

  const [checkingAccount, setCheckingAccount] =
    useState(false);

  const [busy, setBusy] = useState(false);
  const [joinScreen, setJoinScreen] = useState<"register" | "login" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  useCustomerBrowserNavigation({
    scope: `customer-auth:${portalProviderSlug ?? "entry"}`,
    snapshot: { step },
    enabled: !restoringSession && !user,
    restore: (value) => {
      if (busy || loginLock.current) return false;
      if (!value || typeof value !== "object" || !("step" in value)) return false;
      const next = value.step;
      if (next !== "landing" && next !== "login" && next !== "register" && next !== "verify") return false;
      setStep(next);
      setShowPassword(false);
      setError("");
      setNotice("");
      return true;
    },
  });


  useCustomerAndroidBack(() => {
    if (joinScreen) { setJoinScreen(null); return true; }
    if (busy || restoringSession || checkingAccount || loginLock.current) return true;
    // Keep incomplete verification/profile completion in the current safe flow.
    if (user && (step === "complete" || step === "verify")) return true;
    if (step === "register" || step === "landing" || step === "verify") {
      setStep("login");
      setError("");
      setNotice("");
      setShowPassword(false);
      return true;
    }
    return false;
  });


  const [resolvedLogo, setResolvedLogo] = useState<{ key: string; url: string } | null>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("brandsub-customer-logo-v1") ?? "null");
      if (saved && typeof saved.key === "string" && typeof saved.url === "string" && saved.expiresAt > Date.now() && saved.url.startsWith("https://")) return {key:saved.key,url:saved.url};
    } catch { /* Fetch the logo normally. */ }
    return null;
  });
  const logoKey = `${provider?.business_id ?? ""}:${provider?.logo_path ?? ""}`;
  useEffect(() => {
    let cancelled = false;
    const path = provider?.logo_path;
    const id = provider?.business_id;
    if (!id || !path || path.split("/")[0] !== id) return;
    const refreshLogo = async () => {
      try {
        const result = await customerDb.storage.from("brandsub-logos").createSignedUrl(path, 900);
        if (!cancelled) {
          const logo = !result.error && result.data?.signedUrl ? {key:logoKey,url:result.data.signedUrl} : null;
          setResolvedLogo(logo);
          if (logo) {
            try { localStorage.setItem("brandsub-customer-logo-v1", JSON.stringify({...logo,expiresAt:Date.now()+14*60*1000})); } catch { /* Logo remains visible for this visit. */ }
          }
        }
      } catch { if (!cancelled) setResolvedLogo(null); }
    };
    void refreshLogo();
    const timer = window.setInterval(() => void refreshLogo(), 10 * 60 * 1000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [provider?.business_id, provider?.logo_path, logoKey]);
  const brand = useMemo(
    () => getBrand(provider ? { ...provider, logo_url: resolvedLogo?.key === logoKey ? resolvedLogo.url : provider.logo_url } : null),
    [provider, resolvedLogo, logoKey]
  );

  const appTheme = useProviderAppTheme(customerDb, provider?.business_id);
  const appearanceKey = `${provider?.business_id ?? "default"}:${appTheme.theme}`;
  const [appearanceReadyFor, setAppearanceReadyFor] = useState("");
  useEffect(() => {
    if (!appTheme.ready) return;
    let preferred: "light" | "dark" = appTheme.theme === "lunosub" ? "dark" : "light";
    try {
      const saved = localStorage.getItem(`brandsub-layout-appearance:${appearanceKey}`);
      const legacy = localStorage.getItem("brandsub-customer-appearance");
      if (saved === "light" || saved === "dark") preferred = saved;
      else if (appTheme.theme === "brandsub" && (legacy === "light" || legacy === "dark")) preferred = legacy;
    } catch { /* Keep the layout's default appearance. */ }
    setAppearance(preferred); setAppearanceReadyFor(appearanceKey);
  }, [appearanceKey, appTheme.ready, appTheme.theme]);
  function changeAppearance(mode: "light" | "dark") {
    try { localStorage.setItem(`brandsub-layout-appearance:${appearanceKey}`, mode); } catch { /* Appearance still changes for this visit. */ }
    setAppearance(mode);
  }

  const systemThemeColors = brand.css as CSSProperties & Record<string, string>;
  // Extend the provider's header color into the status and gesture bars.
  useProviderSystemTheme(systemThemeColors["--cp-secondary"] || systemThemeColors["--cp-primary"] || "#0F172A");

  useProviderLauncher(provider?.business_id, !loadingProviders && !restoringSession && !checkingAccount);

  const activeName =
    provider?.business_name ?? "Your Provider";

  const loadProviders = useCallback(async () => {
    setLoadingProviders(true);

    try {
      const { data, error: rpcError } =
        await customerDb.rpc(
          "brandsub_list_public_providers",
          { p_search: "" }
        );

      if (rpcError) throw rpcError;

      if (!Array.isArray(data)) {
        throw new Error(
          "Invalid provider directory response."
        );
      }

      const directory = data.filter(isProvider);
      setProviders(directory);
      // The cached choice controls presentation only; refresh it from the server.
      setProvider(current => {
        const requested = new URLSearchParams(window.location.search).get("provider");
        if (requested) return directory.find(item => item.business_slug === requested) ?? null;
        if (!current) return null;
        const fresh = directory.find(item => item.business_id === current.business_id) ?? null;
        if (!fresh) {
          try { localStorage.removeItem(rememberedProviderKey); } catch { /* Storage unavailable. */ }
        }
        return fresh;
      });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoadingProviders(false);
    }
  }, []);

  useEffect(() => {
    void loadProviders();

    const {
      data: { subscription },
    } = customerDb.auth.onAuthStateChange(
      (_event, session) => {
        setUser(session?.user ?? null);
      }
    );

    void customerDb.auth
      .getSession()
      .then(({ data }) => {
        setUser(data.session?.user ?? null);
      })
      .catch((err: unknown) => {
        setError(errorMessage(err));
      })
      .finally(() => setRestoringSession(false));

    return () => subscription.unsubscribe();
  }, [loadProviders]);

  // Referrals select a published provider for a new registration only.
  // Authenticated accounts continue through the server's membership lookup below.
  useEffect(() => {
    if (!installReferral.ready || restoringSession || loadingProviders) return;
    if (user) {
      if (portalProviderSlug) {
        setProvider(providers.find(item => item.business_slug === portalProviderSlug) ?? null);
      }
      setDownloadProviderSlug(null);
      setInstallSelectionReady(true);
      installChoiceHandled.current = true;
      return;
    }
    if (installChoiceHandled.current) return;
    const params = new URLSearchParams(window.location.search);
    const remembered = readRememberedProvider();
    // With no explicit or remembered provider, the company store is the guest default.
    // A known provider link/referrer is still selected and validated by chooseGuestStore.
    const choice = chooseGuestStore(params, installReferral, remembered?.business_slug);
    const selected = providers.find(item => item.business_slug === choice.slug);
    if (!selected || (choice.slug === officialStore.slug && selected.business_id !== officialStore.id)) {
      setProvider(null);
      setPortalProviderSlug(choice.slug);
      setDownloadProviderSlug(choice.slug);
      setError(choice.slug === officialStore.slug
        ? "BrandSub is not available for registration yet. Please contact support."
        : "This business is currently unavailable. Please contact the business that sent your link.");
      installChoiceHandled.current = true;
      setInstallSelectionReady(true);
      return;
    }
    defaultOfficialEntry.current = choice.defaultOfficial;
    setDownloadProviderSlug(selected.business_slug);
    registrationIntent.current = true;
    setPortalProviderSlug(selected.business_slug);
    setProvider(selected);
    const url = new URL(window.location.href);
    url.searchParams.set("provider", selected.business_slug);
    if (choice.source === "official") {
      setStep("register");
      url.searchParams.set("screen", "register");
    }
    if (choice.defaultOfficial) url.searchParams.set("entry", "official");
    else url.searchParams.delete("entry");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    if (choice.source === "referrer") void markInstallProviderApplied(choice.slug);
    installChoiceHandled.current = true;
    setInstallSelectionReady(true);
  }, [installReferral.ready, installReferral.providerSlug, installReferral.consumed,
      restoringSession, loadingProviders, providers, user?.id, portalProviderSlug]);

  useEffect(() => {
    if (!installSelectionReady || user || provider || !providers.length) return;

    const slug = new URLSearchParams(
      window.location.search
    ).get("provider");

    if (!slug) return;

    const selected = providers.find(
      (item) => item.business_slug === slug
    );

    if (selected) {
      setProvider(selected);

      setStep((current) =>
        current === "landing"
          ? "register"
          : current
      );
    }
  }, [providers, provider, user, installSelectionReady]);

  useEffect(() => {
    if (!user || loadingProviders || !installSelectionReady) { setAccount(null); return; }
    let cancelled = false;
    setAccount(null);
    setCheckingAccount(true);
    const checkAccount = async () => {
      try {
        const { data: route, error: routeError } = await customerDb.rpc("brandsub_customer_login_provider");
        if (routeError) throw routeError;
        if (cancelled) return;
        let selected: Provider | null = null;
        const requested = portalProviderSlug
          ? providers.find(item => item.business_slug === portalProviderSlug) ?? null : null;
        if (portalProviderSlug && !requested) throw new Error("This provider is currently unavailable. Please contact support.");
        if (route?.success === true && typeof route.business_id === "string") {
          selected = providers.find(item => item.business_id === route.business_id) ?? null;
          if (!selected) throw new Error("Your provider is currently unavailable. Please contact support.");
          if (requested && selected.business_id !== requested.business_id && !defaultOfficialEntry.current) {
            throw new Error(`This account does not belong to ${requested.brand_name || requested.business_name}. Sign in with an account registered with this provider.`);
          }
        } else if (registrationIntent.current && provider && route?.message === "No active customer account was found.") {
          selected = provider;
        } else {
          throw new Error(typeof route?.message === "string" ? route.message : "Your customer provider could not be confirmed.");
        }
        defaultOfficialEntry.current = false;
        setPortalProviderSlug(selected.business_slug);
        setDownloadProviderSlug(null);
        setProvider(selected);
        const url = new URL(window.location.href);
        url.searchParams.delete("entry");
        url.searchParams.set("provider", selected.business_slug);
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);
        const { data, error: accountError } = await customerDb.rpc("get_brandsub_customer_account", { p_business_id: selected.business_id });
        if (accountError) throw accountError;
        if (cancelled) return;
        if (data === null && registrationIntent.current) { setStep("complete"); return; }
        if (!isAccount(data) || data.business_id !== selected.business_id || data.user_id !== user.id) throw new Error("Customer account verification failed.");
        if (data.account_status !== "active") throw new Error("This customer account is unavailable.");
        setAccount(data); setStep("account");
      } catch (err) {
        if (!cancelled) { setAccount(null); setStep("login"); setError(errorMessage(err)); }
      } finally { if (!cancelled) setCheckingAccount(false); }
    };
    void checkAccount();
    return () => { cancelled = true; };
  }, [user?.id, providers, loadingProviders, provider?.business_id, portalProviderSlug, installSelectionReady]);

  function updateField(
    field: keyof FormFields,
    value: string
  ) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));

    setError("");
  }

  function openAuthScreen(
    mode: "register" | "login"
  ) {
    setError("");
    setNotice("");
    registrationIntent.current = mode === "register";
    setStep(mode);
  }

  function openJoinProvider(mode: "register" | "login") {
    setError("");
    setNotice("");
    setJoinScreen(mode);
  }

  // Joining reloads into the same ?provider= entry a provider link uses, so the
  // existing published-provider checks and remembered-provider storage apply.
  function joinProvider(selected: JoinableProvider, link: ProviderEntryLink) {
    const full = providers.find(item => item.business_slug === selected.business_slug);
    if (!full) return;
    try { localStorage.setItem(rememberedProviderKey, JSON.stringify(full)); }
    catch { /* The ?provider= entry still selects it for this visit. */ }
    const query = new URLSearchParams({ provider: full.business_slug, screen: link.screen });
    window.location.replace(`/customer?${query.toString()}`);
  }

  async function register(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    registrationIntent.current = true;

    if (busy || loadingProviders || !installSelectionReady) return;

    if (downloadProviderSlug && provider?.business_slug !== downloadProviderSlug) {
      setError("Your download provider is unavailable. Please contact support.");
      return;
    }

    if (!provider) {
      setError(
        "Registration is currently unavailable. Please try again later."
      );
      return;
    }

    if (
      form.password.length < 8 ||
      form.password !== form.confirmPassword
    ) {
      setError(
        "Passwords must match and contain at least 8 characters."
      );
      return;
    }

    if (
      !/^[a-zA-Z0-9_]{3,24}$/.test(
        form.username.trim()
      )
    ) {
      setError(
        "Username must be 3–24 letters, numbers or underscores."
      );
      return;
    }

    if (
      !/^(0[789][01]\d{8}|234[789][01]\d{8})$/.test(
        form.phone.replace(/\s/g, "")
      )
    ) {
      setError("Enter a valid Nigerian phone number.");
      return;
    }

    defaultOfficialEntry.current = false;
    const signupUrl = new URL(window.location.href);
    signupUrl.searchParams.delete("entry");
    window.history.replaceState(window.history.state, "", signupUrl.pathname + signupUrl.search + signupUrl.hash);
    setBusy(true);
    setError("");
    setNotice("");

    try {
      const { data: usernameAvailable, error: usernameError } = await customerDb.rpc(
        "brandsub_customer_username_available",
        { p_username: form.username.trim().toLowerCase() },
      );
      if (usernameError || typeof usernameAvailable !== "boolean") {
        throw new Error("Unable to check your username. Please try again.");
      }
      if (!usernameAvailable) {
        throw new Error("Username already taken. Choose another username.");
      }

      const redirect = new URL(
        "/customer",
        "https://brandsub.vercel.app"
      );

      redirect.searchParams.set(
        "provider",
        provider.business_slug
      );
      redirect.searchParams.set("email_return", "1");

      const { data, error: authError } =
        await customerDb.auth.signUp({
          email: form.email.trim().toLowerCase(),
          password: form.password,
          options: {
            emailRedirectTo: redirect.toString(),
            data: {
              full_name: form.name.trim(),
              customer_username:
                form.username.trim().toLowerCase(),
              customer_phone: form.phone.trim(),
              customer_provider_slug: provider.business_slug,
              customer_provider_id: provider.business_id,
            },
          },
        });

      if (authError) throw authError;

      setForm((current) => ({
        ...current,
        password: "",
        confirmPassword: "",
      }));

      if (data.session) {
        setUser(data.session.user);
        setStep("complete");
      } else {
        setStep("verify");
        setNotice(
          "Check your email for a confirmation link. Then return and sign in."
        );
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loginLock.current || loginCooldown.remaining > 0) return;
    if (!loginIdentifier.trim() || !form.password) { setError("Enter your username, phone number or email and password."); return; }
    registrationIntent.current = false;
    loginLock.current = true; setBusy(true); setError(""); setNotice(""); setAccount(null);
    try {
      const { data, error: invokeError } = await customerDb.functions.invoke("brandsub-customer-login", {
        body: { identifier: loginIdentifier.trim(), password: form.password },
      });
      if (invokeError) {
        let message = "Could not sign in. Check your login details and try again.";
        if (invokeError.context instanceof Response) {
          try { const result = await invokeError.context.json(); loginCooldown.apply(result); if (typeof result?.message === "string") message = result.message; } catch { /* Keep safe message. */ }
        }
        throw new Error(message);
      }
      if (data?.success !== true || typeof data.business_id !== "string" || typeof data.user_id !== "string" || typeof data.session?.access_token !== "string" || typeof data.session?.refresh_token !== "string") throw new Error("The server did not confirm your login.");
      const selected = providers.find(item => item.business_id === data.business_id);
      if (!selected) throw new Error("Your provider is currently unavailable. Please contact support.");
      if (portalProviderSlug && selected.business_slug !== portalProviderSlug && !defaultOfficialEntry.current) {
        throw new Error(`This account does not belong to ${provider?.brand_name || provider?.business_name || portalProviderSlug}. Sign in with an account registered with this provider.`);
      }
      const { data: sessionData, error: sessionError } = await customerDb.auth.setSession({ access_token: data.session.access_token, refresh_token: data.session.refresh_token });
      if (sessionError) throw sessionError;
      if (sessionData.user?.id !== data.user_id) { await customerDb.auth.signOut({ scope: "local" }); throw new Error("Login session could not be confirmed."); }
      defaultOfficialEntry.current = false;
      setPortalProviderSlug(selected.business_slug);
      setDownloadProviderSlug(null);
      setProvider(selected); setUser(sessionData.user);
      setNotice("Signed in successfully.");
    } catch (err) { setError(errorMessage(err)); }
    finally {
      setForm(current => ({ ...current, password: "" }));
      loginLock.current = false; setBusy(false);
    }
  }

  async function completeRegistration(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!provider || !user || busy) return;

    setBusy(true);
    setError("");
    setNotice("");

    try {
      const name =
        form.name.trim() ||
        String(
          user.user_metadata?.full_name ?? ""
        ).trim();

      const username =
        form.username.trim() ||
        String(
          user.user_metadata?.customer_username ?? ""
        ).trim();

      const phone =
        form.phone.trim() ||
        String(
          user.user_metadata?.customer_phone ?? ""
        ).trim();

      const { data, error: rpcError } =
        await customerDb.rpc(
          "brandsub_customer_finish_registration",
          {
            p_business_id: provider.business_id,
            p_display_name: name,
            p_username: username,
            p_phone_number: phone,
          }
        );

      if (rpcError) throw rpcError;

      if (
        !data ||
        data.success !== true ||
        data.business_id !== provider.business_id
      ) {
        throw new Error(
          "The server did not confirm registration."
        );
      }

      const result = await customerDb.rpc(
        "get_brandsub_customer_account",
        {
          p_business_id: provider.business_id,
        }
      );

      if (result.error) throw result.error;

      if (
        !isAccount(result.data) ||
        result.data.user_id !== user.id ||
        result.data.business_id !== provider.business_id ||
        result.data.account_status !== "active"
      ) {
        throw new Error(
          "Customer account could not be verified."
        );
      }

      setAccount(result.data);
      setStep("account");

      setNotice(
        "Your customer account has been created successfully."
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    setError("");

    try {
      await stopCustomerPush();
      const { error: signOutError } =
        await customerDb.auth.signOut({
          scope: "local",
        });

      if (signOutError) throw signOutError;

      try { sessionStorage.removeItem(`brandsub-view:${provider?.business_id}:${user?.email}`); } catch { /* Continue signing out. */ }
      setUser(null);
      setAccount(null);
      setForm(emptyForm);
      setStep("login");
      setNotice("You have signed out.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  // The official BrandSub store (or no store yet) falls back to the bundled BrandSub mark.
  const shownLogo = brand.logo
    ?? (!provider || provider.business_slug === officialStore.slug ? brandSubMark : null);
  const brandMark = shownLogo ? (
    <img
      className="cp-brand-logo"
      src={shownLogo}
      alt={`${brand.name} logo`}
    />
  ) : (
    <span
      className="cp-brand-initial"
      aria-hidden="true"
    >
      {provider
        ? brand.name.charAt(0).toUpperCase()
        : "B"}
    </span>
  );

  const loadCustomerCatalog = useCallback(async (): Promise<unknown> => {
    if (!provider || !user) throw new Error("Please sign in and select a provider.");
    const {data, error: catalogError} = await customerDb.rpc("brandsub_customer_catalog", {p_business_id: provider.business_id});
    if (catalogError) throw new Error(catalogError.message);
    return data;
  }, [provider?.business_id, user?.id]);

  const loadCustomerWallet = useCallback(async (initialize: boolean): Promise<unknown> => {
    if (!provider || !user) throw new Error("Please sign in and select a provider.");
    const args = { p_business_id: provider.business_id };
    if (initialize) {
      const result = await customerDb.rpc("brandsub_customer_wallet_setup", args);
      if (result.error) throw new Error(result.error.message);
      if (result.data?.business_id !== provider.business_id || !result.data?.wallet_id) throw new Error("Wallet setup could not be verified.");
    }
    const { data, error: walletError } = await customerDb.rpc("brandsub_customer_wallet_overview", args);
    if (walletError) throw new Error(walletError.message);
    return data;
  }, [provider?.business_id, user?.id]);

  if (!appTheme.ready || appearanceReadyFor !== appearanceKey || !installSelectionReady || restoringSession || (user && (
    loadingProviders || checkingAccount || (step === "landing" && !account)
  ))) {
    return <div className="cp-root" style={brand.css} data-mode={appearance} data-app-theme={appTheme.theme}>
      
      <div className="cp-boot" role="status" aria-live="polite">{brand.logo && <img src={brand.logo} alt="" style={{width:76,height:76,objectFit:"contain",borderRadius:18,marginBottom:20}}/>}<strong>{brand.name}</strong><p>Your Complete Payment Solution</p><span className="cp-boot-spinner" aria-hidden="true"/><span style={{position:"absolute",width:1,height:1,overflow:"hidden",clipPath:"inset(50%)"}}>Opening your account…</span></div>
    </div>;
  }

  const dashboardAccount =
    step === "account" && !checkingAccount && user && provider && account &&
    account.account_status === "active" &&
    account.user_id === user.id &&
    account.business_id === provider.business_id ? account : null;

  if (dashboardAccount && user && provider && (!biometric.ready || biometric.locked)) {
    return <div className="cp-root" style={brand.css} data-mode={appearance} data-app-theme={appTheme.theme}>
      <main className="cp-biometric-lock">
        {brand.logo && <img src={brand.logo} alt=""/>}
        <h1>{brand.name}</h1><h2>Unlock your account</h2>
        <p>Confirm your fingerprint to continue.</p>
        {biometric.error && <p role="alert">{biometric.error}</p>}
        <button type="button" className="cp-primary-button" disabled={biometric.busy || !biometric.ready} onClick={() => { void biometric.unlock(); }}>{biometric.busy ? "Checking fingerprint…" : "Unlock with fingerprint"}</button>
        <button type="button" className="cp-link-button" disabled={biometric.busy || busy} onClick={() => { void logout(); }}>Sign out and use password</button>
      </main>
    </div>;
  }

  if (dashboardAccount && user && provider) {
    const colors = brand.css as Record<string, string>;
    return (
      <div className="cp-root" style={brand.css} data-mode={appearance} data-app-theme={appTheme.theme}>
        {error && <div className="cp-toast cp-error" role="alert">{error}</div>}
        {appTheme.error && <div className="cp-toast" role="status">{appTheme.error}</div>}
        <BrandSubCustomerDashboard
          appTheme={appTheme.theme}
          loadProviderContacts={async () => {
            const { data, error: contactError } = await customerDb.rpc(
              "brandsub_customer_provider_contacts", { p_business_id: provider.business_id },
            );
            if (contactError) throw new Error("Provider contact details are unavailable.");
            return data;
          }}
          biometric={biometric}
        customerPinDb={customerDb}
          key={`${provider.business_id}:${user.id}`}
          businessId={provider.business_id}
          loadCatalog={loadCustomerCatalog}
          loadWallet={loadCustomerWallet}
          changePassword={async (password, nonce) => {
            const { data: identity, error: identityError } = await customerDb.auth.getUser();
            if (identityError || identity.user?.id !== user.id) throw new Error("Please sign in again before changing your password.");
            const { data, error: passwordError } = await customerDb.auth.updateUser({
              password,
              ...(nonce ? { nonce } : {}),
            });
            if (passwordError?.code === "reauthentication_needed") return { reauthenticationRequired: true };
            if (passwordError) throw new Error(passwordError.message);
            if (data.user?.id !== user.id) throw new Error("Password change was not confirmed. Sign in again to check your account.");
            return { reauthenticationRequired: false };
          }}
          requestPasswordCode={async () => {
            const { data, error: identityError } = await customerDb.auth.getUser();
            if (identityError || data.user?.id !== user.id) throw new Error("Please sign in again.");
            const { error: codeError } = await customerDb.auth.reauthenticate();
            if (codeError) throw new Error(codeError.message);
          }}

          loadProfile={async () => {
  const { data, error: profileError } = await customerDb.rpc(
    "brandsub_customer_profile",
    {
      p_business_id: provider.business_id,
    },
  );

  if (profileError) throw new Error(profileError.message);
  return data;
}}

saveProfile={async (name, phone) => {
  const { data, error: profileError } = await customerDb.rpc(
    "brandsub_customer_profile_update",
    {
      p_business_id: provider.business_id,
      p_display_name: name,
      p_phone_number: phone,
    },
  );

  if (profileError) throw new Error(profileError.message);
  return data;
}}
          loadTransactions={async (offset, limit) => {
  const { data, error: historyError } = await customerDb.rpc(
    "brandsub_customer_wallet_history",
    {
      p_business_id: provider.business_id,
      p_offset: offset,
      p_limit: limit,
    },
  );

  if (historyError) throw new Error(historyError.message);
  return data;
}}

          loadBankAccounts={async () => {
          const { data, error: rpcError } = await customerDb.rpc(
          "brandsub_customer_billstack_accounts",
          { p_business_id: provider.business_id },
          );

          if (rpcError) throw new Error(rpcError.message);
          return data;
          }}

          createBankAccount={async (bank) => {
          const selectedBusinessId = provider.business_id;

          await loadCustomerWallet(true);

          const { data, error: invokeError } =
          await customerDb.functions.invoke(
          "brandsub-billstack-account",
          {
          body: {
          business_id: selectedBusinessId,
          bank,
          },
          },
          );

          if (invokeError) {
          let message = "Could not create your bank account.";

          if (invokeError.context instanceof Response) {
          try {
          const response = await invokeError.context.clone().json();

          if (typeof response?.message === "string") {
          message = response.message;
          }
          } catch {
          // Keep the fallback message.
          }
          }

          throw new Error(message);
          }

          return data;
          }}
          customerName={dashboardAccount.display_name}
          email={user.email ?? ""}
          businessName={brand.name}
          logoUrl={shownLogo}
          primaryColor={colors["--cp-primary"] ?? "#2563EB"}
          secondaryColor={colors["--cp-secondary"] ?? "#0F172A"}
          busy={busy}
          appearance={appearance}
          onAppearanceChange={changeAppearance}
          onLogout={logout}
        />
      </div>
    );
  }

  return (
    <div className={`cp-root cp-step-${step}${step === "login" ? " cp-login-reference" : ""}`} style={brand.css} data-mode={appearance} data-app-theme={appTheme.theme}>
      
      
      {joinScreen && (
        <JoinProviderPanel
          providers={providers}
          loading={loadingProviders}
          screen={joinScreen}
          onJoin={joinProvider}
          onClose={() => setJoinScreen(null)}
        />
      )}

      <header className="cp-nav">
        <button
          type="button"
          className="cp-brand"
          onClick={() => {
            setStep("landing");
            setError("");
          }}
        >
          <span className="cp-brand-mark">
            {brandMark}
          </span>

          <span className="cp-brand-title">
            {provider ? brand.name : "BrandSub"}
            <small>
              {provider
                ? "Customer Account"
                : "Customer Portal"}
            </small>
          </span>
        </button>

        <div className="cp-nav-actions">
          <button type="button" className="cp-nav-login" aria-label={appearance === "light" ? "Switch to dark mode" : "Switch to light mode"} onClick={() => changeAppearance(appearance === "light" ? "dark" : "light")}>
            {appearance === "light" ? "Dark" : "Light"}
          </button>
          <button
            type="button"
            className="cp-nav-login"
            onClick={() =>
              openAuthScreen("login")
            }
          >
            Sign In
          </button>

          <button
            type="button"
            className="cp-nav-join"
            onClick={() =>
              openAuthScreen("register")
            }
          >
            Get Started
          </button>
        </div>
      </header>

      {step === "landing" && (
        <>
          <section className="cp-hero">
            <div className="cp-hero-content">
              <span className="cp-kicker">
                THE SMARTER WAY TO PAY BILLS
              </span>

              <h1>
                Your digital services,{" "}
                <span>all in one place.</span>
              </h1>

              <p>
                Welcome to {brand.name}. Access your account,
                data plans, airtime and bill payments.
              </p>

              <div className="cp-hero-actions">
                <button
                  type="button"
                  onClick={() =>
                    openAuthScreen("register")
                  }
                >
                  Create Account →
                </button>

                <button
                  type="button"
                  className="cp-hero-outline"
                  onClick={() =>
                    openAuthScreen("login")
                  }
                >
                  I Have an Account
                </button>
              </div>

              <button
                type="button"
                className="cp-join-link"
                onClick={() => openJoinProvider("register")}
              >
                {provider ? "Use a different provider" : "Join a provider"} — link, code or QR
              </button>

              <div className="cp-hero-trust">
                <span>
                  ✓ {brand.name}
                </span>
                <span>
                  ✓ Secure account login
                </span>
              </div>
            </div>

            <div
              className="cp-hero-art"
              aria-hidden="true"
            >
              <div className="cp-art-orbit cp-orbit-one" />
              <div className="cp-art-orbit cp-orbit-two" />

              <div className="cp-art-phone">
                <div className="cp-art-top">
                  <span>My VTU App</span>
                  <span>✦</span>
                </div>

                <div className="cp-art-wallet">
                  <small>Digital Services</small>
                  <strong>Fast &amp; Simple</strong>
                  <span>
                    One account, more possibilities
                  </span>
                </div>

                <div className="cp-art-icons">
                  <span>📶</span>
                  <span>📱</span>
                  <span>📺</span>
                  <span>⚡</span>
                </div>

                <div className="cp-art-lines">
                  <i />
                  <i />
                  <i />
                </div>
              </div>

              <span className="cp-float cp-float-one">
                ⚡ Instant access
              </span>

              <span className="cp-float cp-float-two">
                ✓ Your services in one place
              </span>
            </div>
          </section>

          <section className="cp-features">
            <div className="cp-section-intro">
              <span>WELCOME TO {brand.name.toUpperCase()}</span>
              <h2>
                Everything you need in one app.
              </h2>
              <p>
                Explore the services and plans available with {brand.name}.
              </p>
            </div>

            <div className="cp-feature-grid">
              {[
                {
                  icon: "📶",
                  title: "Buy Data",
                  body: "Explore the available data plans.",
                },
                {
                  icon: "📱",
                  title: "Airtime",
                  body: "Prepare airtime top-ups quickly.",
                },
                {
                  icon: "📺",
                  title: "Cable TV",
                  body: "Access cable subscription services.",
                },
                {
                  icon: "⚡",
                  title: "Electricity",
                  body: "Manage power bill services.",
                },
              ].map((item) => (
                <article
                  className="cp-feature"
                  key={item.title}
                >
                  <span>{item.icon}</span>
                  <h3>{item.title}</h3>
                  <p>{item.body}</p>
                </article>
              ))}
            </div>


          </section>
        </>
      )}

      {(step === "register" ||
        step === "login" ||
        step === "complete") && (
        <main className="cp-main cp-auth-main">
          <button
            type="button"
            className="cp-back"
            onClick={() =>
              setStep("landing")
            }
          >
            ← Back to Home
          </button>

          <div className="cp-center-heading">
            <div className="cp-big-icon">
              {brandMark}
            </div>

            <h1>
              {step === "register"
                ? "Create Account"
                : step === "login"
                  ? "Welcome Back"
                  : "Complete Registration"}
            </h1>

            <p>
              {step === "register"
                ? `Create your ${brand.name} account`
                : step === "login"
                  ? `Sign in to your ${brand.name} account`
                  : `Complete your profile with ${activeName}`}
            </p>
          </div>

          {provider && (
            <div
              className="cp-connected"
              role="status"
              aria-live="polite"
            >
              <span className="cp-connected-mark">
                {brandMark}
              </span>

              <div>
                <strong>{brand.name}</strong>
                <small>
                  Selected provider ·{" "}
                  {provider.business_slug}
                </small>
              </div>

              <span
                className="cp-connected-check"
                aria-hidden="true"
              >
                ✓
              </span>
            </div>
          )}

          {(step === "register" || step === "login") && (
            <button
              type="button"
              className="cp-join-link"
              onClick={() => openJoinProvider(step)}
            >
              {provider ? "Not your provider? Join a different one" : "Join a provider"}
            </button>
          )}

          <section className="cp-panel cp-auth-panel">
            {step === "register" && (
              <form
                className="cp-auth-form"
                onSubmit={(event) =>
                  void register(event)
                }
              >
                <div className="cp-form-intro">
                  <span className="cp-form-intro-icon">
                    ✳
                  </span>

                  <div>
                    <strong>
                      Let's get you set up
                    </strong>
                    <small>
                      All fields are required
                      to create your account.
                    </small>
                  </div>
                </div>

                <label>
                  Full Name
                  <input
                    className="cp-input"
                    type="text"
                    value={form.name}
                    onChange={(event) =>
                      updateField(
                        "name",
                        event.target.value
                      )
                    }
                    placeholder="Full name"
                    maxLength={80}
                    required
                  />
                </label>

                <label>
                  Username
                  <input
                    className="cp-input"
                    type="text"
                    value={form.username}
                    onChange={(event) =>
                      updateField(
                        "username",
                        event.target.value
                      )
                    }
                    placeholder="Choose a username"
                    minLength={3}
                    maxLength={24}
                    required
                  />
                </label>

                <label>
                  Phone Number
                  <input
                    className="cp-input"
                    type="tel"
                    value={form.phone}
                    onChange={(event) =>
                      updateField(
                        "phone",
                        event.target.value
                      )
                    }
                    placeholder="08012345678"
                    required
                  />
                </label>

                <label>
                  Email Address
                  <input
                    className="cp-input"
                    type="email"
                    value={form.email}
                    onChange={(event) =>
                      updateField(
                        "email",
                        event.target.value
                      )
                    }
                    placeholder="name@example.com"
                    autoComplete="email"
                    required
                  />
                </label>

                <div className="cp-connected" role="status">
                  <div><strong>{brand.name}</strong>
                    <small>Your account will be registered with {brand.name}.</small></div>
                  <span className="cp-connected-check" aria-hidden="true">✓</span>
                </div>

                <label>
                  Password
                  <input
                    className="cp-input"
                    type={
                      showPassword
                        ? "text"
                        : "password"
                    }
                    value={form.password}
                    onChange={(event) =>
                      updateField(
                        "password",
                        event.target.value
                      )
                    }
                    placeholder="At least 8 characters"
                    minLength={8}
                    autoComplete="new-password"
                    required
                  />
                </label>

                <label>
                  Confirm Password
                  <input
                    className="cp-input"
                    type={
                      showPassword
                        ? "text"
                        : "password"
                    }
                    value={form.confirmPassword}
                    onChange={(event) =>
                      updateField(
                        "confirmPassword",
                        event.target.value
                      )
                    }
                    placeholder="Confirm password"
                    autoComplete="new-password"
                    required
                  />
                </label>

                <label className="cp-show-password">
                  <input
                    type="checkbox"
                    checked={showPassword}
                    onChange={(event) =>
                      setShowPassword(
                        event.target.checked
                      )
                    }
                  />
                  Show passwords
                </label>

                <div className="cp-pin-notice">
                  <strong>
                    🔒 Transaction PIN
                  </strong>

                  <p>
                    Your 4-digit transaction PIN
                    will be set up when secure wallet
                    transactions are available.
                    No PIN is collected at registration.
                  </p>
                </div>

                <button
                  className="cp-primary-button"
                  type="submit"
                  disabled={busy}
                >
                  {busy
                    ? "Creating Account..."
                    : "Create Account"}
                </button>

                <p className="cp-form-switch">
                  Already have an account?{" "}
                  <button
                    type="button"
                    onClick={() =>
                      openAuthScreen("login")
                    }
                  >
                    Login
                  </button>
                </p>
              </form>
            )}

            {step === "login" && (
              <form className="cp-auth-form" onSubmit={event => void login(event)}>
                <div className="cp-login-tabs" aria-label="Login method">
                  {(["Phone", "Username", "Email"] as const).map(kind => <button type="button" key={kind} aria-pressed={loginKind === kind} disabled={busy || loginCooldown.remaining > 0} onClick={() => {setLoginKind(kind);setLoginIdentifier("");setError("");}}>{kind}</button>)}
                </div>
                <label className="cp-login-field"><span className="cp-login-sr">{loginKind}</span><span className="cp-login-field-icon" aria-hidden="true">{loginKind === "Phone" ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 3H3v4c0 8 6 14 14 14h4v-5l-5-2-2 2a15 15 0 0 1-6-6l2-2-2-5H5Z"/></svg> : loginKind === "Email" ? <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 6 9 7 9-7"/></svg> : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="12" cy="7" r="4"/><path d="M4 22v-3a8 8 0 0 1 16 0v3"/></svg>}</span>
                  <input className="cp-input" type={loginKind === "Phone" ? "tel" : loginKind === "Email" ? "email" : "text"} placeholder={loginKind === "Phone" ? "Phone Number" : loginKind} value={loginIdentifier} autoComplete="username" autoCapitalize="none" spellCheck={false} required disabled={busy || loginCooldown.remaining > 0} onChange={event => setLoginIdentifier(event.target.value)}/>
                </label>
                <label className="cp-login-field"><span className="cp-login-sr">Password</span><span className="cp-login-field-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4"/></svg></span>
                  <input className="cp-input" type={showPassword ? "text" : "password"} placeholder="Password" value={form.password} autoComplete="current-password" required disabled={busy || loginCooldown.remaining > 0} onChange={event => updateField("password", event.target.value)}/>
                  <button type="button" className="cp-login-eye" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} onClick={() => setShowPassword(v => !v)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>{!showPassword && <path d="m3 3 18 18"/>}</svg></button>
                </label>
                <button type="button" className="cp-login-forgot" onClick={() => setNotice("Password recovery is being set up. Please contact your provider if you cannot sign in.")}>Forgot password?</button>
                {loginCooldown.remaining > 0 && <p className="cp-form-note" role="status">Sign-in is temporarily paused. Try again in <strong>{loginCooldown.label}</strong>.</p>}
                <button type="submit" className="cp-primary-button" disabled={busy || checkingAccount || loadingProviders || loginCooldown.remaining > 0}>{busy ? "Signing In…" : loginCooldown.remaining > 0 ? `Try again in ${loginCooldown.label}` : "Sign In"}</button>
                <p className="cp-form-switch">Don't have an account? <button type="button" onClick={() => openAuthScreen("register")}>Sign Up</button></p>
              </form>
            )}

            {step === "complete" && (
              <form
                className="cp-auth-form"
                onSubmit={(event) =>
                  void completeRegistration(event)
                }
              >
                <p className="cp-form-note">
                  Verified email:{" "}
                  <strong>
                    {user?.email}
                  </strong>
                </p>

                <label>
                  Full Name
                  <input
                    className="cp-input"
                    type="text"
                    required
                    value={
                      form.name ||
                      String(
                        user?.user_metadata?.full_name ?? ""
                      )
                    }
                    onChange={(event) =>
                      updateField(
                        "name",
                        event.target.value
                      )
                    }
                  />
                </label>

                <label>
                  Username
                  <input
                    className="cp-input"
                    type="text"
                    required
                    value={
                      form.username ||
                      String(
                        user?.user_metadata
                          ?.customer_username ?? ""
                      )
                    }
                    onChange={(event) =>
                      updateField(
                        "username",
                        event.target.value
                      )
                    }
                  />
                </label>

                <label>
                  Phone Number
                  <input
                    className="cp-input"
                    type="tel"
                    required
                    value={
                      form.phone ||
                      String(
                        user?.user_metadata
                          ?.customer_phone ?? ""
                      )
                    }
                    onChange={(event) =>
                      updateField(
                        "phone",
                        event.target.value
                      )
                    }
                  />
                </label>

                <button
                  type="submit"
                  className="cp-primary-button"
                  disabled={busy}
                >
                  {busy
                    ? "Completing..."
                    : "Complete Registration"}
                </button>
              </form>
            )}
          </section>
        </main>
      )}

      {step === "verify" && (
        <main className="cp-main">
          <div className="cp-center-heading">
            <div className="cp-big-icon">
              ✉
            </div>

            <h1>
              Check Your Email
            </h1>

            <p>
              Confirm your email address before
              completing your customer account.
            </p>
          </div>

          <section className="cp-panel">
            <p className="cp-message">
              A confirmation email may have
              been sent to your address.
              Follow the link, then sign in.
            </p>

            <button
              type="button"
              className="cp-primary-button"
              onClick={() =>
                openAuthScreen("login")
              }
            >
              Go to Login
            </button>
          </section>
        </main>
      )}

      {step === "account" && account && (
        <main className="cp-main">
          <div className="cp-center-heading">
            <div className="cp-big-icon">
              {brandMark}
            </div>

            <h1>
              Welcome, {account.display_name}
            </h1>

            <p>
              Your customer account with{" "}
              {activeName} is active.
            </p>
          </div>

          <section className="cp-panel cp-account-panel">
            <div className="cp-account-avatar">
              {account.display_name
                .charAt(0)
                .toUpperCase()}
            </div>

            <h2>
              {account.display_name}
            </h2>

            <p>{user?.email}</p>

            <div className="cp-account-row">
              <span>Provider</span>
              <strong>{activeName}</strong>
            </div>

            <div className="cp-account-row">
              <span>Status</span>
              <strong>Active</strong>
            </div>

            <div className="cp-account-row">
              <span>Wallet</span>
              <strong>
                Not yet available
              </strong>
            </div>

            <div className="cp-pin-notice">
              Your customer account is ready.
              Wallet funding, transaction PIN,
              data purchases and referral rewards
              are not activated yet.
            </div>

            <button
              type="button"
              className="cp-primary-button"
              disabled={busy}
              onClick={() =>
                void logout()
              }
            >
              {busy
                ? "Signing Out..."
                : "Logout"}
            </button>
          </section>
        </main>
      )}

      {checkingAccount && (
        <div className="cp-checking">
          Checking your customer account...
        </div>
      )}



      {error && (
        <div
          className="cp-toast cp-error"
          role="alert"
        >
          {error}
        </div>
      )}

      {notice && (
        <div
          className="cp-toast cp-success"
          role="status"
        >
          {notice}
        </div>
      )}

      <footer className="cp-footer">
        <strong>
          {provider ? brand.name : "BrandSub"}
        </strong>

        <p>
          Your account. Your services. All in one place.
        </p>

        <small>
          © {new Date().getFullYear()} {brand.name}
        </small>
      </footer>
    </div>
  );
}
import "./CustomerAuthPolish.css";
