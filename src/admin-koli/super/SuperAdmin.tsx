import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { supabase } from "../../lib/supabase";
import Shell from "../Shell";
import type { ShellGroup } from "../Shell";
import { errText } from "../data";
import { Note } from "../ui";
import { useAdminAction } from "./data";
import type { Provider, Snapshot } from "./data";
import type { SuperCtx, SuperPage } from "./parts";
import Home from "./pages/Home";
import Providers from "./pages/Providers";
import ProviderPage from "./pages/ProviderPage";
import Transactions from "./pages/Transactions";
import { AuditLog, Customers, ErrorLogs, WalletLog } from "./pages/Money";
import { Broadcast, Gateways, Plans, Settings, Suppliers } from "./pages/Platform";

const info: Record<Exclude<SuperPage, "provider">, { title: string; icon: string }> = {
  home: { title: "Needs attention", icon: "bell" },
  providers: { title: "Providers", icon: "store" },
  transactions: { title: "Transactions", icon: "receipt" },
  customers: { title: "Customers", icon: "users" },
  wallet: { title: "Wallet & credits", icon: "wallet" },
  plans: { title: "Subscription plans", icon: "crown" },
  suppliers: { title: "Suppliers & VTU", icon: "plug" },
  gateways: { title: "Payment gateways", icon: "card" },
  errors: { title: "Error logs", icon: "alert" },
  broadcast: { title: "Broadcast", icon: "send" },
  audit: { title: "Audit log", icon: "shield" },
  settings: { title: "Settings", icon: "user" },
};
const groups: { label: string; pages: Exclude<SuperPage, "provider">[] }[] = [
  { label: "Main", pages: ["home", "providers", "transactions", "customers", "wallet"] },
  { label: "Management", pages: ["plans", "suppliers", "gateways", "errors", "broadcast"] },
  { label: "Account", pages: ["audit", "settings"] },
];
type Frame = { page: SuperPage; providerId?: string };

export default function SuperAdmin({ email, onLogout }: { email: string; onLogout: () => void | Promise<void> }) {
  const [frame, setFrame] = useState<Frame>({ page: "home" });
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [snapError, setSnapError] = useState("");
  const [attention, setAttention] = useState(0);
  const [logoutBusy, setLogoutBusy] = useState(false);
  const cache = useRef(new Map<string, Provider>());
  const loadSnapshot = useCallback(async () => {
    setSnapError("");
    try {
      const { data, error } = await supabase.rpc("brandsub_admin_snapshot");
      if (error) throw error;
      if (!data || !Array.isArray((data as Snapshot).plans)) throw new Error("Invalid admin response.");
      setSnapshot(data as Snapshot);
    } catch (e) { setSnapError(errText(e)); }
  }, []);
  useEffect(() => { void loadSnapshot(); }, [loadSnapshot]);
  const admin = useAdminAction(email, () => { void loadSnapshot(); });

  useEffect(() => {
    window.history.replaceState({ ...window.history.state, __brandsubSuper: { page: "home" } }, "");
    const pop = (e: PopStateEvent) => {
      const f = e.state?.__brandsubSuper as Frame | undefined;
      if (!f) return;
      if (f.page === "provider" && !(f.providerId && cache.current.has(f.providerId))) { setFrame({ page: "providers" }); return; }
      setFrame(f); window.scrollTo(0, 0);
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);
  const navigate = useCallback((page: SuperPage, provider?: Provider) => {
    if (admin.busy) return;
    if (provider) cache.current.set(provider.id, provider);
    const f: Frame = { page, providerId: provider?.id };
    window.history.pushState({ ...window.history.state, __brandsubSuper: f }, "");
    setFrame(f); window.scrollTo(0, 0);
  }, [admin.busy]);

  async function signOut() {
    if (logoutBusy || admin.busy) return;
    setLogoutBusy(true);
    try { await onLogout(); } catch (e) { setSnapError(errText(e)); } finally { setLogoutBusy(false); }
  }

  const ctx: SuperCtx = { email, snapshot, reloadSnapshot: () => void loadSnapshot(), navigate, openProvider: (p) => navigate("provider", p), admin, attention, setAttention };
  const provider = frame.providerId ? cache.current.get(frame.providerId) : undefined;
  const page: Exclude<SuperPage, "provider"> = frame.page === "provider" ? "providers" : frame.page;
  const shellGroups: ShellGroup[] = groups.map((g) => ({ label: g.label, items: g.pages.map((id) => ({ id, ...info[id], badge: id === "home" ? attention : id === "providers" ? snapshot?.pending_review : undefined })) }));
  const pages: Record<Exclude<SuperPage, "provider">, () => ReactNode> = {
    home: () => <Home ctx={ctx} />, providers: () => <Providers ctx={ctx} />, transactions: () => <Transactions ctx={ctx} />,
    customers: () => <Customers />, wallet: () => <WalletLog ctx={ctx} />, plans: () => <Plans ctx={ctx} />,
    suppliers: () => <Suppliers />, gateways: () => <Gateways />, errors: () => <ErrorLogs ctx={ctx} />,
    broadcast: () => <Broadcast />, audit: () => <AuditLog ctx={ctx} />, settings: () => <Settings ctx={ctx} onLogout={() => void signOut()} />,
  };

  return <Shell product="Super Admin" groups={shellGroups} active={page} onNavigate={(id) => navigate(id as SuperPage)}
    title={frame.page === "provider" && provider ? provider.business_name : info[page].title} subtitle="BRANDSUB PLATFORM"
    avatar={(email[0] ?? "A").toUpperCase()} onAvatar={() => navigate("settings")} onBell={() => navigate("home")} bellDot={attention > 0}
    onLogout={() => void signOut()} logoutBusy={logoutBusy} disabled={admin.busy} collapseKey="brandsub-superadmin-collapsed"
    narrow={["broadcast", "settings", "suppliers", "gateways"].includes(page) && frame.page !== "provider"}>
    {snapError && <Note tone="red" icon="alert">{snapError}</Note>}
    <div key={frame.page + (frame.providerId ?? "")}>{frame.page === "provider" && provider ? <ProviderPage ctx={ctx} provider={provider} /> : pages[page]()}</div>
  </Shell>;
}
