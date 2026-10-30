import { useEffect } from "react";
import { App } from "@capacitor/app";
import { Capacitor, registerPlugin } from "@capacitor/core";
import type { PluginListenerHandle } from "@capacitor/core";
import "./ProviderSystemTheme.css";

const BrandSubTheme = registerPlugin<{
  setTheme(options: { color: string }): Promise<void>;
}>("BrandSubTheme");

/** Provider brand color for browser theme hints and Android system-bar surfaces. */
export function useProviderSystemTheme(value: string) {
  const color = /^#[0-9a-f]{6}$/i.test(value) ? value : "#0F172A";
  useEffect(() => {
    const root = document.documentElement;
    const priorColor = root.style.getPropertyValue("--brandsub-system-color");
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const oldMetaColor = meta?.content;
    const themeMeta = meta ?? document.createElement("meta");
    if (!meta) {
      themeMeta.name = "theme-color";
      document.head.appendChild(themeMeta);
    }
    themeMeta.content = color;
    root.style.setProperty("--brandsub-system-color", color);
    const native = Capacitor.getPlatform() === "android";
    if (native) root.classList.add("brandsub-native-theme");
    let disposed = false;
    let listener: PluginListenerHandle | undefined;
    const apply = () => {
      if (disposed || !native) return;
      void BrandSubTheme.setTheme({ color }).catch(() => {
        console.error("Provider system theme could not be applied.");
      });
    };
    apply();
    if (native) {
      void App.addListener("appStateChange", ({ isActive }) => { if (isActive) apply(); })
        .then(handle => { if (disposed) void handle.remove(); else listener = handle; })
        .catch(() => { /* Theme is already applied for the current view. */ });
    }
    return () => {
      disposed = true;
      if (listener) void listener.remove();
      if (native) root.classList.remove("brandsub-native-theme");
      if (priorColor) root.style.setProperty("--brandsub-system-color", priorColor);
      else root.style.removeProperty("--brandsub-system-color");
      if (meta && oldMetaColor !== undefined) themeMeta.content = oldMetaColor;
      else if (!meta) themeMeta.remove();
    };
  }, [color]);
}
