"use client";

import { useCallback, useState } from "react";
import { GuidedCamera } from "@/components/media/GuidedCamera";
import { RetakeNotice } from "@/components/media/RetakeNotice";
import { preparePhoto } from "@/lib/media/preparePhoto";
import type { UploadedFile } from "@/lib/media/upload";
import type { Phase } from "@/types/mietproof";

interface CameraCaptureProps {
  apartmentId: string;
  phase: Phase;
  room: string;
  itemKey: string;
  readOnly: boolean;
  hasPhotos: boolean;
  matchPhotoUrl?: string | null;
  label?: string;
  onUploaded: (photo: UploadedFile) => Promise<void>;
}

export function CameraCapture({ apartmentId, phase, room, itemKey, readOnly, hasPhotos, matchPhotoUrl, label = "", onUploaded }: CameraCaptureProps) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [guided, setGuided] = useState(false);
  const closeGuided = useCallback(() => setGuided(false), []);

  async function handle(file: Blob | undefined) {
    if (!file) return;
    setBusy(true);
    setMessage("");
    try {
      await onUploaded(await preparePhoto(file, apartmentId, phase, room, itemKey));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Photo upload failed. Please try again.");
      throw error;
    } finally {
      setBusy(false);
    }
  }

  const disabled = readOnly || busy;
  const onChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    void handle(file).catch(() => undefined);
  };

  return (
    <div className="camera-control">
      {matchPhotoUrl && !readOnly && (
        <figure className="match-thumb">
          <img src={matchPhotoUrl} alt={`Move-In view of ${label}`} />
          <figcaption>Match this view</figcaption>
        </figure>
      )}
      <div className="media-buttons">
        {matchPhotoUrl && (
          <button className={`primary-button${disabled ? " is-disabled" : ""}`} type="button" disabled={disabled} onClick={() => setGuided(true)}>
            📷 Camera with Move-In guide
          </button>
        )}
        <label className={`${matchPhotoUrl ? "secondary-button" : "primary-button"}${disabled ? " is-disabled" : ""}`}>
          {busy ? "Checking and saving…" : hasPhotos ? "📷 Add another angle" : "📷 Take photo"}
          <input className="visually-hidden" type="file" accept="image/*" capture="environment" disabled={disabled} onChange={onChange} />
        </label>
        <label className={`secondary-button${disabled ? " is-disabled" : ""}`}>
          ⇪ Upload photo
          <input className="visually-hidden" type="file" accept="image/*" disabled={disabled} onChange={onChange} />
        </label>
      </div>
      {guided && matchPhotoUrl && <GuidedCamera overlayUrl={matchPhotoUrl} label={label} onCapture={handle} onClose={closeGuided} />}
      {message && <RetakeNotice message={message} />}
    </div>
  );
}
