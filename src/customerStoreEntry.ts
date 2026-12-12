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
export function nativeStoreLink(value: string) {
  try {
    const url = new URL(value);
    const provider = url.searchParams.get("provider");
    const screen = url.searchParams.get("screen") ?? "register";
    if (url.origin !== "https://brandsub.vercel.app" || url.pathname !== "/customer" || url.hash
      || url.username || url.password || !provider || !validStoreSlug(provider)
      || url.searchParams.getAll("provider").length !== 1 || url.searchParams.getAll("screen").length > 1
      || (screen !== "register" && screen !== "login")
      || Array.from(url.searchParams.keys()).some(key => key !== "provider" && key !== "screen")) return null;
    return { provider, screen };
  } catch { return null; }
}
