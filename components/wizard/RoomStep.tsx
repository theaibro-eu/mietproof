"use client";

import { useEffect, useRef, useState } from "react";
import { BeforeAfterPair } from "@/components/media/BeforeAfterPair";
import { CameraCapture } from "@/components/media/CameraCapture";
import { PhotoGallery } from "@/components/media/PhotoGallery";
import { RetakeNotice } from "@/components/media/RetakeNotice";
import { VideoCapture } from "@/components/media/VideoCapture";
import { DiffSuggestionCard, nextClassification } from "@/components/review/DiffSuggestionCard";
import { FunctionalCheck } from "@/components/wizard/FunctionalCheck";
import { upsertEntry } from "@/lib/db/inspections";
import { getPendingSuggestions, setPendingSuggestion, type PendingSuggestion } from "@/lib/session/pendingSuggestions";
import type { Author, ChecklistItem, Classification, Entry, Phase } from "@/types/mietproof";

type SavePatch = Partial<Pick<Entry, "photoUrls" | "checkOk" | "note" | "confirmed" | "videoUrl" | "videoThumbUrl">>;

interface RoomStepProps {
  apartmentId: string;
  phase: Phase;
  author: Author;
  room: string;
  items: ChecklistItem[];
  entries: Entry[];
  moveInEntries: Entry[];
  readOnly: boolean;
  isPrimary: boolean;
  onEntrySaved: (entry: Entry) => void;
  onNext: () => void;
}

export async function requestDiff(apartmentId: string, room: string, itemKey: string, note: string): Promise<PendingSuggestion> {
  const res = await fetch("/api/ai/diff", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ apartmentId, room, itemKey, note }) });
  if (!res.ok) throw new Error("Comparison failed.");
  return (await res.json()) as PendingSuggestion;
}

