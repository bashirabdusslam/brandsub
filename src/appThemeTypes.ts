export type AppThemeCode = "brandsub" | "lunosub";
export function parseAppTheme(value: unknown, businessId: string): AppThemeCode {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid app theme response.");
  const data = value as Record<string, unknown>;
  if (data.business_id !== businessId || (data.theme_code !== "brandsub" && data.theme_code !== "lunosub")) {
    throw new Error("App theme could not be confirmed.");
  }
  return data.theme_code;
}
