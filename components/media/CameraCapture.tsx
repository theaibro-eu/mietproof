"use client";

import { useRef, useState } from "react";
import { checkPhotoQuality } from "@/lib/media/qualityGate";
import { resizeImage } from "@/lib/media/resize";
import { uploadMedia } from "@/lib/media/upload";
import type { Phase } from "@/types/mietproof";
import { RetakeNotice } from "@/components/media/RetakeNotice";

interface CameraCaptureProps {
  apartmentId: string;
  phase: Phase;
  room: string;
  itemKey: string;
  readOnly: boolean;
  onUploaded: (url: string) => Promise<void>;
}

export function CameraCapture({ apartmentId, phase, room, itemKey, readOnly, onUploaded }: CameraCaptureProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function handleCapture(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setMessage("");
    try {
      const resized = await resizeImage(file);
      const quality = await checkPhotoQuality(resized);
      if (!quality.ok) {
        setMessage(quality.message);
        return;
      }
      const url = await uploadMedia(apartmentId, phase, room, itemKey, resized);
      await onUploaded(url);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Photo upload failed. Please try again.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="camera-control">
      <div className="media-buttons">
        <label className={`primary-button${readOnly || busy ? " is-disabled" : ""}`}>
          {busy ? "Checking and saving…" : "📷 Take photo"}
          <input
            ref={inputRef}
            className="visually-hidden"
            type="file"
            accept="image/*"
            capture="environment"
            disabled={readOnly || busy}
            onChange={(event) => void handleCapture(event.currentTarget.files?.[0])}
          />
        </label>
        <label className={`secondary-button${readOnly || busy ? " is-disabled" : ""}`}>
          ⇪ Upload photo
          <input
            className="visually-hidden"
            type="file"
            accept="image/*"
            disabled={readOnly || busy}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              void handleCapture(file);
            }}
          />
        </label>
      </div>
      {message && <RetakeNotice message={message} />}
    </div>
  );
}