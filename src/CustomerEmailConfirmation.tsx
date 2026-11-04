import { useEffect, useState } from "react";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import type { PluginListenerHandle } from "@capacitor/core";
import { customerDb } from "./customerAuthClient";
import { useProviderSystemTheme } from "./useProviderSystemTheme";
import { confirmationDetails, confirmationPath, confirmationReceipt, nativeConfirmationUrl } from "./customerConfirmationLinks";

export function useCustomerEmailConfirmation() {
  useEffect(() => {
    if (Capacitor.getPlatform() !== "android") return;
    let disposed = false;
    let handling = false;
    let listener: PluginListenerHandle | undefined;
    const receive = async (value: string) => {
      if (disposed || handling) return;
      const link = nativeConfirmationUrl(value);
      if (!link) return;
      const current = new URL(window.location.href);
      if (current.pathname === confirmationPath) return;
      handling = true;
      try {
        const receipt = await confirmationReceipt(link.tokenHash);
        if (disposed) return;
        if (current.searchParams.get("confirmed_link") === receipt) return;
        try { if (sessionStorage.getItem("brandsub-last-email-link") === receipt) return; } catch { /* URL receipt still prevents launch loops. */ }
        const local = new URL(confirmationPath, window.location.origin);
        local.searchParams.set("provider", link.provider);
        local.searchParams.set("token_hash", link.tokenHash);
        window.location.replace(local.pathname + local.search);
      } finally { handling = false; }
    };
    void App.addListener("appUrlOpen", event => { void receive(event.url).catch(() => {}); }).then(handle => {
      if (disposed) void handle.remove(); else listener = handle;
    }).catch(() => {});
    void App.getLaunchUrl().then(result => { if (result?.url) void receive(result.url).catch(() => {}); }).catch(() => {});
    return () => { disposed = true; if (listener) void listener.remove(); };
  }, []);
  return window.location.pathname.replace(/\/+$/, "") === confirmationPath;
}

export default function CustomerEmailConfirmation() {
  const [details] = useState(() => confirmationDetails(new URL(window.location.href)));
  const [business, setBusiness] = useState<{ id: string; name: string; color: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useProviderSystemTheme(business?.color ?? "#170061");
  useEffect(() => {
    // Keep the one-time secret out of the current address and browser history.
    const clean = new URL(confirmationPath, window.location.origin);
    if (details) clean.searchParams.set("provider", details.provider);
    window.history.replaceState(window.history.state, "", clean.pathname + clean.search);
    let disposed = false;
    if (!details) { setError("This confirmation link is invalid. Request a new email."); setLoading(false); return; }
    void (async () => {
      try {
        const { data, error: rpcError } = await customerDb.rpc("brandsub_list_public_providers", { p_search: "" });
        if (rpcError || !Array.isArray(data)) throw new Error("Unable to load your provider. Please try again.");
        const selected = data.find(item => item?.business_slug === details.provider);
        if (!selected || typeof selected.business_id !== "string") throw new Error("This provider is currently unavailable. Please contact support.");
        if (!disposed) setBusiness({ id: selected.business_id,
          name: String(selected.brand_name || selected.business_name || details.provider),
          color: typeof selected.primary_color === "string" && /^#[0-9a-f]{6}$/i.test(selected.primary_color) ? selected.primary_color : "#170061" });
      } catch (err) { if (!disposed) setError(err instanceof Error ? err.message : "Unable to load your provider."); }
      finally { if (!disposed) setLoading(false); }
    })();
    return () => { disposed = true; };
  }, [details]);

  async function confirm() {
    if (!details || !business || busy) return;
    setBusy(true); setError("");
    try {
      const { data, error: verifyError } = await customerDb.auth.verifyOtp({ token_hash: details.tokenHash, type: "email" });
      if (verifyError || !data.user || !data.session || !data.user.email_confirmed_at) throw new Error("This link has expired or was already used. Return to sign in or request a new confirmation email.");
      // Metadata retains the signup choice; server account checks still decide access.
      if (data.user.user_metadata?.customer_provider_slug !== details.provider
        || data.user.user_metadata?.customer_provider_id !== business.id) {
        await customerDb.auth.signOut({ scope: "local" });
        throw new Error("This email link does not match the selected provider. Use the original confirmation email.");
      }
      const receipt = await confirmationReceipt(details.tokenHash);
      try { sessionStorage.setItem("brandsub-last-email-link", receipt); } catch { /* URL receipt also prevents replay on app launch. */ }
      const query = new URLSearchParams({ provider: details.provider, confirmed_link: receipt });
      window.location.replace(`/customer?${query.toString()}`);
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to confirm your email. Please try again."); }
    finally { setBusy(false); }
  }

  return <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24, boxSizing: "border-box", background: "#f4f5f8", color: "#151827", fontFamily: "system-ui, sans-serif" }}>
    <section style={{ width: "100%", maxWidth: 420, padding: 28, boxSizing: "border-box", background: "#fff", borderRadius: 24 }}>
      <h1 style={{ marginTop: 0, fontSize: 26 }}>{business?.name || details?.provider || "Email confirmation"}</h1>
      <p>Confirm your email to continue with this provider.</p>
      {loading && <p role="status">Loading your provider…</p>}
      {error && <p role="alert">{error}</p>}
      {business && <button type="button" disabled={busy || loading} onClick={() => { void confirm(); }} style={{ width: "100%", padding: 16, border: 0, borderRadius: 12, background: business.color, color: "#fff", font: "inherit", fontWeight: 650 }}>{busy ? "Confirming…" : "Verify Email"}</button>}
      <a href={details ? `/customer?provider=${encodeURIComponent(details.provider)}` : "/customer"} style={{ display: "block", marginTop: 24, color: "#343850" }}>Return to provider sign in</a>
    </section>
  </main>;
}
