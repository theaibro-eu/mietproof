"use client";

import { useEffect, useRef, useState } from "react";

function cameraError(e: unknown): string {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") return "Camera permission was denied. Allow camera access in your browser settings, or upload a photo instead.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No camera was found on this device. Upload a photo instead.";
  if (name === "NotReadableError") return "The camera is being used by another app. Close it and try again, or upload a photo instead.";
  return "The camera is not available here. Upload a photo instead.";
}

/** In-app camera: live preview, shutter, retake and confirm. An optional Move-In photo overlay helps match the angle. */
export function CameraModal({ overlayUrl = null, label, onCapture, onClose }: {
  overlayUrl?: string | null;
  label: string;
  onCapture: (blob: Blob) => Promise<void>;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [opacity, setOpacity] = useState(0.35);
  const [showOverlay, setShowOverlay] = useState(Boolean(overlayUrl));
  const [error, setError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [ready, setReady] = useState(false);
  const [shot, setShot] = useState<{ blob: Blob; url: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!navigator.mediaDevices?.getUserMedia) {
      queueMicrotask(() => setError("The camera is not available here (it needs a secure https connection). Upload a photo instead."));
    } else {
      navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false })
        .then((media) => {
          if (cancelled) { media.getTracks().forEach((t) => t.stop()); return; }
          stream.current = media;
          if (video.current) { video.current.srcObject = media; void video.current.play().then(() => setReady(true)).catch(() => setReady(true)); }
        })
        .catch((e: unknown) => { if (!cancelled) setError(cameraError(e)); });
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelled = true;
      window.removeEventListener("keydown", onKey);
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = null;
    };
  }, [onClose]);

  useEffect(() => () => { if (shot) URL.revokeObjectURL(shot.url); }, [shot]);

  async function takeShot() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext("2d")?.drawImage(v, 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
    if (!blob) { setSaveError("Could not capture the photo. Try again."); return; }
    setSaveError("");
    setShot({ blob, url: URL.createObjectURL(blob) });
  }

  async function save(blob: Blob) {
    setBusy(true);
    setSaveError("");
    try {
      await onCapture(blob);
      onClose();
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : "Could not save the photo.");
      setShot(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="guided-camera" role="dialog" aria-modal="true" aria-label={label ? `Take photo: ${label}` : "Take photo"}>
      {!error || shot ? (
        <div className="guided-stage">
          <video ref={video} playsInline muted hidden={Boolean(shot)} />
          {shot && <img className="camera-preview" src={shot.url} alt="Captured photo preview" />}
          {!shot && overlayUrl && showOverlay && <img src={overlayUrl} alt="" aria-hidden="true" style={{ opacity }} crossOrigin="anonymous" />}
          {!shot && overlayUrl && showOverlay && <span className="guided-hint">Line up with the Move-In photo</span>}
          {!shot && !ready && <span className="guided-hint">Starting camera…</span>}
        </div>
      ) : null}
      {error && <p className="notice notice-warning" role="alert">{error}</p>}
      {saveError && <p className="notice notice-warning" role="alert">{saveError}</p>}
      {!shot && overlayUrl && !error && (
        <div className="guided-opacity">
          <label><input type="checkbox" checked={showOverlay} onChange={(e) => setShowOverlay(e.target.checked)} /> Show Move-In overlay</label>
          {showOverlay && <label>Overlay {Math.round(opacity * 100)}%<input type="range" min="0" max="0.8" step="0.05" value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} /></label>}
        </div>
      )}
      <div className="dialog-actions">
        <button className="secondary-button" type="button" disabled={busy} onClick={onClose}>Cancel</button>
        {error && !shot && (
          <label className="primary-button">
            ⇪ Upload Photo instead
            <input className="visually-hidden" type="file" accept="image/*" onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (f) void save(f); }} />
          </label>
        )}
        {!error && !shot && <button className="primary-button" type="button" disabled={!ready} onClick={() => void takeShot()}>📷 Take photo</button>}
        {shot && <button className="secondary-button" type="button" disabled={busy} onClick={() => setShot(null)}>↺ Retake</button>}
        {shot && <button className="primary-button" type="button" disabled={busy} onClick={() => void save(shot.blob)}>{busy ? "Saving…" : "✓ Use photo"}</button>}
      </div>
    </div>
  );
}
