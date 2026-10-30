import { useEffect, useState } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";

type Referral = { status: string; providerSlug: string; consumed: boolean };
const Referrer = registerPlugin<{
  getProvider(): Promise<Referral>;
  markApplied(options: { providerSlug: string }): Promise<{ success: boolean }>;
}>("BrandSubInstallReferrer");
const empty: Referral = { status: "none", providerSlug: "", consumed: false };
let bootstrap: Promise<Referral> | undefined;

export function useInstallProvider() {
  const native = Capacitor.getPlatform() === "android";
  const [state, setState] = useState({ ready: !native, ...empty });
  useEffect(() => {
    if (!native) return;
    let active = true;
    bootstrap ??= Referrer.getProvider().then(value => {
      if (!value || typeof value.providerSlug !== "string" ||
          (value.providerSlug && !/^[a-z0-9][a-z0-9_-]{0,79}$/.test(value.providerSlug))) return empty;
      return { status: String(value.status), providerSlug: value.providerSlug, consumed: value.consumed === true };
    }).catch(() => ({ ...empty, status: "unavailable" }));
    void bootstrap.then(value => { if (active) setState({ ready: true, ...value }); });
    return () => { active = false; };
  }, [native]);
  return state;
}

export async function markInstallProviderApplied(providerSlug: string) {
  if (Capacitor.getPlatform() !== "android" || !providerSlug) return;
  try { await Referrer.markApplied({ providerSlug }); }
  catch { /* The remembered provider remains usable; retry on the next launch. */ }
}
