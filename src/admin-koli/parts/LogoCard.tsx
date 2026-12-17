// Business logo upload, KoliData-style card. Same storage bucket, path and RPC as BusinessLogoUpload.
import { useCallback, useEffect, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { supabase } from "../../lib/supabase";
import { Icon } from "../icons";
import { Alerts, FormCard, Pill } from "../ui";

const BUCKET = "brandsub-logos";
const MAX_SIZE = 2 * 1024 * 1024;
const ALLOWED_TYPES = ["image/png", "image/jpeg", "image/webp"];

export default function LogoCard({ businessId, initial }: { businessId: string; initial?: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [savedLogo, setSavedLogo] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const logoPath = `${businessId}/logo`;

  const loadLogo = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const { data: files, error: listError } = await supabase.storage.from(BUCKET).list(businessId, { limit: 10, search: "logo" });
      if (listError) throw listError;
      if (!(files ?? []).some((item) => item.name === "logo")) { setSavedLogo(null); return; }
      const { data, error: signedError } = await supabase.storage.from(BUCKET).createSignedUrl(logoPath, 3600);
      if (signedError) throw signedError;
      if (!data?.signedUrl) throw new Error("Could not generate logo preview.");
      setSavedLogo(data.signedUrl);
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to load logo."); } finally { setLoading(false); }
  }, [businessId, logoPath]);
  useEffect(() => { void loadLogo(); }, [loadLogo]);
  useEffect(() => {
    if (!file) { setPreview(null); return; }
    const url = URL.createObjectURL(file); setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function pick(event: ChangeEvent<HTMLInputElement>) {
    setError(""); setSuccess("");
    const selected = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (!selected) return;
    if (!ALLOWED_TYPES.includes(selected.type)) { setFile(null); setError("Only PNG, JPG and WebP images are allowed."); return; }
    if (selected.size === 0 || selected.size > MAX_SIZE) { setFile(null); setError("Logo must be smaller than or equal to 2 MB."); return; }
    setFile(selected);
  }

  async function upload() {
    if (!file || uploading) return;
    setUploading(true); setError(""); setSuccess("");
    try {
      const { error: uploadError } = await supabase.storage.from(BUCKET).upload(logoPath, file, { contentType: file.type, cacheControl: "0", upsert: true });
      if (uploadError) throw uploadError;
      const { data, error: saveError } = await supabase.rpc("save_brandsub_owner_logo", { p_business_id: businessId });
      if (saveError) throw saveError;
      const result = data as { success?: boolean; logo_path?: string } | null;
      if (result?.success !== true || result.logo_path !== logoPath) throw new Error("Logo upload completed, but saving could not be confirmed.");
      await loadLogo(); setFile(null); setSuccess("Logo saved.");
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to upload logo."); } finally { setUploading(false); }
  }

  const shown = preview || savedLogo;
  return <FormCard icon="image" tone="blue" title="Logo" subtitle="Shown in your app and on your store page." aside={<Pill tone="green">Private storage</Pill>}>
    <div className="ka-upload">
      <div className="ka-upload-preview">{shown ? <img src={shown} alt="Business logo preview" /> : loading ? <small>Loading…</small> : <b>{(initial || "B").charAt(0).toUpperCase()}</b>}</div>
      <div>
        <input ref={input} id="ka-logo-file" className="ka-file" type="file" accept=".png,.jpg,.jpeg,.webp" onChange={pick} disabled={uploading} />
        {!file && <button type="button" className="ka-btn is-block" disabled={uploading || loading} onClick={() => input.current?.click()}><Icon name="upload" />{savedLogo ? "Replace logo" : "Choose logo"}</button>}
        {file && <>
          <div className="ka-filechip" style={{ marginTop: 0 }}><Icon name="image" /><span>{file.name}</span><b>{(file.size / 1024).toFixed(0)} KB</b></div>
          <div className="ka-actionrow" style={{ marginTop: 10 }}>
            <button type="button" className="ka-btn is-primary" disabled={uploading || loading} onClick={() => void upload()}><Icon name="check" />{uploading ? "Uploading…" : "Save logo"}</button>
            <button type="button" className="ka-btn" disabled={uploading} onClick={() => setFile(null)}>Cancel</button>
          </div>
        </>}
        <small>PNG, JPG or WebP, up to 2 MB. A square logo works best.</small>
      </div>
    </div>
    {(error || success) && <div style={{ marginTop: 14 }}><Alerts error={error} message={success} /></div>}
  </FormCard>;
}
