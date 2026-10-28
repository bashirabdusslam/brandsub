export type WalletOverview = {
  business_id: string;
  wallet_id: string | null;
  currency: "NGN";
  status: "not_created" | "pending" | "active" | "frozen";
  balance_kobo: string | null;
  funding_enabled: false;
  spending_enabled: false;
};
export function parseWallet(value: unknown, businessId: string): WalletOverview {
  if (!value || typeof value !== "object") throw new Error("Invalid wallet response.");
  const w = value as WalletOverview;
  if (w.business_id !== businessId || w.currency !== "NGN" ||
      !["not_created", "pending", "active", "frozen"].includes(w.status) ||
      w.funding_enabled !== false || w.spending_enabled !== false) {
    throw new Error("Wallet verification failed.");
  }
  if (w.status === "not_created") {
    if (w.wallet_id !== null || w.balance_kobo !== null) throw new Error("Invalid wallet setup response.");
  } else if (typeof w.wallet_id !== "string" || !w.wallet_id ||
      typeof w.balance_kobo !== "string" || !/^-?\d+$/.test(w.balance_kobo)) {
    throw new Error("Invalid wallet balance response.");
  }
  return w;
}
export function formatKobo(value: string): string {
  if (!/^-?\d+$/.test(value)) throw new Error("Invalid balance.");
  const amount = BigInt(value);
  const absolute = amount < 0n ? -amount : amount;
  return `${amount < 0n ? "−" : ""}₦${new Intl.NumberFormat("en-NG").format(absolute / 100n)}.${String(absolute % 100n).padStart(2, "0")}`;
}
