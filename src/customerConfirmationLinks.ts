export const confirmationPath = "/customer/confirm";
export function isProviderSlug(value: string | null): value is string {
  return value !== null && /^[a-z0-9][a-z0-9_-]{0,79}$/.test(value);
}
export function confirmationDetails(url: URL) {
  if (url.pathname !== confirmationPath || url.hash || url.username || url.password || url.port
    || url.searchParams.getAll("provider").length !== 1 || url.searchParams.getAll("token_hash").length !== 1
    || Array.from(url.searchParams.keys()).some(key => key !== "provider" && key !== "token_hash")) return null;
  const provider = url.searchParams.get("provider");
  const tokenHash = url.searchParams.get("token_hash");
  if (!isProviderSlug(provider) || !tokenHash || !/^[a-zA-Z0-9_-]{32,256}$/.test(tokenHash)) return null;
  return { provider, tokenHash };
}
export function nativeConfirmationUrl(value: string) {
  try {
    const url = new URL(value);
    if (url.origin !== "https://brandsub.vercel.app") return null;
    return confirmationDetails(url);
  } catch { return null; }
}
export async function confirmationReceipt(tokenHash: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(tokenHash));
  return Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, "0")).join("");
}
