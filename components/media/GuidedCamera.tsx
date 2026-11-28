"use client";

import { useEffect, useRef, useState } from "react";

/** Live camera with the Move-In photo as a 35% overlay so the user can reproduce the angle. */
export function GuidedCamera({ overlayUrl, label, onCapture, onClose }: {
  overlayUrl: string;
  label: string;
  onCapture: (blob: Blob) => Promise<void>;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [opacity, setOpacity] = useState(0.35);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void navigator.mediaDevices?.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false })
      .then((media) => {
        if (cancelled) { media.getTracks().forEach((t) => t.stop()); return; }
        stream.current = media;
        if (video.current) { video.current.srcObject = media; void video.current.play(); }
      })
      .catch(() => setError("Camera not available. Use “Take photo” and match the Move-In view shown below."));
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelled = true;
      window.removeEventListener("keydown", onKey);
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, [onClose]);

  async function capture() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    setBusy(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = v.videoWidth;
      canvas.height = v.videoHeight;
      canvas.getContext("2d")?.drawImage(v, 0, 0);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
      if (!blob) throw new Error("Could not capture the photo.");
      await onCapture(blob);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not capture the photo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="guided-camera" role="dialog" aria-modal="true" aria-label={`Match the Move-In view: ${label}`}>
      <div className="guided-stage">
        <video ref={video} playsInline muted />
        <img src={overlayUrl} alt="" aria-hidden="true" style={{ opacity }} crossOrigin="anonymous" />
        <span className="guided-hint">Line up with the Move-In photo</span>
      </div>
      {error && <p className="notice notice-warning" role="alert">{error}</p>}
      <label className="guided-opacity">Overlay {Math.round(opacity * 100)}%
        <input type="range" min="0" max="0.8" step="0.05" value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} />
      </label>
      <div className="dialog-actions">
        <button className="secondary-button" type="button" onClick={onClose}>Cancel</button>
        <button className="primary-button" type="button" disabled={busy || Boolean(error)} onClick={() => void capture()}>{busy ? "Saving…" : "📷 Capture"}</button>
      </div>
    </div>
  );
}
