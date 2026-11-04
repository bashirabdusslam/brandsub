import { useEffect, useState } from "react";
import { registrationLink } from "./customerStoreEntry";
import "./ProviderCustomerQr.css";
export default function ProviderCustomerQr({ businessSlug, businessName }: { businessSlug: string; businessName: string }) {
  const [qr, setQr] = useState<{ link: string; image: string } | null>(null);
  const [error, setError] = useState("");
  let link = "";
  try { link = registrationLink(businessSlug); } catch { /* Display a safe unavailable state below. */ }
  useEffect(() => {
    let disposed = false;
    setQr(null); setError("");
    if (!link) { setError("This business link is unavailable."); return; }
    void import("qrcode").then(module => module.default.toDataURL(link, {
      width: 512, margin: 4, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" },
    })).then(image => { if (!disposed) setQr({ link, image }); })
      .catch(() => { if (!disposed) setError("The QR code could not load. You can still use Copy Link above."); });
    return () => { disposed = true; };
  }, [link]);
  const current = qr?.link === link ? qr : null;
  return <div className="pcq-card">
    <div><h3>Registration QR Code</h3><p>Customers scan this code to create their {businessName} account. Their business is selected automatically.</p>
      {error && <p role="alert">{error}</p>}
      {!error && !current && <p role="status">Generating QR code…</p>}
      {current && <a className="pcq-download" href={current.image} download={`${businessSlug}-registration-qr.png`}>Download QR Code</a>}
    </div>
    {current && <img className="pcq-image" src={current.image} width="200" height="200" alt={`${businessName} registration QR code`} />}
  </div>;
}
