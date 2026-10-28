
import { useCallback, useEffect, useMemo, useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { createClient } from "@supabase/supabase-js";
import type { User } from "@supabase/supabase-js";
import "./BrandSubCustomerPortal.css";
import BrandSubCustomerDashboard from "./BrandSubCustomerDashboard";
const customerDb = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    import.meta.env.VITE_SUPABASE_ANON_KEY,
  {
    auth: {
      storageKey: "brandsub-public-customer-v1",
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  }
);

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
  return value instanceof Error
    ? value.message
    : "Something went wrong. Please try again.";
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
  const [step, setStep] = useState<Step>("landing");

  const [providers, setProviders] =
    useState<Provider[]>([]);

  const [provider, setProvider] =
    useState<Provider | null>(null);

  const [form, setForm] =
    useState<FormFields>(emptyForm);

  const [user, setUser] =
    useState<User | null>(null);

  const [account, setAccount] =
    useState<Account | null>(null);

  const [loadingProviders, setLoadingProviders] =
    useState(true);

  const [checkingAccount, setCheckingAccount] =
    useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [resolvedLogo, setResolvedLogo] = useState<{ key: string; url: string } | null>(null);
  const logoKey = `${provider?.business_id ?? ""}:${provider?.logo_path ?? ""}`;
  useEffect(() => {
    let cancelled = false;
    const path = provider?.logo_path;
    const id = provider?.business_id;
    if (!id || !path || path.split("/")[0] !== id) return;
    const refreshLogo = async () => {
      try {
        const result = await customerDb.storage.from("brandsub-logos").createSignedUrl(path, 900);
        if (!cancelled) setResolvedLogo(!result.error && result.data?.signedUrl ? {key: logoKey, url: result.data.signedUrl} : null);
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

      setProviders(data.filter(isProvider));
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
      });

    return () => subscription.unsubscribe();
  }, [loadProviders]);

  useEffect(() => {
    if (provider || !providers.length) return;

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
  }, [providers, provider]);

  useEffect(() => {
    if (!user || !provider) {
      setAccount(null);
      return;
    }

    let cancelled = false;

    setAccount(null);
    const selectedBusinessId = provider.business_id;
    const currentUserId = user.id;

    const checkAccount = async () => {
      setCheckingAccount(true);

      try {
        const { data, error: rpcError } =
          await customerDb.rpc(
            "get_brandsub_customer_account",
            {
              p_business_id: selectedBusinessId,
            }
          );

        if (rpcError) throw rpcError;
        if (cancelled) return;

        if (data === null) {
          setAccount(null);
          setStep("complete");
          return;
        }

        if (
          !isAccount(data) ||
          data.business_id !== selectedBusinessId ||
          data.user_id !== currentUserId
        ) {
          throw new Error(
            "Customer account verification failed."
          );
        }

        if (data.account_status === "blocked") {
          throw new Error(
            "This customer account is blocked."
          );
        }

        setAccount(data);
        setStep("account");
      } catch (err) {
        if (!cancelled) {
          setAccount(null);
          setStep("login");
          setError(errorMessage(err));
        }
      } finally {
        if (!cancelled) {
          setCheckingAccount(false);
        }
      }
    };

    void checkAccount();

    return () => {
      cancelled = true;
    };
  }, [user?.id, provider?.business_id]);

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

  function selectProvider(businessId: string) {
    const selected =
      providers.find(
        (item) => item.business_id === businessId
      ) ?? null;

    setProvider(selected);
    setAccount(null);
    setError("");
    setNotice("");

    const url = new URL(window.location.href);

    if (selected) {
      url.searchParams.set(
        "provider",
        selected.business_slug
      );
    } else {
      url.searchParams.delete("provider");
    }

    window.history.replaceState(
      {},
      "",
      url.pathname + url.search + url.hash
    );
  }

  function openAuthScreen(
    mode: "register" | "login"
  ) {
    setError("");
    setNotice("");
    setStep(mode);
  }

  async function register(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (busy) return;

    if (!provider) {
      setError(
        "Please select a provider to create your account."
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

    setBusy(true);
    setError("");
    setNotice("");

    try {
      const redirect = new URL(
        "/customer",
        window.location.origin
      );

      redirect.searchParams.set(
        "provider",
        provider.business_slug
      );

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

  async function login(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (busy) return;

    if (!provider) {
      setError(
        "Please select your provider before signing in."
      );
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");

    try {
      const { data, error: authError } =
        await customerDb.auth.signInWithPassword({
          email: form.email.trim().toLowerCase(),
          password: form.password,
        });

      if (authError) throw authError;

      setForm((current) => ({
        ...current,
        password: "",
      }));

      setUser(data.user);
      setNotice("Signed in successfully.");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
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
      const { error: signOutError } =
        await customerDb.auth.signOut({
          scope: "local",
        });

      if (signOutError) throw signOutError;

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

  const brandMark = brand.logo ? (
    <img
      className="cp-brand-logo"
      src={brand.logo}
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

  const providerSelect = (
    <>
      <select
        className="cp-input cp-provider-select"
        aria-label="Select your service provider"
        value={provider?.business_id ?? ""}
        onChange={(event) =>
          selectProvider(event.target.value)
        }
        disabled={
          loadingProviders ||
          busy ||
          checkingAccount
        }
        required
      >
        <option value="" disabled>
          {loadingProviders
            ? "Loading providers..."
            : "Select a Provider"}
        </option>

        {providers.map((item) => (
          <option
            key={item.business_id}
            value={item.business_id}
          >
            {item.business_name} ({item.business_slug})
          </option>
        ))}
      </select>

      {provider && (
        <span className="cp-provider-hint">
          {brand.custom
            ? `✓ ${brand.name}'s branding is applied.`
            : `✓ ${brand.name} selected. Default colors are used until its theme is published.`}
        </span>
      )}

      {!loadingProviders &&
        providers.length === 0 && (
          <span
            className="cp-provider-help"
            role="status"
          >
            No published providers are available.
            Please try again later.
          </span>
        )}
    </>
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

  const dashboardAccount =
    step === "account" && !checkingAccount && user && provider && account &&
    account.account_status === "active" &&
    account.user_id === user.id &&
    account.business_id === provider.business_id ? account : null;

  if (dashboardAccount && user && provider) {
    const colors = brand.css as Record<string, string>;
    return (
      <div className="cp-root" style={brand.css} data-mode={appearance}>
        {error && <div className="cp-toast cp-error" role="alert">{error}</div>}
        <BrandSubCustomerDashboard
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
          logoUrl={brand.logo}
          primaryColor={colors["--cp-primary"] ?? "#2563EB"}
          secondaryColor={colors["--cp-secondary"] ?? "#0F172A"}
          busy={busy}
          appearance={appearance}
          onAppearanceChange={setAppearance}
          onLogout={logout}
        />
      </div>
    );
  }

  return (
    <div className="cp-root" style={brand.css} data-mode={appearance}>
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
                ? "Powered by BrandSub"
                : "Customer Portal"}
            </small>
          </span>
        </button>

        <div className="cp-nav-actions">
          <button type="button" className="cp-nav-login" aria-label={appearance === "light" ? "Switch to dark mode" : "Switch to light mode"} onClick={() => setAppearance(appearance === "light" ? "dark" : "light")}>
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
                Connect with your trusted VTU
                provider and enjoy easy access to
                data, airtime and bill payments.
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

              <div className="cp-hero-trust">
                <span>
                  ✓ Your preferred provider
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
                ✓ Choose your provider
              </span>
            </div>
          </section>

          <section className="cp-features">
            <div className="cp-section-intro">
              <span>WHY BRANDSUB?</span>
              <h2>
                Everything you need in one app.
              </h2>
              <p>
                Your provider sets the services
                and prices available to you.
              </p>
            </div>

            <div className="cp-feature-grid">
              {[
                {
                  icon: "📶",
                  title: "Buy Data",
                  body: "Choose data plans from your provider.",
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

            <p className="cp-disclaimer">
              Customer accounts are being introduced.
              Payments and purchases are not live yet.
            </p>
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
                ? "Enter your details and choose your provider"
                : step === "login"
                  ? "Sign in to your customer account"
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

                <label>
                  Select Provider
                  {providerSelect}
                </label>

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
              <form
                className="cp-auth-form"
                onSubmit={(event) =>
                  void login(event)
                }
              >
                <label>
                  Email Address
                  <input
                    className="cp-input"
                    type="email"
                    placeholder="name@example.com"
                    value={form.email}
                    autoComplete="email"
                    required
                    onChange={(event) =>
                      updateField(
                        "email",
                        event.target.value
                      )
                    }
                  />
                </label>

                <label>
                  Your Provider
                  {providerSelect}
                </label>

                <label>
                  Password
                  <input
                    className="cp-input"
                    type="password"
                    placeholder="Your password"
                    value={form.password}
                    autoComplete="current-password"
                    required
                    onChange={(event) =>
                      updateField(
                        "password",
                        event.target.value
                      )
                    }
                  />
                </label>

                <button
                  type="submit"
                  className="cp-primary-button"
                  disabled={
                    busy || checkingAccount
                  }
                >
                  {busy
                    ? "Signing In..."
                    : "Sign In"}
                </button>

                <p className="cp-form-switch">
                  Don't have an account?{" "}
                  <button
                    type="button"
                    onClick={() =>
                      openAuthScreen("register")
                    }
                  >
                    Sign Up
                  </button>
                </p>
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
          {provider
            ? "Your trusted service provider, powered by BrandSub."
            : "Your business. Your customers. Your digital storefront."}
        </p>

        <small>
          © {new Date().getFullYear()} BrandSub
        </small>
      </footer>
    </div>
  );
}
