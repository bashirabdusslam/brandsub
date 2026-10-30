import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { AndroidBiometryStrength, BiometricAuth } from "@aparajita/capacitor-biometric-auth";

// A local app lock for an existing authenticated session, never a server login or purchase authorisation.
export function useCustomerBiometricLock(userId: string | null) {
  const native = Capacitor.getPlatform() === "android";
  const key = userId ? `brandsub-biometric-lock-v1:${userId}` : "";
  const current = useRef(key);
  current.current = key;
  const prompt = useRef(false);
  const [state, setState] = useState({ key: "", enabled: false, locked: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let enabled = false;
    if (native && key) {
      try { enabled = localStorage.getItem(key) === "true"; }
      catch { /* Preference storage unavailable: do not offer to enable it. */ }
    }
    setState({ key, enabled, locked: enabled });
    setError("");
  }, [key, native]);
  useEffect(() => {
    if (!native || !key) return;
    let disposed = false;
    let remove: (() => Promise<void>) | undefined;
    void App.addListener("appStateChange", ({ isActive }) => {
      if (!isActive && !prompt.current) {
        setState(old => old.key === key && old.enabled ? { ...old, locked: true } : old);
      }
    }).then(handle => {
      if (disposed) void handle.remove();
      else remove = () => handle.remove();
    }).catch(() => {
      if (!disposed) {
        setState(old => old.key === key && old.enabled ? { ...old, locked: true } : old);
        setError("App lock could not start. Sign out and sign in again.");
      }
    });
    return () => { disposed = true; if (remove) void remove(); };
  }, [key, native]);

  async function authenticate(changePreference: boolean) {
    if (!native || !key || prompt.current || state.key !== key) return;
    const requestedKey = key;
    const enabling = !state.enabled;
    prompt.current = true;
    setBusy(true); setError("");
    try {
      const info = await BiometricAuth.checkBiometry();
      if (!info.strongBiometryIsAvailable) throw new Error("Set up fingerprint in your phone settings, then try again. If it is unavailable, sign out and use your password.");
      await BiometricAuth.authenticate({
        reason: changePreference ? "Confirm your fingerprint preference" : "Unlock your customer account",
        androidTitle: "BrandSub fingerprint",
        androidSubtitle: "Use your fingerprint to continue",
        androidBiometryStrength: AndroidBiometryStrength.strong,
        allowDeviceCredential: false,
        cancelTitle: "Cancel",
      });
      if (current.current !== requestedKey) return;
      if (changePreference) {
        // Never show enabled if persisting the preference failed.
        if (enabling) localStorage.setItem(requestedKey, "true");
        else localStorage.removeItem(requestedKey);
        setState({ key: requestedKey, enabled: enabling, locked: false });
      } else {
        setState(old => old.key === requestedKey ? { ...old, locked: false } : old);
      }
    } catch {
      if (current.current === requestedKey) setError("Fingerprint was not confirmed. Try again, or sign out and use your password. Make sure fingerprint is set up in your phone settings.");
    } finally {
      prompt.current = false;
      setBusy(false);
    }
  }
  return {
    native,
    ready: !native || !key || state.key === key,
    enabled: native && state.key === key && state.enabled,
    locked: native && !!key && (state.key !== key || state.locked),
    busy, error,
    toggle: () => authenticate(true),
    unlock: () => authenticate(false),
  };
}
