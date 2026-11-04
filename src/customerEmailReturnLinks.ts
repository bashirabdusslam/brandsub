export function validProviderSlug(value: string | null): value is string {
  return value !== null && /^[a-z0-9][a-z0-9_-]{0,79}$/.test(value);
}

export function customerReturnLinks(provider: string) {
  if (!validProviderSlug(provider)) return null;
  const query = new URLSearchParams({ provider });
  return {
    app: `com.brandsub.app://email-confirmed?${query.toString()}`,
    web: `/customer?${query.toString()}`,
  };
}

// Do not accept session credentials, arbitrary hosts, paths or providers.
export function providerFromEmailAppLink(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "com.brandsub.app:" || url.hostname !== "email-confirmed"
      || (url.pathname !== "" && url.pathname !== "/") || url.username || url.password
      || url.port || url.hash || url.searchParams.getAll("provider").length !== 1
      || Array.from(url.searchParams.keys()).some(key => key !== "provider")) return null;
    const provider = url.searchParams.get("provider");
    return validProviderSlug(provider) ? provider : null;
  } catch { return null; }
}
