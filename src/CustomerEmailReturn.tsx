import { useEffect } from "react";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import type { PluginListenerHandle } from "@capacitor/core";
import { customerEmailReturnFailed, isCustomerEmailReturn } from "./customerEmailReturnBootstrap";
import { customerReturnLinks, providerFromEmailAppLink } from "./customerEmailReturnLinks";

export function useCustomerEmailReturn() {
  const native = Capacitor.getPlatform() === "android";
  useEffect(() => {
    if (!native) return;
    let disposed = false;
    let listener: PluginListenerHandle | undefined;
    let navigating = false;
    const receive = (value: string) => {
      if (disposed || navigating) return;
      const provider = providerFromEmailAppLink(value);
      if (!provider) return;
      const links = customerReturnLinks(provider);
      if (!links) return;
      const current = new URL(window.location.href);
      if (current.pathname === "/customer" && current.searchParams.get("provider") === provider
        && !current.searchParams.has("email_return")) return;
      navigating = true;
      // Reload the local customer entry so its provider state and registration
      // intent initialize together. Server membership checks remain authoritative.
      window.location.replace(links.web);
    };
    void App.addListener("appUrlOpen", event => receive(event.url)).then(handle => {
      if (disposed) void handle.remove(); else listener = handle;
    }).catch(() => { /* The launch URL can still work on a cold start. */ });
    void App.getLaunchUrl().then(result => {
      if (result?.url) receive(result.url);
    }).catch(() => { /* Opening the app normally has no callback. */ });
    return () => { disposed = true; if (listener) void listener.remove(); };
  }, [native]);
  return !native && isCustomerEmailReturn;
}

export default function CustomerEmailReturn() {
  const provider = new URLSearchParams(window.location.search).get("provider") ?? "";
  const links = customerReturnLinks(provider);
  return (
    <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24,
      boxSizing: "border-box", background: "#f4f5f8", color: "#151827", fontFamily: "system-ui, sans-serif" }}>
      <section style={{ width: "100%", maxWidth: 420, padding: 28, boxSizing: "border-box",
        background: "#fff", borderRadius: 24, boxShadow: "0 12px 40px #15182712" }}>
        <h1 style={{ marginTop: 0, fontSize: 26 }}>Return to your provider</h1>
        {customerEmailReturnFailed ? <p role="alert">This email link could not be completed. Return to registration and request a new confirmation email.</p>
          : <p>If your email was confirmed, continue to <strong>{provider || "your provider"}</strong> and sign in to finish setting up your account.</p>}
        {links && !customerEmailReturnFailed ? <>
          <a href={links.app} style={{ display: "block", textAlign: "center", padding: 16, marginTop: 24,
            borderRadius: 12, background: "#170061", color: "#fff", textDecoration: "none", fontWeight: 650 }}>Open Customer App</a>
          <a href={links.web} style={{ display: "block", textAlign: "center", padding: 16, marginTop: 12,
            borderRadius: 12, color: "#170061", border: "1px solid #ddd", textDecoration: "none" }}>Continue on Website</a>
          <p style={{ fontSize: 14, color: "#555", lineHeight: 1.6 }}>Open Customer App requires the updated Android app. If it is not installed, continue on the website.</p>
        </> : <a href="/customer" style={{ color: "#170061" }}>Return to customer sign in</a>}
      </section>
    </main>
  );
}
