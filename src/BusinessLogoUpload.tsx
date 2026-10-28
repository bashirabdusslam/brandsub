
import { useCallback, useEffect, useState } from "react";
import type { ChangeEvent } from "react";
import { supabase } from "./lib/supabase";
import "./BusinessLogoUpload.css";

type Props = {
  businessId: string;
  onLogoUrlChange?: (url: string | null) => void;
};

const BUCKET = "brandsub-logos";
const MAX_SIZE = 2 * 1024 * 1024;

const ALLOWED_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
];

export default function BusinessLogoUpload({
  businessId,
  onLogoUrlChange,
}: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [savedLogo, setSavedLogo] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const logoPath = `${businessId}/logo`;

  // Load existing logo from private Supabase Storage.
  const loadLogo = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const { data: files, error: listError } =
        await supabase.storage
          .from(BUCKET)
          .list(businessId, {
            limit: 10,
            search: "logo",
          });

      if (listError) throw listError;

      const exists = (files ?? []).some(
        (item) => item.name === "logo"
      );

      if (!exists) {
        setSavedLogo(null);
        onLogoUrlChange?.(null);
        return;
      }

      const { data, error: signedError } =
        await supabase.storage
          .from(BUCKET)
          .createSignedUrl(logoPath, 3600);

      if (signedError) throw signedError;

      if (!data?.signedUrl) {
        throw new Error("Could not generate logo preview.");
      }

      setSavedLogo(data.signedUrl);
      onLogoUrlChange?.(data.signedUrl);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load logo."
      );
    } finally {
      setLoading(false);
    }
  }, [businessId, logoPath, onLogoUrlChange]);

  useEffect(() => {
    void loadLogo();
  }, [loadLogo]);

  // Generate a local preview before uploading.
  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    setPreview(objectUrl);

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  function handleFileChange(
    event: ChangeEvent<HTMLInputElement>
  ) {
    setError("");
    setSuccess("");

    const selected = event.target.files?.[0] ?? null;

    // Allow selecting the same file again.
    event.target.value = "";

    if (!selected) return;

    if (!ALLOWED_TYPES.includes(selected.type)) {
      setFile(null);
      setError(
        "Only PNG, JPG and WebP images are allowed."
      );
      return;
    }

    if (selected.size === 0 || selected.size > MAX_SIZE) {
      setFile(null);
      setError(
        "Logo must be smaller than or equal to 2 MB."
      );
      return;
    }

    setFile(selected);
  }

  async function uploadLogo() {
    if (!file || uploading) return;

    setUploading(true);
    setError("");
    setSuccess("");

    try {
      // Upload or replace only this business's logo.
      const { error: uploadError } =
        await supabase.storage
          .from(BUCKET)
          .upload(logoPath, file, {
            contentType: file.type,
            cacheControl: "0",
            upsert: true,
          });

      if (uploadError) throw uploadError;

      // Confirm uploaded object and save logo_path.
      const { data, error: saveError } =
        await supabase.rpc(
          "save_brandsub_owner_logo",
          {
            p_business_id: businessId,
          }
        );

      if (saveError) throw saveError;

      const result = data as {
        success?: boolean;
        logo_path?: string;
      } | null;

      if (
        result?.success !== true ||
        result.logo_path !== logoPath
      ) {
        throw new Error(
          "Logo upload completed, but saving could not be confirmed."
        );
      }

      await loadLogo();
      setFile(null);

      setSuccess(
        "Business logo uploaded and saved successfully!"
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to upload logo."
      );
    } finally {
      setUploading(false);
    }
  }

  const displayedLogo = preview || savedLogo;

  return (
    <section className="bl-panel">
      <div className="bl-heading">
        <div>
          <h2>Business Logo</h2>
          <p>
            Upload your business logo for your future VTU app.
          </p>
        </div>

        <span className="bl-private-badge">
          Private Storage
        </span>
      </div>

      <div className="bl-content">
        <div className="bl-preview">
          {displayedLogo ? (
            <img
              src={displayedLogo}
              alt="Business logo preview"
            />
          ) : (
            <div className="bl-placeholder">
              <span>B</span>
              <small>
                {loading
                  ? "Loading..."
                  : "No logo uploaded"}
              </small>
            </div>
          )}
        </div>

        <div className="bl-controls">
          <label htmlFor="bl-file">
            Choose Your Logo
          </label>

          <input
            id="bl-file"
            type="file"
            accept=".png,.jpg,.jpeg,.webp"
            onChange={handleFileChange}
            disabled={uploading}
          />

          {file && (
            <div className="bl-selected">
              <strong>{file.name}</strong>
              <span>
                {(file.size / 1024).toFixed(1)} KB
              </span>
            </div>
          )}

          <p className="bl-help">
            Supported: PNG, JPG, WebP. Maximum: 2 MB.
            A square logo is recommended.
          </p>

          <button
            type="button"
            className="bl-upload"
            onClick={() => void uploadLogo()}
            disabled={!file || uploading || loading}
          >
            {uploading
              ? "Uploading Logo..."
              : savedLogo
                ? "Save New Logo"
                : "Upload Logo"}
          </button>

          <button
            type="button"
            className="bl-refresh"
            onClick={() => void loadLogo()}
            disabled={loading || uploading}
          >
            Refresh Saved Logo
          </button>
        </div>
      </div>

      {error && (
        <div className="bl-error" role="alert">
          {error}
        </div>
      )}

      {success && (
        <div className="bl-success" role="status">
          {success}
        </div>
      )}
    </section>
  );
}
