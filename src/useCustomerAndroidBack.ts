import { useEffect, useRef } from "react";
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import type { PluginListenerHandle } from "@capacitor/core";

export const CUSTOMER_BACK_EVENT = "brandsub:customer-back";

export function useCustomerAndroidBack(onBack: () => boolean) {
  const handler = useRef(onBack);
  handler.current = onBack;

  useEffect(() => {
    if (Capacitor.getPlatform() !== "android") return;

    let disposed = false;
    let listener: PluginListenerHandle | undefined;
    let handling = false;

    void App.addListener("backButton", () => {
      if (disposed || handling) return;
      handling = true;

      try {
        const dialogs =
          document.querySelectorAll<HTMLDialogElement>("dialog[open]");
        const dialog = dialogs.item(dialogs.length - 1);

        if (dialog) {
          const allowed = dialog.dispatchEvent(
            new Event("cancel", { cancelable: true }),
          );
          if (allowed && dialog.isConnected && dialog.open) {
            dialog.close();
          }
          return;
        }

        const event = new Event(CUSTOMER_BACK_EVENT, {
          cancelable: true,
        });

        if (!window.dispatchEvent(event)) return;
        if (handler.current()) return;

        if (window.confirm("Close BrandSub?")) {
          void App.exitApp().catch(() => {});
        }
      } finally {
        window.setTimeout(() => {
          handling = false;
        }, 250);
      }
    })
      .then((handle) => {
        if (disposed) void handle.remove();
        else listener = handle;
      })
      .catch(() => {
        console.error("Could not attach Android Back navigation.");
      });

    return () => {
      disposed = true;
      if (listener) void listener.remove();
    };
  }, []);
}