export function RoomStep({ apartmentId, phase, author, room, items, entries, moveInEntries, readOnly, isPrimary, onEntrySaved, onNext }: RoomStepProps) {
  const [entryByKey, setEntryByKey] = useState(() => new Map(entries.map((entry) => [entry.itemKey, entry])));
  const latest = useRef(entryByKey);
  const [notes, setNotes] = useState(() => Object.fromEntries(entries.map((entry) => [entry.itemKey, entry.note ?? ""])));
  const [statusByKey, setStatusByKey] = useState<Record<string, string>>({});
  const [suggestions, setSuggestions] = useState<Record<string, PendingSuggestion>>({});
  const [aiStatus, setAiStatus] = useState<Record<string, string>>({});
  const [retake, setRetake] = useState<Record<string, string>>({});
  const timers = useRef(new Map<string, number>());

  useEffect(() => { setSuggestions(getPendingSuggestions(apartmentId)); }, [apartmentId]);
  useEffect(() => () => { for (const timer of timers.current.values()) window.clearTimeout(timer); }, []);

  const suggestionKey = (itemKey: string) => `${room}/${itemKey}`;

  function storeEntry(saved: Entry) {
    const next = new Map(latest.current).set(saved.itemKey, saved);
    latest.current = next;
    setEntryByKey(next);
    onEntrySaved(saved);
  }

  function storeSuggestion(itemKey: string, suggestion: PendingSuggestion | null) {
    setPendingSuggestion(apartmentId, suggestionKey(itemKey), suggestion);
    setSuggestions(getPendingSuggestions(apartmentId));
  }

  async function save(itemKey: string, patch: SavePatch) {
    const current = latest.current.get(itemKey);
    setStatusByKey((s) => ({ ...s, [itemKey]: "Saving…" }));
    try {
      const saved = await upsertEntry({
        apartmentId, phase, room, itemKey, submittedBy: author,
        photoUrls: current?.photoUrls ?? [],
        checkOk: current?.checkOk ?? null,
        note: current?.note ?? null,
        ...patch,
      });
      storeEntry(saved);
      setStatusByKey((s) => ({ ...s, [itemKey]: "Saved ✓" }));
    } catch (error) {
      setStatusByKey((s) => ({ ...s, [itemKey]: error instanceof Error ? error.message : "Could not save this item." }));
      throw error;
    }
  }

  async function runAi(item: ChecklistItem, photoUrl: string) {
    setRetake((s) => ({ ...s, [item.key]: "" }));
    setAiStatus((s) => ({ ...s, [item.key]: "AI is checking the photo…" }));
    try {
      const check = await fetch("/api/ai/interrogate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ apartmentId, room, itemKey: item.key, imageUrl: photoUrl }) });
      const result = (await check.json()) as { ok?: boolean; retakeInstruction?: string };
      if (check.ok && result.ok === false) {
        setRetake((s) => ({ ...s, [item.key]: `AI asks for another photo: ${result.retakeInstruction || "please retake this photo."}` }));
      }
      if (phase === "move_out" && isPrimary) {
        setAiStatus((s) => ({ ...s, [item.key]: "Comparing with Move-In…" }));
        storeSuggestion(item.key, await requestDiff(apartmentId, room, item.key, notes[item.key] ?? ""));
      }
    } catch {
      if (phase === "move_out" && isPrimary) {
        storeSuggestion(item.key, { classification: "NORMAL_WEAR", neutralDescription: notes[item.key] ?? "", reasoning: "AI unavailable – please decide", confidence: "low", additionalPhotoRequest: null });
      }
    } finally {
      setAiStatus((s) => ({ ...s, [item.key]: "" }));
    }
  }

  async function updatePhotos(item: ChecklistItem, photos: string[], newUrl?: string) {
    await save(item.key, { photoUrls: photos, ...(phase === "move_out" ? { confirmed: false } : {}) });
    if (newUrl) void runAi(item, newUrl);
    else if (photos.length === 0) storeSuggestion(item.key, null);
  }

  async function accept(item: ChecklistItem, suggestion: PendingSuggestion) {
    const current = latest.current.get(item.key);
    const saved = await upsertEntry({
      apartmentId, phase, room, itemKey: item.key, submittedBy: author,
      aiClassification: suggestion.classification,
      aiDescription: suggestion.neutralDescription,
      aiReasoning: suggestion.reasoning,
      classification: suggestion.classification,
      confirmed: true,
      aiCostMin: suggestion.costMinEur ?? null,
      aiCostMax: suggestion.costMaxEur ?? null,
      lifespanKey: current?.lifespanKey ?? item.lifespanKey ?? suggestion.itemCategory ?? null,
    });
    storeEntry(saved);
    storeSuggestion(item.key, null);
  }

  function change(item: ChecklistItem, value: Classification, suggestion: PendingSuggestion | undefined) {
    const current = latest.current.get(item.key);
    storeSuggestion(item.key, {
      classification: nextClassification(value),
      neutralDescription: suggestion?.neutralDescription ?? current?.aiDescription ?? "",
      reasoning: "Changed by you",
      confidence: suggestion?.confidence ?? "low",
      additionalPhotoRequest: null,
    });
    if (current?.confirmed) {
      storeEntry({ ...current, confirmed: false });
      void upsertEntry({ apartmentId, phase, room, itemKey: item.key, submittedBy: author, confirmed: false }).catch(() => undefined);
    }
  }

  function changeNote(itemKey: string, note: string) {
    setNotes((n) => ({ ...n, [itemKey]: note }));
    setStatusByKey((s) => ({ ...s, [itemKey]: "Saving…" }));
    const previous = timers.current.get(itemKey);
    if (previous) window.clearTimeout(previous);
    timers.current.set(itemKey, window.setTimeout(() => {
      void save(itemKey, { note }).catch(() => undefined);
      timers.current.delete(itemKey);
    }, 600));
  }

  async function savePendingNotes() {
    for (const itemKey of Array.from(timers.current.keys())) {
      const timer = timers.current.get(itemKey);
      if (timer) window.clearTimeout(timer);
      timers.current.delete(itemKey);
      await save(itemKey, { note: notes[itemKey] ?? "" });
    }
  }

  return (
    <div className="item-list">
      {items.map((item, index) => {
        const entry = entryByKey.get(item.key);
        const photos = entry?.photoUrls ?? [];
        const needsPhoto = item.kind !== "check";
        const needsCheck = item.kind !== "photo";
        const done = (!needsPhoto || photos.length > 0) && (!needsCheck || entry?.checkOk != null);
        const moveIn = moveInEntries.find((e) => e.room === room && e.itemKey === item.key);
        const suggestion = suggestions[suggestionKey(item.key)];
        return (
          <article className={`item-card${done ? " item-done" : ""}`} key={item.key} id={item.key}>
            <div className="item-heading">
              <span className="item-index">{String(index + 1).padStart(2, "0")}</span>
              <h2>{item.label}</h2>
              {done && <span className="saved-mark">✓ Done</span>}
            </div>
            {needsPhoto && phase === "move_out" && (
              <BeforeAfterPair label={item.label} beforeUrl={moveIn?.photoUrls[0] ?? null} afterUrl={photos.at(-1) ?? null} />
            )}
            {needsPhoto && (
              <>
                <PhotoGallery photos={photos} label={item.label} apartmentId={apartmentId} phase={phase} room={room} itemKey={item.key} readOnly={readOnly}
                  onChange={(next, replaced) => updatePhotos(item, next, replaced !== undefined ? next[replaced] : undefined)} />
                <CameraCapture apartmentId={apartmentId} phase={phase} room={room} itemKey={item.key} readOnly={readOnly} hasPhotos={photos.length > 0}
                  onUploaded={(url) => updatePhotos(item, [...(latest.current.get(item.key)?.photoUrls ?? []), url], url)} />
              </>
            )}
            {retake[item.key] && <RetakeNotice message={retake[item.key]} />}
            {aiStatus[item.key] && <p className="save-status"><span className="spinner" /> {aiStatus[item.key]}</p>}
            {phase === "move_out" && isPrimary && needsPhoto && (suggestion ? (
              <DiffSuggestionCard classification={suggestion.classification} description={suggestion.neutralDescription} reasoning={suggestion.reasoning} confidence={suggestion.confidence}
                additionalPhotoRequest={suggestion.additionalPhotoRequest ?? null} confirmed={false} readOnly={readOnly}
                onAccept={() => void accept(item, suggestion).catch(() => undefined)} onChange={() => change(item, suggestion.classification, suggestion)} />
            ) : entry?.classification ? (
              <DiffSuggestionCard classification={entry.classification} description={entry.aiDescription ?? ""} reasoning="" confirmed={entry.confirmed} readOnly={readOnly}
                onAccept={() => undefined} onChange={() => change(item, entry.classification as Classification, undefined)} />
            ) : null)}
            {needsCheck && (
              <FunctionalCheck label={item.label} value={entry?.checkOk ?? null} readOnly={readOnly}
                onChange={(value) => void save(item.key, { checkOk: value }).catch(() => undefined)} />
            )}
            <VideoCapture apartmentId={apartmentId} phase={phase} room={room} itemKey={item.key} label={item.label}
              videoUrl={entry?.videoUrl ?? null} thumbUrl={entry?.videoThumbUrl ?? null} readOnly={readOnly}
              onSaved={(video) => save(item.key, video)} />
            <details className="note-disclosure">
              <summary>Add note</summary>
              <textarea rows={3} value={notes[item.key] ?? ""} disabled={readOnly} placeholder="Record a neutral observation" onChange={(e) => changeNote(item.key, e.target.value)} />
            </details>
            <p className="save-status" aria-live="polite">{statusByKey[item.key] ?? ""}</p>
          </article>
        );
      })}
      <button className="primary-button full-width" type="button" onClick={async () => {
        try { await savePendingNotes(); onNext(); } catch { return; }
      }}>
        Next room →
      </button>
    </div>
  );
}
