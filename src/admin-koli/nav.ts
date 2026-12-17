import { useLayoutEffect, useRef, useState } from "react";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import type { PluginListenerHandle } from "@capacitor/core";

export const adminPages = ["dashboard", "business", "analytics", "wallet", "customers", "subscription", "branding", "vtu", "referrals", "payments", "settlement", "errors", "kyc", "profile", "notifications"] as const;
export type AdminPage = typeof adminPages[number];

export const pageInfo: Record<AdminPage, { title: string; icon: string }> = {
  dashboard: { title: "Dashboard", icon: "home" },
  business: { title: "My Business", icon: "store" },
  analytics: { title: "Analytics", icon: "chart" },
  wallet: { title: "Wallet", icon: "wallet" },
  customers: { title: "Customers", icon: "users" },
  subscription: { title: "Subscription", icon: "crown" },
  branding: { title: "Branding", icon: "palette" },
  vtu: { title: "VTU & Pricing", icon: "plug" },
  referrals: { title: "Referral Settings", icon: "gift" },
  payments: { title: "Payment Gateway", icon: "card" },
  settlement: { title: "Settlement", icon: "bank" },
  errors: { title: "Error Logs", icon: "alert" },
  kyc: { title: "KYC Verification", icon: "shield" },
  profile: { title: "Profile", icon: "user" },
  notifications: { title: "Notifications", icon: "bell" },
};

export const navGroups: { label: string; pages: AdminPage[] }[] = [
  { label: "Main", pages: ["dashboard", "business", "analytics", "wallet", "customers"] },
  { label: "Management", pages: ["subscription", "branding", "vtu", "referrals", "payments", "settlement", "errors"] },
  { label: "Account", pages: ["kyc", "profile", "notifications"] },
];

/** Old workspace page IDs (pre-redesign) mapped to the new pages, so saved history keeps working. */
export const legacyPages: Record<string, AdminPage> = {
  overview: "dashboard", management: "customers", customers: "customers", wallet: "wallet", tiers: "customers",
  orders: "analytics", ledger: "analytics", pending: "errors", audit: "profile", notifications: "notifications",
  branding: "branding", appearance: "branding", contacts: "branding", services: "branding",
  providers: "vtu", plans: "vtu", "data-setup": "vtu", "airtime-settings": "vtu",
  payments: "payments", store: "business", app: "business",
};

export function toAdminPage(value: unknown): AdminPage | null {
  if (typeof value !== "string") return null;
  if ((adminPages as readonly string[]).includes(value)) return value as AdminPage;
  return legacyPages[value] ?? null;
}

type Frame = { id: string; page: AdminPage; x: number; y: number };
type State = { frames: Frame[]; index: number };

function read(key: string): State {
  try {
    const v = JSON.parse(sessionStorage.getItem(key) ?? "null") as { frames?: { id?: unknown; page?: unknown; x?: unknown; y?: unknown }[]; index?: unknown } | null;
    if (v && Array.isArray(v.frames) && v.frames.length > 0 && v.frames.length <= 200 && Number.isInteger(v.index)) {
      const frames: Frame[] = [];
      for (const f of v.frames) {
        const page = toAdminPage(f?.page);
        if (!page || typeof f?.id !== "string") return fresh();
        frames.push({ id: f.id, page, x: Number(f.x) || 0, y: Number(f.y) || 0 });
      }
      const index = v.index as number;
      if (index >= 0 && index < frames.length) return { frames, index };
    }
  } catch { /* start fresh */ }
  return fresh();
}
function fresh(): State { return { frames: [{ id: crypto.randomUUID(), page: "dashboard", x: 0, y: 0 }], index: 0 }; }

/** Same browser/Android-back behaviour as the previous workspace history, with the new page set. */
export function useAdminNav(businessId: string, options: { blocked: boolean; menuOpen: boolean; closeMenu: () => void; onBack: () => void }) {
  const key = `brandsub-owner-navigation:${businessId}`;
  const state = useRef<State | null>(null);
  if (!state.current) state.current = read(key);
  const [page, setPage] = useState<AdminPage>(() => state.current!.frames[state.current!.index].page);
  const latest = useRef(options); latest.current = options;
  const moving = useRef(false), restore = useRef(false);
  const current = () => state.current!.frames[state.current!.index];
  const save = () => { try { sessionStorage.setItem(key, JSON.stringify(state.current)); } catch { /* session only */ } };
  const capture = () => { if (restore.current) return; current().x = window.scrollX; current().y = window.scrollY; save(); };
  const marker = (f: Frame) => ({ ...window.history.state, __brandsubOwner: { businessId, id: f.id } });
  const go = (next: AdminPage) => {
    if (latest.current.blocked || moving.current || next === current().page) return;
    capture();
    const s = state.current!;
    s.frames = s.frames.slice(0, s.index + 1);
    const f = { id: crypto.randomUUID(), page: next, x: 0, y: 0 };
    s.frames.push(f); s.index++;
    if (s.frames.length > 200) { s.frames.shift(); s.index--; }
    window.history.pushState(marker(f), ""); save(); setPage(next); window.scrollTo(0, 0);
  };
  useLayoutEffect(() => {
    let disposed = false, handle: PluginListenerHandle | undefined, first = 0, second = 0;
    const scroll = () => { restore.current = true; first = requestAnimationFrame(() => { second = requestAnimationFrame(() => { if (!disposed) { window.scrollTo(current().x, current().y); restore.current = false; } }); }); };
    window.history.replaceState(marker(current()), "");
    const old = window.history.scrollRestoration; window.history.scrollRestoration = "manual"; scroll(); save();
    const pop = (e: PopStateEvent) => {
      const m = e.state?.__brandsubOwner; const s = state.current!;
      const index = m?.businessId === businessId ? s.frames.findIndex((f) => f.id === m.id) : -1;
      if (index < 0) { if (latest.current.blocked) { window.history.go(1); return; } latest.current.onBack(); return; }
      if (latest.current.blocked) { if (index !== s.index) window.history.go(s.index - index); return; }
      moving.current = false; latest.current.closeMenu(); s.index = index; save(); setPage(current().page); scroll();
    };
    const back = () => {
      if (latest.current.blocked || moving.current) return;
      if (latest.current.menuOpen) { latest.current.closeMenu(); return; }
      if (state.current!.index > 0) { capture(); moving.current = true; window.history.back(); } else latest.current.onBack();
    };
    window.addEventListener("popstate", pop); window.addEventListener("scroll", capture, { passive: true }); window.addEventListener("pagehide", capture);
    if (Capacitor.getPlatform() === "android") void App.addListener("backButton", back).then((h) => { if (disposed) void h.remove(); else handle = h; }).catch(() => {});
    return () => { capture(); disposed = true; cancelAnimationFrame(first); cancelAnimationFrame(second); window.history.scrollRestoration = old; window.removeEventListener("popstate", pop); window.removeEventListener("scroll", capture); window.removeEventListener("pagehide", capture); if (handle) void handle.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [businessId]);
  return { page, navigate: go };
}
