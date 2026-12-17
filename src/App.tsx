import "./customerEmailReturnBootstrap";
import brandSubMark from "./assets/brandsub-mark-navy.png";
import brandSubLogo from "./assets/brandsub-logo-navy.png";
import CustomerEmailReturn, { useCustomerEmailReturn } from "./CustomerEmailReturn";
import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import type { FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";

import { supabase } from "./lib/supabase";
import AdminDashboard from "./AdminDashboard";
import SuperAdmin from "./admin-koli/super/SuperAdmin";
import BusinessPortal from "./BusinessPortal";
import "./App.css";
import BrandSubCustomerPortal from "./BrandSubCustomerPortal";
type AuthMode = "login" | "signup";

type RoleStatus = "checking" | "admin" | "user" | "error";

type RoleCheck = {
  userId: string;
  accessToken: string;
  status: RoleStatus;
};

function BrandSubOwnerApp() {
  const [mode, setMode] = useState<AuthMode>("login");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [session, setSession] = useState<Session | null>(null);

  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(false);

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [roleCheck, setRoleCheck] = useState<RoleCheck | null>(
    null
  );

  // ====================================
  // CHECK SUPABASE AUTH SESSION
  // ====================================

  useEffect(() => {
    let active = true;

    supabase.auth
      .getSession()
      .then(({ data, error: sessionError }) => {
        if (!active) return;

        if (sessionError) {
          setError(sessionError.message);
        }

        setSession(data.session);
        setChecking(false);
      })
      .catch((err: unknown) => {
        if (!active) return;

        setError(
          err instanceof Error
            ? err.message
            : "Failed to check session."
        );

        setChecking(false);
      });

    const { data: listener } =
      supabase.auth.onAuthStateChange(
        (_event, nextSession) => {
          if (!active) return;

          setSession(nextSession);
          setChecking(false);
        }
      );

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  // ====================================
  // VERIFY SUPER ADMIN PERMISSION
  // ====================================

  useEffect(() => {
    if (!session) {
      setRoleCheck(null);
      return;
    }

    let active = true;

    const userId = session.user.id;
    const accessToken = session.access_token;

    setRoleCheck({
      userId,
      accessToken,
      status: "checking",
    });

    async function checkAdminRole() {
      try {
        const { data, error: rpcError } = await supabase.rpc(
          "is_brandsub_super_admin"
        );

        if (!active) return;

        if (rpcError) {
          console.error(
            "Admin role verification failed:",
            rpcError.message
          );

          setRoleCheck({
            userId,
            accessToken,
            status: "error",
          });

          return;
        }

        setRoleCheck({
          userId,
          accessToken,
          status: data === true ? "admin" : "user",
        });
      } catch (err) {
        if (!active) return;

        console.error("Role verification error:", err);

        setRoleCheck({
          userId,
          accessToken,
          status: "error",
        });
      }
    }

    void checkAdminRole();

    return () => {
      active = false;
    };
  }, [session?.user.id, session?.access_token]);

  // ====================================
  // ROLE STATUS FOR CURRENT SESSION
  // ====================================

  const adminStatus: RoleStatus = !session
    ? "user"
    : roleCheck?.userId === session.user.id &&
        roleCheck?.accessToken === session.access_token
      ? roleCheck.status
      : "checking";

  // ====================================
  // LOGIN AND SIGNUP
  // ====================================

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    setLoading(true);
    setError("");
    setMessage("");

    try {
      const cleanEmail = email.trim().toLowerCase();

      if (mode === "signup") {
        const { data, error: signUpError } =
          await supabase.auth.signUp({
            email: cleanEmail,
            password,
            options: { emailRedirectTo: "https://brandsub.vercel.app/" },
          });

        if (signUpError) {
          throw signUpError;
        }

        if (!data.session) {
          setMessage(
            "Registration received. Check your email to confirm your account if required."
          );
        } else {
          setMessage(
            "Your account was created successfully!"
          );
        }
      } else {
        const { error: loginError } =
          await supabase.auth.signInWithPassword({
            email: cleanEmail,
            password,
          });

        if (loginError) {
          throw loginError;
        }

        setMessage("Login successful!");
      }

      setPassword("");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  // ====================================
  // LOGOUT
  // ====================================

  async function logout() {
    setError("");
    setMessage("");

    const { error: logoutError } =
      await supabase.auth.signOut();

    if (logoutError) {
      setError(logoutError.message);
      return;
    }

    setSession(null);
    setRoleCheck(null);
    setPassword("");
    setMode("login");
  }

  // ====================================
  // INITIAL LOADING
  // ====================================

  if (checking) {
    return (
      <main className="screen">
        <div className="auth-card">
          <img className="logo logo-mark" src={brandSubMark} alt="BrandSub" />
          <h2>BrandSub</h2>
          <p>Checking your session...</p>
        </div>
      </main>
    );
  }

  // ====================================
  // LOGGED-IN USERS
  // ====================================

  if (session) {
    // Check permissions before showing dashboards

    if (adminStatus === "checking") {
      return (
        <main className="screen">
          <div className="auth-card">
            <img className="logo logo-mark" src={brandSubMark} alt="BrandSub" />
            <h1>BrandSub</h1>
            <p>Checking account permissions...</p>
          </div>
        </main>
      );
    }

    // ====================================
    // SUPER ADMIN DASHBOARD
    // ====================================

    if (adminStatus === "admin") {
      return (
        new URLSearchParams(window.location.search).has("classic-admin") ? (
          <AdminDashboard
            email={session.user.email ?? "Super Admin"}
            onLogout={logout}
          />
        ) : (
          <SuperAdmin
            email={session.user.email ?? "Super Admin"}
            onLogout={logout}
          />
        )
      );
    }

    // ====================================
    // PERMISSION VERIFICATION ERROR
    // ====================================

    if (adminStatus === "error") {
      return (
        <main className="screen">
          <div className="auth-card">
            <img className="logo logo-mark" src={brandSubMark} alt="BrandSub" />

            <h1>Permission Check Failed</h1>

            <p>
              Unable to verify account permissions.
              Please check your connection and sign in again.
            </p>

            <div className="error">
              Admin permission verification is unavailable.
            </div>

            <button
              type="button"
              className="primary"
              onClick={() => void logout()}
            >
              Logout
            </button>
          </div>
        </main>
      );
    }

    // ====================================
    // NORMAL USER / BUSINESS OWNER
    // ====================================

    return (
      <BusinessPortal
        key={session.user.id}
        userId={session.user.id}
        email={session.user.email ?? "Business User"}
        onLogout={logout}
      />
    );
  }

  // ====================================
  // PUBLIC LOGIN / REGISTRATION
  // ====================================

  return (
    <main className="screen">
      <div className="auth-card">
        <h1 className="brand-wordmark"><img src={brandSubLogo} alt="BrandSub" /></h1>

        <p className="subtitle">
          Create, Brand & Grow Your VTU Business
        </p>

        <div className="tabs">
          <button
            type="button"
            className={
              mode === "login" ? "selected" : ""
            }
            onClick={() => {
              setMode("login");
              setError("");
              setMessage("");
            }}
          >
            Login
          </button>

          <button
            type="button"
            className={
              mode === "signup" ? "selected" : ""
            }
            onClick={() => {
              setMode("signup");
              setError("");
              setMessage("");
            }}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <label htmlFor="email">
            Email Address
          </label>

          <input
            id="email"
            type="email"
            placeholder="you@example.com"
            value={email}
            onChange={(e) =>
              setEmail(e.target.value)
            }
            required
            autoComplete="email"
          />

          <label htmlFor="password">
            Password
          </label>

          <input
            id="password"
            type="password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) =>
              setPassword(e.target.value)
            }
            required
            minLength={6}
            autoComplete={
              mode === "signup"
                ? "new-password"
                : "current-password"
            }
          />

          {error && (
            <div className="error">
              {error}
            </div>
          )}

          {message && (
            <div className="success">
              {message}
            </div>
          )}

          <button
            type="submit"
            className="primary"
            disabled={loading}
          >
            {loading
              ? "Please wait..."
              : mode === "login"
                ? "Login to BrandSub"
                : "Create My Account"}
          </button>
        </form>

        <p className="footnote">
          Powered by BrandSub Business Platform
        </p>
      </div>
    </main>
  );
}

// Native apps open the customer portal on every path.
// On the web, /customer opens the customer portal; other paths use owner/admin auth.
import CustomerEmailConfirmation, { useCustomerEmailConfirmation } from "./CustomerEmailConfirmation";

import { useCustomerStoreLink } from "./useCustomerStoreLink";

export default function App() {
  useCustomerStoreLink();
  const confirmEmail = useCustomerEmailConfirmation();
  const emailReturn = useCustomerEmailReturn();
  if (confirmEmail) return <CustomerEmailConfirmation />;
  if (emailReturn) return <CustomerEmailReturn />;
  const path = window.location.pathname.replace(/\/+$/, "") || "/";

  if (Capacitor.isNativePlatform() || path === "/customer") {
    return <BrandSubCustomerPortal />;
  }

  return <BrandSubOwnerApp />;
}
