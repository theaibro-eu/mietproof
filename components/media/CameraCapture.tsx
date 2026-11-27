"use client";

import { useState } from "react";
import { RetakeNotice } from "@/components/media/RetakeNotice";
import { preparePhoto } from "@/lib/media/preparePhoto";
import type { Phase } from "@/types/mietproof";

interface CameraCaptureProps {
  apartmentId: string;
  phase: Phase;
  room: string;
  itemKey: string;
  readOnly: boolean;
  hasPhotos: boolean;
  onUploaded: (url: string) => Promise<void>;
}

export function CameraCapture({ apartmentId, phase, room, itemKey, readOnly, hasPhotos, onUploaded }: CameraCaptureProps) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function handle(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setMessage("");
    try {
      await onUploaded(await preparePhoto(file, apartmentId, phase, room, itemKey));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Photo upload failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const disabled = readOnly || busy;
  const onChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    void handle(file);
  };

  return (
    <div className="camera-control">
      <div className="media-buttons">
        <label className={`primary-button${disabled ? " is-disabled" : ""}`}>
          {busy ? "Checking and saving…" : hasPhotos ? "📷 Add another angle" : "📷 Take photo"}
          <input className="visually-hidden" type="file" accept="image/*" capture="environment" disabled={disabled} onChange={onChange} />
        </label>
        <label className={`secondary-button${disabled ? " is-disabled" : ""}`}>
          ⇪ Upload photo
          <input className="visually-hidden" type="file" accept="image/*" disabled={disabled} onChange={onChange} />
        </label>
      </div>
      {message && <RetakeNotice message={message} />}
    </div>
  );
}
