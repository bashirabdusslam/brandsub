export type ProviderContactDetails = {
  business_id: string;
  whatsapp_number: string | null;
  phone_number: string | null;
  support_email: string | null;
};

export function normalizeContactPhone(value: string): string | null {
  if (!value.trim()) return null;
  if (value.length > 80) throw new Error("Phone number is too long.");
  let number = value.trim().replace(/[ ()-]/g, "");
  if (/^0[789]\d{9}$/.test(number)) number = "+234" + number.slice(1);
  else if (/^234[789]\d{9}$/.test(number)) number = "+" + number;
  if (!/^\+[1-9]\d{7,14}$/.test(number)) {
    throw new Error("Use a Nigerian mobile number or an international number starting with +.");
  }
  return number;
}

export function normalizeContactEmail(value: string): string | null {
  const email = value.trim();
  if (!email) return null;
  if (email.length > 254 || /[\s\x00-\x1f\x7f]/.test(email) || !/^[^@]+@[^@.]+(\.[^@.]+)+$/.test(email)) {
    throw new Error("Enter a valid support email address.");
  }
  return email;
}

export function parseProviderContacts(value: unknown, businessId: string): ProviderContactDetails {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid contact response.");
  const data = value as Record<string, unknown>;
  if (data.business_id !== businessId) throw new Error("Provider contact mismatch.");
  for (const field of ["whatsapp_number", "phone_number", "support_email"] as const) {
    if (data[field] !== null && typeof data[field] !== "string") throw new Error("Invalid contact response.");
    if (typeof data[field] === "string") {
      const normalized = field === "support_email" ? normalizeContactEmail(data[field]) : normalizeContactPhone(data[field]);
      if (normalized !== data[field]) throw new Error("Invalid contact format.");
    }
  }
  return data as ProviderContactDetails;
}

export function providerContactLinks(details: ProviderContactDetails) {
  // Revalidate before constructing fixed-scheme links; never accept a stored URL.
  const checked = parseProviderContacts(details, details.business_id);
  return {
    whatsapp: checked.whatsapp_number ? `https://wa.me/${checked.whatsapp_number.slice(1)}` : null,
    phone: checked.phone_number ? `tel:${checked.phone_number}` : null,
    email: checked.support_email ? `mailto:${encodeURIComponent(checked.support_email)}` : null,
  };
}
