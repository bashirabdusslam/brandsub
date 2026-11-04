/** Exact kobo display, including large ledger values and negative wallet entries. */
export function platformMoney(value: unknown): string {
  try {
    if (typeof value === "number" && !Number.isSafeInteger(value))
      return "Amount unavailable";
    const text = String(value ?? "0");
    if (!/^-?\d+$/.test(text)) return "Amount unavailable";
    const amount = BigInt(text);
    const absolute = amount < 0n ? -amount : amount;
    return `${amount < 0n ? "-" : ""}₦${new Intl.NumberFormat("en-NG").format(absolute / 100n)}.${String(absolute % 100n).padStart(2, "0")}`;
  } catch {
    return "Amount unavailable";
  }
}
