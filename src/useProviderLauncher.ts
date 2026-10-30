import { useEffect, useRef } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";

const Launcher = registerPlugin<{
  selectProvider(options: { businessId: string }): Promise<{
    success: boolean;
    changed: boolean;
    launcher: string;
    supported: boolean;
  }>;
}>("BrandSubLauncher");

/** Launcher branding only; this never changes authentication or provider membership. */
export function useProviderLauncher(businessId: string | null | undefined, ready: boolean) {
  const sequence = useRef<Promise<void>>(Promise.resolve());
  useEffect(() => {
    if (!ready || !businessId || Capacitor.getPlatform() !== "android") return;
    let cancelled = false;
    // Serialize provider changes so the most recent selection always wins.
    sequence.current = sequence.current.catch(() => {}).then(async () => {
      if (cancelled) return;
      try {
        await Launcher.selectProvider({ businessId });
      } catch {
        console.warn("Launcher branding could not be updated.");
      }
    });
    return () => { cancelled = true; };
  }, [businessId, ready]);
}
