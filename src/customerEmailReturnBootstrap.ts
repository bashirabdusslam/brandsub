// Imported before either Supabase client. Confirmation has already happened on
// Supabase; this return page never transfers a browser session to a native app.
const current = new URL(window.location.href);
export const isCustomerEmailReturn = current.pathname.replace(/\/+$/, "") === "/customer"
  && current.searchParams.get("email_return") === "1";
const fragment = new URLSearchParams(current.hash.slice(1));
export const customerEmailReturnFailed = isCustomerEmailReturn && (
  current.searchParams.has("error") || current.searchParams.has("error_code")
  || fragment.has("error") || fragment.has("error_code")
);
if (isCustomerEmailReturn) {
  const clean = new URL("/customer", current.origin);
  clean.searchParams.set("email_return", "1");
  const provider = current.searchParams.get("provider");
  if (provider) clean.searchParams.set("provider", provider);
  window.history.replaceState(window.history.state, "", clean.pathname + clean.search);
}
