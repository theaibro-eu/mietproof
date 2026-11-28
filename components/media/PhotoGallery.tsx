"use client";

import { useState } from "react";
import { preparePhoto } from "@/lib/media/preparePhoto";
import type { UploadedFile } from "@/lib/media/upload";
import type { Phase } from "@/types/mietproof";

interface PhotoGalleryProps {
  photos: string[];
  label: string;
  apartmentId: string;
  phase: Phase;
  room: string;
  itemKey: string;
  readOnly: boolean;
  stamps?: Record<string, string>;
  onChange: (photos: string[], replacedIndex?: number, uploaded?: UploadedFile) => Promise<void>;
}

export function PhotoGallery({ photos, label, apartmentId, phase, room, itemKey, readOnly, stamps = {}, onChange }: PhotoGalleryProps) {
  const [busyIndex, setBusyIndex] = useState<number | null>(null);
  const [message, setMessage] = useState("");

  if (photos.length === 0) return null;

  async function replace(index: number, file: File | undefined) {
    if (!file) return;
    setBusyIndex(index);
    setMessage("");
    try {
      const uploaded = await preparePhoto(file, apartmentId, phase, room, itemKey);
      await onChange(photos.map((p, i) => (i === index ? uploaded.url : p)), index, uploaded);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not replace the photo.");
    } finally {
      setBusyIndex(null);
    }
  }

  async function remove(index: number) {
    if (!window.confirm("Delete this photo?")) return;
    setBusyIndex(index);
    try {
      await onChange(photos.filter((_, i) => i !== index));
    } finally {
      setBusyIndex(null);
    }
  }

  return (
    <div className="gallery">
      <p className="gallery-count">{photos.length} photo{photos.length === 1 ? "" : "s"} saved ✓</p>
      <ul className="gallery-grid">
        {photos.map((url, index) => (
          <li key={`${url}-${index}`} className={busyIndex === index ? "is-busy" : ""}>
            <a href={url} target="_blank" rel="noopener noreferrer"><img src={url} alt={`${label}, photo ${index + 1}`} /></a>
            {stamps[url] && <span className="photo-stamp">{stamps[url]}</span>}
            {!readOnly && (
              <div className="gallery-actions">
                <label className="mini-button">
                  Replace
                  <input className="visually-hidden" type="file" accept="image/*" disabled={busyIndex !== null}
                    onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ""; void replace(index, f); }} />
                </label>
                <button className="mini-button danger" type="button" disabled={busyIndex !== null} onClick={() => void remove(index)}>Delete</button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {message && <p className="notice notice-warning">{message}</p>}
    </div>
  );
}
