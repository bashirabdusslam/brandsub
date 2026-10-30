export function providerPlayStoreLink(slug: string): string {
  if (!/^[a-z0-9][a-z0-9_-]{0,79}$/.test(slug)) throw new Error("Invalid provider slug.");
  const url = new URL("https://play.google.com/store/apps/details");
  url.searchParams.set("id", "com.brandsub.app");
  url.searchParams.set("referrer", new URLSearchParams({ provider: slug }).toString());
  return url.toString();
}
