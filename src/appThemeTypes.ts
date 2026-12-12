export const APP_THEME_CODES = ["brandsub", "lunosub", "kasuwa"] as const;
export type AppThemeCode = typeof APP_THEME_CODES[number];
export function isAppThemeCode(value: unknown): value is AppThemeCode {
  return typeof value === "string" && (APP_THEME_CODES as readonly string[]).includes(value);
}
export function parseAppTheme(value: unknown, businessId: string): AppThemeCode {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid app theme response.");
  const data = value as Record<string, unknown>;
  if (data.business_id !== businessId || !isAppThemeCode(data.theme_code)) {
    throw new Error("App theme could not be confirmed.");
  }
  return data.theme_code;
}
