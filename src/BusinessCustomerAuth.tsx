
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { createClient } from "@supabase/supabase-js";
import type { User } from "@supabase/supabase-js";

import "./BusinessCustomerAuth.css";

type Props = {
  businessId: string;
};

type Screen = "login" | "register" | "complete";

type CustomerAccount = {
  id: string;
  business_id: string;
  user_id: string;
  display_name: string;
  account_status: "active" | "blocked";
  created_at: string;
};

// Separate authentication session from the business owner.
// Only the public Supabase key is used here.


const customerSupabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
   import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY,
  {
    auth: {
      storageKey: "brandsub-customer-auth-v1",
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
    },
  }
);



export default function BusinessCustomerAuth({
  businessId,
}: Props) {
  const [user, setUser] = useState<User | null>(null);
  const [account, setAccount] =
    useState<CustomerAccount | null>(null);

  const [screen, setScreen] = useState<Screen>("login");
  const [authLoading, setAuthLoading] = useState(true);
  const [accountLoading, setAccountLoading] =
    useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // =====================================
  // WATCH CUSTOMER AUTH SESSION
  // =====================================

  useEffect(() => {
    const {
      data: { subscription },
    } = customerSupabase.auth.onAuthStateChange(
      (_event, session) => {
        setUser(session?.user ?? null);
        setAuthLoading(false);
      }
    );

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // =====================================
  // LOAD CUSTOMER ACCOUNT FOR THIS BUSINESS
  // =====================================

  useEffect(() => {
    let cancelled = false;

    async function loadAccount() {
      setError("");
      setAccount(null);

      if (!user) {
        setAccountLoading(false);
        return;
      }

      setAccountLoading(true);

      try {
        const { data, error: rpcError } =
          await customerSupabase.rpc(
            "get_brandsub_customer_account",
            {
              p_business_id: businessId,
            }
          );

        if (rpcError) {
          throw rpcError;
        }

        if (cancelled) return;

        if (data === null) {
          const savedName =
            user.user_metadata?.display_name;

          if (
            typeof savedName === "string" &&
            savedName.trim().length >= 2
          ) {
            setName(savedName.trim());
          }

          setScreen("complete");
          return;
        }

        if (
          typeof data !== "object" ||
          Array.isArray(data)
        ) {
          throw new Error(
            "Invalid customer account response."
          );
        }

        const result = data as CustomerAccount;

        if (
          result.user_id !== user.id ||
          result.business_id !== businessId ||
          !["active", "blocked"].includes(
            result.account_status
          )
        ) {
          throw new Error(
            "Customer account verification failed."
          );
        }

        setAccount(result);
        setPassword("");
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load customer account."
          );
        }
      } finally {
        if (!cancelled) {
          setAccountLoading(false);
        }
      }
    }

    void loadAccount();

    return () => {
      cancelled = true;
    };
  }, [businessId, user?.id]);

  // =====================================
  // REGISTER CUSTOMER EMAIL / PASSWORD
  // =====================================

  async function register(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (busy) return;

    const fullName = name.trim();
    const customerEmail = email.trim().toLowerCase();

    if (fullName.length < 2 || fullName.length > 80) {
      setError("Name must contain 2 to 80 characters.");
      return;
    }

    if (password.length < 8) {
      setError(
        "Password must contain at least 8 characters."
      );
      return;
    }

    setBusy(true);
    setError("");
    setMessage("");

    try {
      const { data, error: authError } =
        await customerSupabase.auth.signUp({
          email: customerEmail,
          password,
          options: {
            data: {
              display_name: fullName,
            },
          },
        });

      if (authError) {
        throw authError;
      }

      setPassword("");

      if (data.session) {
        setMessage(
          "Account created. Complete your customer profile below."
        );
        setScreen("complete");
      } else {
        setMessage(
          "If registration was accepted, check your email for a confirmation link. After verification, return here and sign in."
        );
        setScreen("login");
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Registration failed."
      );
    } finally {
      setBusy(false);
    }
  }

  // =====================================
  // CUSTOMER LOGIN
  // =====================================

  async function login(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (busy) return;

    setBusy(true);
    setError("");
    setMessage("");

    try {
      const { error: loginError } =
        await customerSupabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });

      if (loginError) {
        throw loginError;
      }

      setPassword("");
      setMessage(
        "Login successful. Loading your customer profile..."
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to sign in."
      );
    } finally {
      setBusy(false);
    }
  }

  // =====================================
  // COMPLETE BUSINESS CUSTOMER PROFILE
  // =====================================

  async function completeProfile(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!user || busy) return;

    const fullName = name.trim();

    if (fullName.length < 2 || fullName.length > 80) {
      setError(
        "Name must contain 2 to 80 characters."
      );
      return;
    }

    setBusy(true);
    setError("");
    setMessage("");

    try {
      const { data, error: joinError } =
        await customerSupabase.rpc(
          "brandsub_customer_join",
          {
            p_business_id: businessId,
            p_display_name: fullName,
          }
        );

      if (joinError) {
        throw joinError;
      }

      if (
        !data ||
        typeof data !== "object" ||
        Array.isArray(data) ||
        data.success !== true ||
        data.business_id !== businessId ||
        data.account_status !== "active"
      ) {
        throw new Error(
          "The server did not confirm registration."
        );
      }

      const { data: accountData, error: getError } =
        await customerSupabase.rpc(
          "get_brandsub_customer_account",
          {
            p_business_id: businessId,
          }
        );

      if (getError) {
        throw getError;
      }

      if (
        !accountData ||
        accountData.business_id !== businessId ||
        accountData.user_id !== user.id ||
        accountData.account_status !== "active"
      ) {
        throw new Error(
          "Customer profile could not be verified."
        );
      }

      setAccount(accountData as CustomerAccount);
      setMessage(
        "Your customer account is ready."
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to complete customer profile."
      );
    } finally {
      setBusy(false);
    }
  }

  // =====================================
  // LOGOUT CUSTOMER ONLY
  // =====================================

  async function logout() {
    if (busy) return;

    setBusy(true);
    setError("");
    setMessage("");

    try {
      const { error: logoutError } =
        await customerSupabase.auth.signOut({
          scope: "local",
        });

      if (logoutError) {
        throw logoutError;
      }

      setUser(null);
      setAccount(null);
      setScreen("login");
      setPassword("");
      setName("");
      setEmail("");
      setMessage("Signed out successfully.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to sign out."
      );
    } finally {
      setBusy(false);
    }
  }

  const loading = authLoading || accountLoading;

  return (
    <section className="bca-container">
      <div className="bca-heading">
        <div>
          <h3>Customer Account</h3>
          <p>
            Register or sign in to your customer
            account for this business.
          </p>
        </div>
      </div>

      <div className="bca-preview-notice">
        Customer account testing only. Wallet funding,
        purchases and rewards are not active.
      </div>

      {error && (
        <div className="bca-error" role="alert">
          {error}
        </div>
      )}

      {message && (
        <div className="bca-success" role="status">
          {message}
        </div>
      )}

      {loading ? (
        <div className="bca-loading">
          Checking customer account...
        </div>
      ) : user && account ? (
        <div className="bca-profile">
          <div className="bca-avatar">
            {account.display_name
              .trim()
              .charAt(0)
              .toUpperCase()}
          </div>

          <h3>{account.display_name}</h3>

          <p>{user.email ?? "No email available"}</p>

          <div className="bca-detail">
            <span>Account Status</span>
            <strong>
              {account.account_status === "active"
                ? "Active"
                : "Blocked"}
            </strong>
          </div>

          <div className="bca-detail">
            <span>Account Type</span>
            <strong>Business Customer</strong>
          </div>

          <div className="bca-detail">
            <span>Joined</span>
            <strong>
              {new Date(
                account.created_at
              ).toLocaleDateString("en-NG")}
            </strong>
          </div>

          {account.account_status === "blocked" && (
            <p className="bca-blocked">
              This customer account has been blocked.
              Contact your business provider.
            </p>
          )}

          <button
            type="button"
            className="bca-logout"
            disabled={busy}
            onClick={() => void logout()}
          >
            {busy ? "Signing Out..." : "Logout"}
          </button>
        </div>
      ) : user ? (
        <form
          className="bca-form"
          onSubmit={(event) =>
            void completeProfile(event)
          }
        >
          <h3>Complete Your Profile</h3>

          <p className="bca-info">
            You are signed in as {user.email}.
            Create your customer profile for
            this business.
          </p>

          <label htmlFor="bca-profile-name">
            Full Name
          </label>

          <input
            id="bca-profile-name"
            type="text"
            placeholder="Enter your full name"
            value={name}
            minLength={2}
            maxLength={80}
            required
            onChange={(event) =>
              setName(event.target.value)
            }
          />

          <button
            type="submit"
            className="bca-submit"
            disabled={busy}
          >
            {busy
              ? "Saving..."
              : "Complete Registration"}
          </button>

          <button
            type="button"
            className="bca-link-button"
            disabled={busy}
            onClick={() => void logout()}
          >
            Use Another Account
          </button>
        </form>
      ) : (
        <>
          <div className="bca-tabs">
            <button
              type="button"
              className={
                screen === "login"
                  ? "bca-tab active"
                  : "bca-tab"
              }
              onClick={() => {
                setScreen("login");
                setError("");
              }}
            >
              Login
            </button>

            <button
              type="button"
              className={
                screen === "register"
                  ? "bca-tab active"
                  : "bca-tab"
              }
              onClick={() => {
                setScreen("register");
                setError("");
              }}
            >
              Create Account
            </button>
          </div>

          <form
            className="bca-form"
            onSubmit={(event) =>
              screen === "register"
                ? void register(event)
                : void login(event)
            }
          >
            {screen === "register" && (
              <>
                <label htmlFor="bca-name">
                  Full Name
                </label>

                <input
                  id="bca-name"
                  type="text"
                  placeholder="Your full name"
                  value={name}
                  minLength={2}
                  maxLength={80}
                  required
                  onChange={(event) =>
                    setName(event.target.value)
                  }
                />
              </>
            )}

            <label htmlFor="bca-email">
              Email Address
            </label>

            <input
              id="bca-email"
              type="email"
              placeholder="name@example.com"
              value={email}
              autoComplete="email"
              required
              onChange={(event) =>
                setEmail(event.target.value)
              }
            />

            <label htmlFor="bca-password">
              Password
            </label>

            <input
              id="bca-password"
              type="password"
              placeholder="Enter your password"
              value={password}
              minLength={
                screen === "register" ? 8 : undefined
              }
              autoComplete={
                screen === "register"
                  ? "new-password"
                  : "current-password"
              }
              required
              onChange={(event) =>
                setPassword(event.target.value)
              }
            />

            <button
              type="submit"
              className="bca-submit"
              disabled={busy}
            >
              {busy
                ? "Please wait..."
                : screen === "register"
                  ? "Create Account"
                  : "Login"}
            </button>

            <p className="bca-info">
              {screen === "register"
                ? "Email verification may be required before you can sign in."
                : "Sign in with your verified email and password."}
            </p>
          </form>
        </>
      )}
    </section>
  );
}
