import { useEffect, useRef } from "react";
import { Capacitor } from "@capacitor/core";

type Entry<T> = {
  scope: string;
  snapshot: T;
};

const key = "brandsubCustomerNavigation";

export function useCustomerBrowserNavigation<T>({
  scope,
  snapshot,
  enabled = true,
  restore,
}: {
  scope: string;
  snapshot: T;
  enabled?: boolean;
  restore: (value: unknown) => boolean;
}) {
  const latest = useRef({ snapshot, restore });
  latest.current = { snapshot, restore };

  const previous = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled || Capacitor.isNativePlatform()) return;

    const entry: Entry<T> = {
      scope,
      snapshot: latest.current.snapshot,
    };

    previous.current = JSON.stringify(entry.snapshot);

    const state =
      history.state && typeof history.state === "object"
        ? history.state
        : {};

    history.replaceState(
      { ...state, [key]: entry },
      "",
      window.location.href,
    );

    const onPop = (event: PopStateEvent) => {
      const target = event.state?.[key] as Entry<unknown> | undefined;
      if (!target || target.scope !== scope) return;

      const current = latest.current.snapshot;

      const keepCurrentScreen = () => {
        history.pushState(
          { [key]: { scope, snapshot: current } },
          "",
          window.location.href,
        );
      };

      const dialog =
        document.querySelector<HTMLDialogElement>("dialog[open]");

      if (dialog?.getAttribute("aria-busy") === "true") {
        keepCurrentScreen();
        return;
      }

      if (
        dialog &&
        current &&
        typeof current === "object" &&
        "accountSheet" in current &&
        current.accountSheet === null
      ) {
        const allowed = dialog.dispatchEvent(
          new Event("cancel", { cancelable: true }),
        );

        if (allowed && dialog.open) dialog.close();
        keepCurrentScreen();
        return;
      }

      if (!latest.current.restore(target.snapshot)) {
        keepCurrentScreen();
        return;
      }

      previous.current = JSON.stringify(target.snapshot);
    };

    window.addEventListener("popstate", onPop);

    return () => {
      window.removeEventListener("popstate", onPop);
      previous.current = null;
    };
  }, [enabled, scope]);

  const serialized = JSON.stringify(snapshot);

  useEffect(() => {
    if (
      !enabled ||
      Capacitor.isNativePlatform() ||
      previous.current === null ||
      previous.current === serialized
    ) {
      return;
    }

    previous.current = serialized;

    const state =
      history.state && typeof history.state === "object"
        ? history.state
        : {};

    history.pushState(
      {
        ...state,
        [key]: {
          scope,
          snapshot: latest.current.snapshot,
        },
      },
      "",
      window.location.href,
    );
  }, [enabled, scope, serialized]);
}