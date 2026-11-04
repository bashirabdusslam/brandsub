import { useEffect } from "react";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import type { PluginListenerHandle } from "@capacitor/core";
import { nativeStoreLink } from "./customerStoreEntry";
export function useCustomerStoreLink() {
  useEffect(() => {
    if (Capacitor.getPlatform() !== "android") return;
    let disposed = false;
    let navigating = false;
    let listener: PluginListenerHandle | undefined;
    const receive = (value: string) => {
      if (disposed || navigating) return;
      const link = nativeStoreLink(value);
      if (!link) return;
      const current = new URL(window.location.href);
      if (current.pathname === "/customer" && current.searchParams.get("provider") === link.provider
        && current.searchParams.get("entry") !== "official") return;
      navigating = true;
      const query = new URLSearchParams({ provider: link.provider, screen: link.screen });
      window.location.replace(`/customer?${query.toString()}`);
    };
    void App.addListener("appUrlOpen", event => receive(event.url)).then(handle => {
      if (disposed) void handle.remove(); else listener = handle;
    }).catch(() => {});
    void App.getLaunchUrl().then(result => { if (result?.url) receive(result.url); }).catch(() => {});
    return () => { disposed = true; if (listener) void listener.remove(); };
  }, []);
}
