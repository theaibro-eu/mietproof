"use client";

import { useEffect, useRef, useState } from "react";
import { BeforeAfterPair } from "@/components/media/BeforeAfterPair";
import { CameraCapture } from "@/components/media/CameraCapture";
import { RetakeNotice } from "@/components/media/RetakeNotice";
import { VideoCapture } from "@/components/media/VideoCapture";
import { DiffSuggestionCard, nextClassification } from "@/components/review/DiffSuggestionCard";
import { FunctionalCheck } from "@/components/wizard/FunctionalCheck";
import { upsertEntry } from "@/lib/db/inspections";
import { getPendingSuggestions, setPendingSuggestion, type PendingSuggestion } from "@/lib/session/pendingSuggestions";
import type { ChecklistItem, Classification, Entry, Phase } from "@/types/mietproof";

interface RoomStepProps {
  apartmentId: string;
  phase: Phase;
  room: string;
  items: ChecklistItem[];
  entries: Entry[];
  moveInEntries: Entry[];
  readOnly: boolean;
  onNext: () => void;
}

export function RoomStep({ apartmentId, phase, room, items, entries, moveInEntries, readOnly, onNext }: RoomStepProps) {
  const [suggestions, setSuggestions] = useState<Record<string, PendingSuggestion>>({});
  const [aiStatus, setAiStatus] = useState<Record<string, string>>({});
  const [retake, setRetake] = useState<Record<string, string>>({});

  useEffect(() => {
    setSuggestions(getPendingSuggestions(apartmentId));
  }, [apartmentId]);

  const suggestionKey = (itemKey: string) => `${room}/${itemKey}`;

  function storeSuggestion(itemKey: string, suggestion: PendingSuggestion | null) {
    setPendingSuggestion(apartmentId, suggestionKey(itemKey), suggestion);
    setSuggestions(getPendingSuggestions(apartmentId));
  }

  async function runAi(item: ChecklistItem, photoUrl: string) {
    const before = moveInEntries.find((entry) => entry.room === room && entry.itemKey === item.key)?.photoUrl;
    setRetake((state) => ({ ...state, [item.key]: "" }));
    setAiStatus((state) => ({ ...state, [item.key]: "Checking photo…" }));
    try {
      const check = await fetch("/api/ai/interrogate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ imageUrl: photoUrl, room, itemLabel: item.label }) });
      const checkResult = (await check.json()) as { ok?: boolean; retakeInstruction?: string };
      if (check.ok && checkResult.ok === false) {
        setRetake((state) => ({ ...state, [item.key]: checkResult.retakeInstruction || "Please retake this photo." }));
        setAiStatus((state) => ({ ...state, [item.key]: "" }));
        return;
      }
      if (!before) {
        setAiStatus((state) => ({ ...state, [item.key]: "No Move-In photo to compare. Please choose a classification." }));
        storeSuggestion(item.key, { classification: "NORMAL_WEAR", neutralDescription: notes[item.key] ?? "", reasoning: "No Move-In photo – please decide", confidence: "low" });
        return;
      }
      setAiStatus((state) => ({ ...state, [item.key]: "Comparing with Move-In…" }));
      const res = await fetch("/api/ai/diff", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ moveInUrl: before, moveOutUrl: photoUrl, itemLabel: item.label, note: notes[item.key] ?? "" }) });
      if (!res.ok) throw new Error("Comparison failed.");
      storeSuggestion(item.key, (await res.json()) as PendingSuggestion);
      setAiStatus((state) => ({ ...state, [item.key]: "" }));
    } catch {
      storeSuggestion(item.key, { classification: "NORMAL_WEAR", neutralDescription: notes[item.key] ?? "", reasoning: "AI unavailable – please decide", confidence: "low" });
      setAiStatus((state) => ({ ...state, [item.key]: "" }));
    }
  }

  async function accept(item: ChecklistItem, suggestion: PendingSuggestion) {
    const current = entryByKey.get(item.key);
    const saved = await upsertEntry({
      apartmentId, phase, room, itemKey: item.key,
      aiClassification: suggestion.classification,
      aiDescription: suggestion.neutralDescription,
      aiReasoning: suggestion.reasoning,
      classification: suggestion.classification,
      confirmed: true,
      lifespanKey: current?.lifespanKey ?? item.lifespanKey ?? null,
    });
    setEntryByKey((currentEntries) => new Map(currentEntries).set(item.key, saved));
    storeSuggestion(item.key, null);
  }

  function change(item: ChecklistItem, value: Classification, suggestion: PendingSuggestion | undefined) {
    storeSuggestion(item.key, {
      classification: nextClassification(value),
      neutralDescription: suggestion?.neutralDescription ?? entryByKey.get(item.key)?.aiDescription ?? "",
      reasoning: "Changed by you",
      confidence: suggestion?.confidence ?? "low",
    });
    if (entryByKey.get(item.key)?.confirmed) {
      setEntryByKey((currentEntries) => {
        const copy = new Map(currentEntries);
        const existing = copy.get(item.key);
        if (existing) copy.set(item.key, { ...existing, confirmed: false });
        return copy;
      });
      void upsertEntry({ apartmentId, phase, room, itemKey: item.key, confirmed: false }).catch(() => undefined);
    }
  }
  const [entryByKey, setEntryByKey] = useState(() => new Map(entries.map((entry) => [entry.itemKey, entry])));
  const [notes, setNotes] = useState(() => Object.fromEntries(entries.map((entry) => [entry.itemKey, entry.note ?? ""])));
  const [statusByKey, setStatusByKey] = useState<Record<string, string>>({});
  const timers = useRef(new Map<string, number>());

  useEffect(() => () => {
    for (const timer of timers.current.values()) window.clearTimeout(timer);
  }, []);

  async function save(itemKey: string, patch: Partial<Pick<Entry, "photoUrl" | "checkOk" | "note" | "confirmed" | "videoUrl" | "videoThumbUrl">>) {
    const current = entryByKey.get(itemKey);
    setStatusByKey((state) => ({ ...state, [itemKey]: "Saving…" }));
    try {
      const saved = await upsertEntry({
        apartmentId,
        phase,
        room,
        itemKey,
        photoUrl: current?.photoUrl ?? null,
        checkOk: current?.checkOk ?? null,
        note: current?.note ?? null,
        ...patch,
      });
      setEntryByKey((currentEntries) => new Map(currentEntries).set(itemKey, saved));
      setStatusByKey((state) => ({ ...state, [itemKey]: "Saved" }));
    } catch (error) {
      setStatusByKey((state) => ({
        ...state,
        [itemKey]: error instanceof Error ? error.message : "Could not save this item.",
      }));
      throw error;
    }
  }

  function changeNote(itemKey: string, note: string) {
    setNotes((current) => ({ ...current, [itemKey]: note }));
    setStatusByKey((state) => ({ ...state, [itemKey]: "Saving…" }));
    const previousTimer = timers.current.get(itemKey);
    if (previousTimer) window.clearTimeout(previousTimer);
    timers.current.set(itemKey, window.setTimeout(() => {
      void save(itemKey, { note }).catch(() => undefined);
      timers.current.delete(itemKey);
    }, 600));
  }

  async function savePendingNotes() {
    const pending = Array.from(timers.current.keys());
    for (const itemKey of pending) {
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
        const needsPhoto = item.kind !== "check";
        const needsCheck = item.kind !== "photo";
        return (
          <article className="item-card" key={item.key} id={item.key}>
            <div className="item-heading">
              <span className="item-index">{String(index + 1).padStart(2, "0")}</span>
              <h2>{item.label}</h2>
              {entry?.photoUrl && <span className="saved-mark">✓ Saved</span>}
            </div>
            {needsPhoto && phase === "move_out" && (
              <BeforeAfterPair
                label={item.label}
                beforeUrl={moveInEntries.find((e) => e.room === room && e.itemKey === item.key)?.photoUrl ?? null}
                afterUrl={entry?.photoUrl ?? null}
              />
            )}
            {needsPhoto && (
              <div className="photo-area">
                {phase === "move_in" && entry?.photoUrl && <img className="photo-thumb" src={entry.photoUrl} alt={`${item.label} evidence`} />}
                <CameraCapture
                  apartmentId={apartmentId}
                  phase={phase}
                  room={room}
                  itemKey={item.key}
                  readOnly={readOnly}
                  onUploaded={async (url) => {
                    await save(item.key, { photoUrl: url, ...(phase === "move_out" ? { confirmed: false } : {}) });
                    if (phase === "move_out") void runAi(item, url);
                  }}
                />
              </div>
            )}
            {retake[item.key] && <RetakeNotice message={retake[item.key]} />}
            {aiStatus[item.key] && <p className="save-status">{aiStatus[item.key]}</p>}
            {phase === "move_out" && needsPhoto && (() => {
              const suggestion = suggestions[suggestionKey(item.key)];
              if (suggestion) {
                return <DiffSuggestionCard classification={suggestion.classification} description={suggestion.neutralDescription} reasoning={suggestion.reasoning} confidence={suggestion.confidence} confirmed={false} readOnly={readOnly} onAccept={() => void accept(item, suggestion).catch(() => undefined)} onChange={() => change(item, suggestion.classification, suggestion)} />;
              }
              if (entry?.classification) {
                return <DiffSuggestionCard classification={entry.classification} description={entry.aiDescription ?? ""} reasoning="" confirmed={entry.confirmed} readOnly={readOnly} onAccept={() => undefined} onChange={() => change(item, entry.classification as Classification, undefined)} />;
              }
              return null;
            })()}
            {needsCheck && (
              <FunctionalCheck
                label={item.label}
                value={entry?.checkOk ?? null}
                readOnly={readOnly}
                onChange={(value) => void save(item.key, { checkOk: value }).catch(() => undefined)}
              />
            )}
            <VideoCapture
              apartmentId={apartmentId}
              phase={phase}
              room={room}
              itemKey={item.key}
              label={item.label}
              videoUrl={entry?.videoUrl ?? null}
              thumbUrl={entry?.videoThumbUrl ?? null}
              readOnly={readOnly}
              onSaved={(video) => save(item.key, video)}
            />
            <details className="note-disclosure">
              <summary>Add note</summary>
              <textarea
                rows={3}
                value={notes[item.key] ?? ""}
                disabled={readOnly}
                placeholder="Record a neutral observation"
                onChange={(event) => changeNote(item.key, event.target.value)}
              />
            </details>
            <p className="save-status" aria-live="polite">{statusByKey[item.key] ?? ""}</p>
          </article>
        );
      })}
      <button className="primary-button full-width" type="button" onClick={async () => {
        try {
          await savePendingNotes();
          onNext();
        } catch {
          return;
        }
      }}>
        Next room
      </button>
    </div>
  );
}