import { Capacitor } from "@capacitor/core";

export class ScannerUnavailable extends Error {}

type Detector = { detect(source: CanvasImageSource): Promise<Array<{ rawValue?: string }>> };
type DetectorConstructor = new (options: { formats: string[] }) => Detector;

/** Browser / WebView QR reading with the built-in BarcodeDetector, when the device has it. */
export function webBarcodeDetector(): Detector | null {
  const ctor = (window as unknown as { BarcodeDetector?: DetectorConstructor }).BarcodeDetector;
  if (!ctor || !navigator.mediaDevices?.getUserMedia) return null;
  try { return new ctor({ formats: ["qr_code"] }); } catch { return null; }
}

async function ensureGoogleScannerModule(scanner: typeof import("@capacitor-mlkit/barcode-scanning").BarcodeScanner) {
  const { available } = await scanner.isGoogleBarcodeScannerModuleAvailable();
  if (available) return;
  await new Promise<void>((resolve, reject) => {
    let done = false;
    const timer = window.setTimeout(() => finish(new ScannerUnavailable("The QR scanner is still downloading. Please try again in a moment.")), 45000);
    const finish = (error?: Error) => {
      if (done) return;
      done = true; window.clearTimeout(timer);
      void handle.then(h => h.remove());
      if (error) reject(error); else resolve();
    };
    const handle = scanner.addListener("googleBarcodeScannerModuleInstallProgress", event => {
      // 4 = COMPLETED, 5 = FAILED, 3 = CANCELED (GoogleBarcodeScannerModuleInstallState)
      if (event.state === 4) finish();
      else if (event.state === 5 || event.state === 3) finish(new ScannerUnavailable("The QR scanner could not be installed on this phone."));
    });
    void scanner.installGoogleBarcodeScannerModule().catch(() => finish(new ScannerUnavailable("The QR scanner could not be installed on this phone.")));
  });
}

/**
 * Android app: Google's ready-made code scanner (no camera permission needed).
 * Returns the QR text, null when the person cancelled, or throws ScannerUnavailable
 * so the caller can fall back to the in-page camera scanner.
 */
export async function scanWithNativeScanner(): Promise<string | null> {
  if (Capacitor.getPlatform() !== "android") throw new ScannerUnavailable("native scanner not available");
  let module: typeof import("@capacitor-mlkit/barcode-scanning");
  try { module = await import("@capacitor-mlkit/barcode-scanning"); }
  catch { throw new ScannerUnavailable("native scanner not available"); }
  const { BarcodeScanner, BarcodeFormat } = module;
  const { supported } = await BarcodeScanner.isSupported().catch(() => ({ supported: false }));
  if (!supported) throw new ScannerUnavailable("native scanner not available");
  await ensureGoogleScannerModule(BarcodeScanner);
  try {
    const { barcodes } = await BarcodeScanner.scan({ formats: [BarcodeFormat.QrCode] });
    return barcodes[0]?.rawValue ?? barcodes[0]?.displayValue ?? null;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/cancel/i.test(message)) return null;
    throw new ScannerUnavailable(message);
  }
}
