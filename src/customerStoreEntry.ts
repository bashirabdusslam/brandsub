export const officialStore = { id: "915236a2-6c24-4b78-acbd-1353557ee357", slug: "brandsub" } as const;
export type StoreEntry = { slug: string; source: "link" | "referrer" | "remembered" | "official"; defaultOfficial: boolean };
export function validStoreSlug(value: string): boolean { return /^[a-z0-9][a-z0-9_-]{0,79}$/.test(value); }
export function isDefaultOfficialEntry(params: URLSearchParams, rememberedSlug?: string | null) {
  return (params.get("entry") === "official" && params.get("provider") === officialStore.slug)
    || (!params.get("provider") && rememberedSlug === officialStore.slug);
}
export function chooseGuestStore(params: URLSearchParams, referral: { providerSlug: string; consumed: boolean }, rememberedSlug?: string | null): StoreEntry {
  const explicit = params.get("provider");
  const automatic = isDefaultOfficialEntry(params);
  if (explicit && !automatic) return { slug: explicit, source: "link", defaultOfficial: false };
  if (referral.providerSlug && !referral.consumed) return { slug: referral.providerSlug, source: "referrer", defaultOfficial: false };
  if (rememberedSlug && !automatic) return { slug: rememberedSlug, source: "remembered", defaultOfficial: rememberedSlug === officialStore.slug };
  return { slug: officialStore.slug, source: "official", defaultOfficial: true };
}
export function registrationLink(slug: string) {
  if (!validStoreSlug(slug)) throw new Error("Invalid business slug.");
  const url = new URL("/customer", "https://brandsub.vercel.app");
  url.searchParams.set("provider", slug); url.searchParams.set("screen", "register");
  return url.toString();
}
/** Deep links (App Links, brandsub://) that select a provider. */
export function nativeStoreLink(value: string) { return parseProviderLink(value); }

export type ProviderEntryLink = { provider: string; screen: "register" | "login" };
const providerHosts = new Set(["brandsub.vercel.app", "www.brandsub.vercel.app"]);
function entryScreen(value: string | null): "register" | "login" | null {
  if (value === null || value === "register") return "register";
  return value === "login" ? "login" : null;
}
/**
 * Reads a provider from every link shape the app accepts:
 *  - https://brandsub.vercel.app/customer?provider=<slug>[&screen=register|login] (provider QR / copy link)
 *  - https://brandsub.vercel.app/?provider=<slug> and /join?provider=<slug> (utm_* keys are ignored)
 *  - brandsub://provider/<slug>, brandsub://join/<slug>, brandsub://provider?slug=<slug>
 *  - Play Store links carrying referrer=provider%3D<slug>
 * The slug passes the same check as ?provider=. Returns null for anything else.
 */
export function parseProviderLink(value: string): ProviderEntryLink | null {
  const text = value.trim();
  if (!text || text.length > 2048) return null;
  let url: URL;
  try { url = new URL(text); } catch { return null; }
  if (url.username || url.password) return null;
  const finish = (raw: string | null, screen: string | null = null): ProviderEntryLink | null => {
    const provider = (raw ?? "").trim().toLowerCase();
    const parsedScreen = entryScreen(screen);
    if (!provider || !validStoreSlug(provider) || !parsedScreen) return null;
    return { provider, screen: parsedScreen };
  };
  if (url.protocol === "brandsub:") {
    // brandsub://provider/<slug> parses as host "provider", path "/<slug>".
    const host = url.hostname.toLowerCase();
    if (host !== "provider" && host !== "join") return null;
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts.length > 1) return null;
    let slug = parts[0] ?? url.searchParams.get("slug") ?? url.searchParams.get("provider");
    try { slug = slug ? decodeURIComponent(slug) : slug; } catch { return null; }
    return finish(slug, url.searchParams.get("screen"));
  }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase();
  if (providerHosts.has(host) && !url.port) {
    // Only provider entry pages; confirmation and email-return links carry other keys and stay with their own handlers.
    const path = url.pathname.replace(/\/+$/, "") || "/";
    if (url.hash || (path !== "/customer" && path !== "/" && path !== "/join")) return null;
    if (url.searchParams.getAll("provider").length !== 1 || url.searchParams.getAll("screen").length > 1
      || Array.from(url.searchParams.keys()).some(key => key !== "provider" && key !== "screen" && !key.startsWith("utm_"))) return null;
    return finish(url.searchParams.get("provider"), url.searchParams.get("screen"));
  }
  if (host === "play.google.com" && url.searchParams.get("id") === "com.brandsub.app") {
    const referrer = new URLSearchParams(url.searchParams.get("referrer") ?? "");
    return finish(referrer.get("provider"));
  }
  return null;
}
/** Typed input on the Join screen: a full link, or just the provider code. */
export function parseProviderInput(value: string): ProviderEntryLink | null {
  const text = value.trim();
  const link = parseProviderLink(text);
  if (link) return link;
  if (/^(www\.)?brandsub\.vercel\.app\//i.test(text)) return parseProviderLink(`https://${text}`);
  const code = text.replace(/^@/, "").toLowerCase();
  return validStoreSlug(code) ? { provider: code, screen: "register" } : null;
}
