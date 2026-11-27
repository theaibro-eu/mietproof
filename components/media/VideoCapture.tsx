"use client";

import { useRef, useState } from "react";
import { RetakeNotice } from "@/components/media/RetakeNotice";
import { VideoRecorder } from "@/components/media/VideoRecorder";
import { uploadMedia } from "@/lib/media/upload";
import { checkVideoFile, createVideoThumbnail, videoExtension } from "@/lib/media/videoThumbnail";
import type { Phase } from "@/types/mietproof";

interface VideoCaptureProps {
  apartmentId: string;
  phase: Phase;
  room: string;
  itemKey: string;
  label: string;
  videoUrl: string | null;
  thumbUrl: string | null;
  readOnly: boolean;
  onSaved: (video: { videoUrl: string | null; videoThumbUrl: string | null }) => Promise<void>;
}

export function VideoCapture({ apartmentId, phase, room, itemKey, label, videoUrl, thumbUrl, readOnly, onSaved }: VideoCaptureProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");

  async function saveVideo(blob: Blob) {
    setMessage("");
    setBusy("Checking video…");
    try {
      await checkVideoFile(blob);
      setBusy("Creating preview…");
      const thumb = await createVideoThumbnail(blob);
      setBusy("Uploading video…");
      const type = blob.type || "video/mp4";
      const [vUrl, tUrl] = await Promise.all([
        uploadMedia(apartmentId, phase, room, `${itemKey}-video`, blob, videoExtension(type), type),
        uploadMedia(apartmentId, phase, room, `${itemKey}-video-thumb`, thumb),
      ]);
      await onSaved({ videoUrl: vUrl, videoThumbUrl: tUrl });
    } catch (error) {
      const text = error instanceof Error ? error.message : "Could not save the video.";
      setMessage(text);
      throw new Error(text);
    } finally {
      setBusy("");
    }
  }

  async function removeVideo() {
    setBusy("Removing…");
    try {
      await onSaved({ videoUrl: null, videoThumbUrl: null });
    } finally {
      setBusy("");
    }
  }

  const canRecord = typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";

  return (
    <div className="video-block">
      <div className="video-head">
        <span className="video-title">Video evidence <span className="subtle">(optional, max 15 s)</span></span>
      </div>
      {videoUrl ? (
        <div className="video-saved">
          <video src={videoUrl} poster={thumbUrl ?? undefined} controls playsInline preload="metadata" />
          <span className="saved-mark">✓ Video saved</span>
        </div>
      ) : null}
      {!readOnly && (
        <div className="media-buttons">
          {canRecord ? (
            <button className="secondary-button" type="button" disabled={!!busy} onClick={() => setRecording(true)}>● {videoUrl ? "Record new video" : "Record video"}</button>
          ) : (
            <label className={`secondary-button${busy ? " is-disabled" : ""}`}>
              ● Record video
              <input className="visually-hidden" type="file" accept="video/*" capture="environment" disabled={!!busy}
                onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (f) void saveVideo(f).catch(() => undefined); }} />
            </label>
          )}
          <label className={`secondary-button${busy ? " is-disabled" : ""}`}>
            ⇪ Upload video
            <input ref={fileRef} className="visually-hidden" type="file" accept="video/*" disabled={!!busy}
              onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (f) void saveVideo(f).catch(() => undefined); }} />
          </label>
          {videoUrl && <button className="text-button" type="button" disabled={!!busy} onClick={() => void removeVideo()}>Remove video</button>}
        </div>
      )}
      {busy && <p className="save-status" aria-live="polite"><span className="spinner" /> {busy}</p>}
      {message && <RetakeNotice message={message} />}
      {recording && <VideoRecorder title={label} onUse={saveVideo} onClose={() => setRecording(false)} />}
    </div>
  );
}
