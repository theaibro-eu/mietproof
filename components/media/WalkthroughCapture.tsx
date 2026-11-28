"use client";

import { useCallback, useEffect, useState } from "react";
import { CameraModal } from "@/components/media/CameraModal";
import { getEntries, upsertEntry } from "@/lib/db/inspections";
import { uploadMedia } from "@/lib/media/upload";
import { blobToBase64, extractVideoFrames, imageToFrame, MAX_FRAMES, type Frame } from "@/lib/videoFrames";
import type { Author, Phase, PropertyRoom } from "@/types/mietproof";

type Quality = "ok" | "blurry" | "dark" | "obstructed";
interface RoomPick { room: string; frame: number; quality: Quality; description: string; retake: string | null; save: boolean }

interface Props {
  apartmentId: string;
  phase: Phase;
  author: Author;
  rooms: PropertyRoom[];
  roomHint?: string | null;
  title?: string;
  onSaved?: () => void;
}

const QUALITY_TEXT: Record<Quality, string> = { ok: "Clear", blurry: "Blurry", dark: "Too dark", obstructed: "View blocked" };

export function WalkthroughCapture({ apartmentId, phase, author, rooms, roomHint = null, title, onSaved }: Props) {
  const [stage, setStage] = useState<"idle" | "working" | "review" | "done">("idle");
  const [progress, setProgress] = useState("");
  const [frames, setFrames] = useState<Frame[]>([]);
  const [picks, setPicks] = useState<RoomPick[]>([]);
  const [manual, setManual] = useState<Record<number, string>>({});
  const [aiUsed, setAiUsed] = useState(true);
  const [message, setMessage] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const closeCamera = useCallback(() => setCameraOpen(false), []);

  useEffect(() => () => { frames.forEach((f) => URL.revokeObjectURL(f.url)); }, [frames]);

  const roomName = (slug: string) => rooms.find((r) => r.slug === slug)?.name ?? slug;

  async function handle(kind: "video" | "photo", list: FileList | Blob[] | null) {
    const files = Array.from(list ?? []);
    if (files.length === 0) return;
    setMessage("");
    setStage("working");
    try {
      let extracted: Frame[] = [];
      if (kind === "video") {
        setProgress("Reading the video…");
        extracted = await extractVideoFrames(files[0], (d, t) => setProgress(`Extracting frames ${d} of ${t}…`));
      } else {
        for (const [i, file] of files.slice(0, MAX_FRAMES).entries()) {
          setProgress(`Preparing photo ${i + 1} of ${Math.min(files.length, MAX_FRAMES)}…`);
          extracted.push(await imageToFrame(file, i));
        }
      }
      setFrames(extracted);
      setProgress(`AI is checking ${extracted.length} image${extracted.length === 1 ? "" : "s"} and matching rooms…`);
      const payload = { apartmentId, roomHint, frames: await Promise.all(extracted.map(async (f) => ({ index: f.index, time: f.time, data: await blobToBase64(f.blob) }))) };
      const res = await fetch("/api/analyze-walkthrough", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = (await res.json()) as { aiUsed?: boolean; rooms?: { room: string; bestFrame: number; quality: Quality; description: string; retakeInstruction: string | null }[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Analysis failed.");
      const found = data.rooms ?? [];
      if (data.aiUsed && found.length > 0) {
        setAiUsed(true);
        setPicks(found.map((r) => ({ room: r.room, frame: r.bestFrame, quality: r.quality, description: r.description, retake: r.retakeInstruction, save: r.quality === "ok" })));
      } else {
        setAiUsed(false);
        setPicks([]);
        setManual(Object.fromEntries(extracted.map((f, i) => [f.index, roomHint && (i === Math.floor(extracted.length / 2) || extracted.length === 1) ? roomHint : ""])));
      }
      setStage("review");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Something went wrong. Please try again.");
      setStage("idle");
    }
  }

  async function save() {
    const chosen: { room: string; frame: Frame; description: string }[] = aiUsed
      ? picks.filter((p) => p.save).flatMap((p) => { const f = frames.find((x) => x.index === p.frame); return f ? [{ room: p.room, frame: f, description: p.description }] : []; })
      : Object.entries(manual).filter(([, room]) => room).flatMap(([i, room]) => { const f = frames.find((x) => x.index === Number(i)); return f ? [{ room, frame: f, description: "" }] : []; });
    if (chosen.length === 0) { setMessage("Choose at least one photo to save."); return; }
    setStage("working");
    try {
      const existing = await getEntries(apartmentId, phase, author);
      const byRoom = new Map<string, { urls: string[]; description: string }>();
      for (const [i, c] of chosen.entries()) {
        setProgress(`Saving photo ${i + 1} of ${chosen.length}…`);
        const url = await uploadMedia(apartmentId, phase, c.room, "overview", c.frame.blob);
        const current = byRoom.get(c.room) ?? { urls: existing.find((e) => e.room === c.room && e.itemKey === "overview")?.photoUrls ?? [], description: "" };
        byRoom.set(c.room, { urls: [...current.urls, url], description: c.description || current.description });
      }
      for (const [room, value] of byRoom) {
        await upsertEntry({ apartmentId, phase, submittedBy: author, room, itemKey: "overview", photoUrls: value.urls, ...(value.description ? { aiDescription: value.description } : {}) });
      }
      setMessage(`Saved ${chosen.length} photo${chosen.length === 1 ? "" : "s"} to ${byRoom.size} room${byRoom.size === 1 ? "" : "s"} ✓`);
      setStage("done");
      onSaved?.();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save.");
      setStage("review");
    }
  }

  function reset() {
    setFrames([]);
    setPicks([]);
    setManual({});
    setStage("idle");
  }

  const busy = stage === "working";
  const input = (kind: "video" | "photo", capture: boolean, multiple = false) => (
    <input className="visually-hidden" type="file" accept={kind === "video" ? "video/*" : "image/*"} {...(capture ? { capture: "environment" as const } : {})} multiple={multiple} disabled={busy}
      onChange={(e) => { const files = e.currentTarget.files; void handle(kind, files).finally(() => { e.target.value = ""; }); }} />
  );

  return (
    <section className="ai-panel walkthrough">
      <h2>{title ?? (roomHint ? `Capture ${roomName(roomHint)}` : "Capture the whole walkthrough")}</h2>
      <p className="subtle">{roomHint ? "Pick one way. The AI checks the quality and saves the clearest shot." : "Walk through slowly. The AI matches each part of the video to the right room and keeps the clearest shot."}</p>

      {(stage === "idle" || stage === "done") && (
        <div className="capture-bar">
          <label className={`capture-option${busy ? " is-disabled" : ""}`}><span className="cap-icon" aria-hidden="true">🎥</span>Record Video{input("video", true)}</label>
          <label className={`capture-option${busy ? " is-disabled" : ""}`}><span className="cap-icon" aria-hidden="true">⬆️</span>Upload Video{input("video", false)}</label>
          <button type="button" className={`capture-option${busy ? " is-disabled" : ""}`} disabled={busy} onClick={() => setCameraOpen(true)}><span className="cap-icon" aria-hidden="true">📷</span>Take Photo</button>
          <label className={`capture-option${busy ? " is-disabled" : ""}`}><span className="cap-icon" aria-hidden="true">🖼️</span>Upload Photo{input("photo", false, true)}</label>
        </div>
      )}

      {busy && <p className="save-status" aria-live="polite"><span className="spinner" /> {progress}</p>}
      {cameraOpen && <CameraModal label={roomHint ? roomName(roomHint) : ""} onCapture={async (blob) => { closeCamera(); void handle("photo", [blob]); }} onClose={closeCamera} />}
      {frames.length > 0 && stage !== "done" && (
        <div className="frame-strip" aria-label="Extracted frames">
          {frames.map((f) => <img key={f.index} src={f.url} alt={`Frame ${f.index + 1}`} />)}
        </div>
      )}

      {stage === "review" && aiUsed && (
        <>
          <div className="mapped-rooms">
            {picks.map((p, i) => {
              const f = frames.find((x) => x.index === p.frame);
              return (
                <label key={`${p.room}-${p.frame}`} className="mapped-room">
                  {f && <img src={f.url} alt={`Best frame for ${roomName(p.room)}`} />}
                  <div>
                    <strong><input type="checkbox" checked={p.save} onChange={(e) => setPicks((all) => all.map((x, j) => (j === i ? { ...x, save: e.target.checked } : x)))} /> {roomName(p.room)}</strong>
                    <p><span className={`dot ${p.quality === "ok" ? "ok" : "warn"}`} />{QUALITY_TEXT[p.quality]}{p.description ? ` · ${p.description}` : ""}</p>
                    {p.retake && <p className="photo-request">📷 {p.retake}</p>}
                  </div>
                </label>
              );
            })}
          </div>
          <div className="nav-row">
            <button className="secondary-button" type="button" onClick={reset}>Start again</button>
            <button className="primary-button" type="button" onClick={() => void save()}>Save {picks.filter((p) => p.save).length} photo{picks.filter((p) => p.save).length === 1 ? "" : "s"}</button>
          </div>
        </>
      )}

      {stage === "review" && !aiUsed && (
        <>
          <p className="notice notice-warning">The AI is not available right now. Choose a room for the photos you want to keep.</p>
          <div className="mapped-rooms">
            {frames.map((f) => (
              <div key={f.index} className="mapped-room">
                <img src={f.url} alt={`Frame ${f.index + 1}`} />
                <label className="form-stack">Room
                  <select className="select" value={manual[f.index] ?? ""} onChange={(e) => setManual((m) => ({ ...m, [f.index]: e.target.value }))}>
                    <option value="">Don’t save</option>
                    {rooms.map((r) => <option key={r.slug} value={r.slug}>{r.name}</option>)}
                  </select>
                </label>
              </div>
            ))}
          </div>
          <div className="nav-row">
            <button className="secondary-button" type="button" onClick={reset}>Start again</button>
            <button className="primary-button" type="button" onClick={() => void save()}>Save selected</button>
          </div>
        </>
      )}

      {message && <p className={`notice${stage === "done" ? "" : " notice-warning"}`} role="status">{message}</p>}
    </section>
  );
}
