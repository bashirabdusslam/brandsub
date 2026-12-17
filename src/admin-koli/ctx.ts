import type { Overview } from "./data";
import type { AdminPage } from "./nav";

export type Branding = { business_id: string; display_name: string; tagline: string; primary_color: string; secondary_color: string };

export type AdminCtx = {
  businessId: string;
  overview: Overview | null;
  branding: Branding | null;
  email: string;
  pendingCount: number;
  navigate: (page: AdminPage) => void;
  setBusy: (busy: boolean) => void;
  reloadOverview: () => void;
  reloadBranding: () => void;
};
