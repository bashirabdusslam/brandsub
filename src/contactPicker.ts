import { Capacitor } from "@capacitor/core";
import { Contacts } from "@capacitor-community/contacts";

/**
 * Pick a phone number from the device's contacts.
 * Android app: @capacitor-community/contacts pickContact (system picker, READ_CONTACTS).
 * Web: the Contact Picker API when the browser has it; otherwise the button is hidden.
 * Only the chosen number is read; nothing from the address book is stored or sent.
 */
type WebContactsManager = { select: (properties: string[], options?: { multiple?: boolean }) => Promise<{ tel?: string[] }[]> };

function webContacts(): WebContactsManager | null {
  if (typeof navigator === "undefined") return null;
  const manager = (navigator as Navigator & { contacts?: WebContactsManager }).contacts;
  return manager && typeof manager.select === "function" ? manager : null;
}

export function contactPickerAvailable(): boolean {
  if (Capacitor.isNativePlatform()) return Capacitor.getPlatform() === "android" && Capacitor.isPluginAvailable("Contacts");
  return webContacts() !== null;
}

/** Nigerian numbers to 11-digit local format: strips spaces/dashes/brackets, +234 / 234 / 00234 -> 0. */
export function normaliseNigerianPhone(raw: string): string {
  let digits = raw.replace(/[^0-9+]/g, "").replace(/(?!^)\+/g, "");
  digits = digits.replace(/^\+/, "");
  if (digits.startsWith("00234")) digits = digits.slice(5);
  else if (digits.startsWith("234") && digits.length >= 13) digits = digits.slice(3);
  if (digits.length === 10 && /^[789]/.test(digits)) digits = "0" + digits;
  return digits;
}

/** Returns the picked number normalised, or null when the user cancels or the contact has no number. */
export async function pickContactPhone(): Promise<string | null> {
  if (Capacitor.isNativePlatform()) {
    let permission = await Contacts.checkPermissions();
    if (permission.contacts !== "granted" && permission.contacts !== "limited") permission = await Contacts.requestPermissions();
    if (permission.contacts !== "granted" && permission.contacts !== "limited") throw new Error("Allow contacts access to pick a number.");
    const result = await Contacts.pickContact({ projection: { phones: true } });
    const phones = result.contact.phones ?? [];
    const mobile = phones.find((phone) => phone.type === "mobile" && phone.number) ?? phones.find((phone) => phone.number);
    return mobile?.number ? normaliseNigerianPhone(mobile.number) : null;
  }
  const manager = webContacts();
  if (!manager) return null;
  const picked = await manager.select(["tel"], { multiple: false });
  const number = picked[0]?.tel?.find((value) => value.trim());
  return number ? normaliseNigerianPhone(number) : null;
}
