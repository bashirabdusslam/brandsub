import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { parseProviderInput } from "./customerStoreEntry";
import type { ProviderEntryLink } from "./customerStoreEntry";
import { ScannerUnavailable, scanWithNativeScanner, webBarcodeDetector } from "./providerQrScanner";
import brandSubLogo from "./assets/brandsub-logo-horizontal.png";
import "./JoinProviderPanel.css";

export type JoinableProvider = { business_slug: string; business_name: string; brand_name?: string | null };

type Props = {
  providers: JoinableProvider[];
  loading: boolean;
  screen: "register" | "login";
  onJoin: (provider: JoinableProvider, link: ProviderEntryLink) => void;
  onClose: () => void;
};

export default function JoinProviderPanel({ providers, loading, screen, onJoin, onClose }: Props) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [cameraOn, setCameraOn] = useState(false);
  const [joining, setJoining] = useState<JoinableProvider | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const chooseRef = useRef<(raw: string) => void>(() => {});
  useEffect(() => { chooseRef.current = choose; });

  function choose(raw: string) {
    setError(""); setStatus("");
    const text = raw.trim();
    if (!text) { setError("Paste your provider's link or type their provider code."); return; }
    const link = parseProviderInput(text);
    if (!link) {
      setError("That doesn't look like a provider link or code. Ask your provider for their BrandSub link, QR code, or provider code.");
      return;
    }
    if (loading) { setStatus("Loading providers… please try again in a moment."); return; }
    if (!providers.length) { setError("We couldn't load the list of providers. Check your internet connection and try again."); return; }
    const match = providers.find(item => item.business_slug === link.provider);
    if (!match) {
      setError(`We couldn't find an active provider with the code “${link.provider}”. Check the link or code with your provider and try again.`);
      return;
    }
    setJoining(match);
    onJoin(match, { provider: match.business_slug, screen: link.screen === "login" ? "login" : screen });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    choose(value);
  }

  async function scan() {
    setError(""); setStatus("");
    try {
      const text = await scanWithNativeScanner();
      if (text === null) return;
      setValue(text);
      choose(text);
      return;
    } catch (err) {
      if (!(err instanceof ScannerUnavailable)) { setError("The scanner could not start. Paste the link instead."); return; }
      if (err.message !== "native scanner not available") { setError(err.message); return; }
    }
    if (!webBarcodeDetector()) {
      setError("QR scanning isn't available on this device. Paste your provider's link or type their code instead.");
      return;
    }
    setStatus("Point your camera at the provider's QR code.");
    setCameraOn(true);
  }

  // In-page camera scanner (browsers, or Android phones without Google's scanner).
  useEffect(() => {
    if (!cameraOn) return;
    const detector = webBarcodeDetector();
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;
    const stop = () => {
      stopped = true; window.clearTimeout(timer);
      stream?.getTracks().forEach(track => track.stop());
    };
    const tick = async () => {
      const video = videoRef.current;
      if (stopped || !detector || !video) return;
      try {
        if (video.readyState >= 2) {
          const found = (await detector.detect(video)).find(item => item.rawValue);
          if (found?.rawValue) { stop(); setCameraOn(false); setValue(found.rawValue); chooseRef.current(found.rawValue); return; }
        }
      } catch { /* Keep looking. */ }
      timer = window.setTimeout(() => void tick(), 250);
    };
    void navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false }).then(media => {
      if (stopped) { media.getTracks().forEach(track => track.stop()); return; }
      stream = media;
      const video = videoRef.current;
      if (video) { video.srcObject = media; void video.play().catch(() => {}); }
      void tick();
    }).catch(() => {
      setCameraOn(false); setStatus("");
      setError("Camera access was not allowed. Allow camera access in settings, or paste the link instead.");
    });
    return stop;
  }, [cameraOn]);

  return (
    <div className="jp-overlay" role="dialog" aria-modal="true" aria-labelledby="jp-title">
      <div className="jp-sheet">
        <button type="button" className="jp-back" onClick={onClose}>← Back</button>
        <img className="jp-logo" src={brandSubLogo} alt="BrandSub" width="180" height="48" />
        <h1 id="jp-title">Join a provider</h1>
        <p className="jp-lead">Your data and airtime come from your provider. Scan their QR code, paste the link they sent you, or type their provider code.</p>

        <button type="button" className="jp-scan" onClick={() => void scan()} disabled={Boolean(joining)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 12h10"/></svg>
          Scan QR code
        </button>

        {cameraOn && (
          <div className="jp-camera">
            <video ref={videoRef} playsInline muted />
            <span className="jp-camera-frame" aria-hidden="true" />
            <button type="button" className="jp-camera-cancel" onClick={() => { setCameraOn(false); setStatus(""); }}>Cancel</button>
          </div>
        )}

        <div className="jp-or" aria-hidden="true"><span>or</span></div>

        <form className="jp-form" onSubmit={submit} noValidate>
          <label htmlFor="jp-input">Provider link or code</label>
          <input
            id="jp-input"
            value={value}
            onChange={event => { setValue(event.target.value); setError(""); }}
            placeholder="e.g. kano-data-hub or https://brandsub.vercel.app/customer?provider=…"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            inputMode="url"
            enterKeyHint="go"
          />
          {error && <p className="jp-error" role="alert">{error}</p>}
          {!error && status && <p className="jp-status" role="status">{status}</p>}
          {joining && <p className="jp-status" role="status">Opening {joining.brand_name || joining.business_name}…</p>}
          <button type="submit" className="jp-submit" disabled={Boolean(joining)}>Continue</button>
        </form>

        <p className="jp-hint">Your provider is remembered on this phone, so the app opens straight to them next time.</p>
      </div>
    </div>
  );
}
