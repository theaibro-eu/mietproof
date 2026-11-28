"use client";

import { useEffect, useRef, useState } from "react";
import { BeforeAfterPair } from "@/components/media/BeforeAfterPair";
import { CameraCapture } from "@/components/media/CameraCapture";
import { PhotoGallery } from "@/components/media/PhotoGallery";
import { RetakeNotice } from "@/components/media/RetakeNotice";
import { VideoCapture } from "@/components/media/VideoCapture";
import { nextClassification } from "@/components/review/DiffSuggestionCard";
import { FindingSuggestionList } from "@/components/review/FindingSuggestionList";
import { FunctionalCheck } from "@/components/wizard/FunctionalCheck";
import { upsertEntry } from "@/lib/db/inspections";
import { createFinding, getFindings, updateFinding } from "@/lib/db/findings";
import { getPendingSuggestions, setPendingSuggestion, type PendingFinding, type PendingSuggestion } from "@/lib/session/pendingSuggestions";
import type { Author, ChecklistItem, Classification, DamageFinding, Entry, Phase } from "@/types/mietproof";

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
  const result = await res.json() as PendingSuggestion;
  return { ...result, findings: result.findings.map((finding) => ({
    ...finding,
    id: crypto.randomUUID(),
    aiClassification: finding.classification,
    confirmed: false,
  })) };
}

export function RoomStep({ apartmentId, phase, author, room, items, entries, moveInEntries, readOnly, isPrimary, onEntrySaved, onNext }: RoomStepProps) {
  const [entryByKey, setEntryByKey] = useState(() => new Map(entries.map((entry) => [entry.itemKey, entry])));
  const latest = useRef(entryByKey);
  const [notes, setNotes] = useState(() => Object.fromEntries(entries.map((entry) => [entry.itemKey, entry.note ?? ""])));
  const [statusByKey, setStatusByKey] = useState<Record<string, string>>({});
  const [suggestions, setSuggestions] = useState<Record<string, PendingSuggestion>>({});
  const [savedFindings, setSavedFindings] = useState<Record<string, DamageFinding[]>>({});
  const [activeFindingId, setActiveFindingId] = useState<string | null>(null);
  const [aiStatus, setAiStatus] = useState<Record<string, string>>({});
  const [retake, setRetake] = useState<Record<string, string>>({});
  const timers = useRef(new Map<string, number>());

  useEffect(() => { setSuggestions(getPendingSuggestions(apartmentId)); }, [apartmentId]);
  useEffect(() => {
    let active = true;
    void Promise.all(entries.map(async (entry) => [entry.itemKey, await getFindings(entry.id)] as const))
      .then((loaded) => { if (active) setSavedFindings(Object.fromEntries(loaded)); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [entries]);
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
    } catch (error) {
      if (phase === "move_out" && isPrimary) {
        storeSuggestion(item.key, { sameView: false, viewAdvice: "AI unavailable – please decide", findings: [], ignoredChanges: [],
          ...(process.env.NODE_ENV !== "production" ? { debugError: error instanceof Error ? error.message : String(error) } : {}) });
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

  async function acceptFinding(itemKey: string, finding: PendingFinding) {
    const entry = latest.current.get(itemKey);
    const suggestion = suggestions[suggestionKey(itemKey)];
    if (!entry || !suggestion) return;
    let savedId = finding.savedId;
    if (savedId) {
      await updateFinding(savedId, finding.classification, true);
    } else {
      const saved = await createFinding(entry.id, { category: finding.category, surface: finding.surface, box: finding.box,
        aiClassification: finding.aiClassification, classification: finding.classification, confirmed: true,
        neutralDescription: finding.neutralDescription, reasoning: finding.reasoning, confidence: finding.confidence });
      savedId = saved.id;
      setSavedFindings((all) => ({ ...all, [itemKey]: [...(all[itemKey] ?? []), saved] }));
    }
    const accepted = { ...finding, savedId, confirmed: true };
    storeSuggestion(itemKey, { ...suggestion, findings: (suggestion.findings ?? []).map((item) => item.id === finding.id ? accepted : item) });
  }

  function changeFinding(itemKey: string, finding: PendingFinding) {
    const suggestion = suggestions[suggestionKey(itemKey)];
    if (!suggestion) return;
    const classification = nextClassification(finding.classification);
    if (finding.savedId) void updateFinding(finding.savedId, classification, false).catch(() => undefined);
    storeSuggestion(itemKey, { ...suggestion, findings: (suggestion.findings ?? []).map((item) => item.id === finding.id
      ? { ...item, classification, reasoning: "Changed by you", confirmed: false } : item) });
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
        const saved = savedFindings[item.key] ?? [];
        const displayedFindings: PendingFinding[] = suggestion?.findings ?? saved.map((finding) => ({ ...finding, id: finding.id, savedId: finding.id }));
        return (
          <article className={`item-card${done ? " item-done" : ""}`} key={item.key} id={item.key}>
            <div className="item-heading">
              <span className="item-index">{String(index + 1).padStart(2, "0")}</span>
              <h2>{item.label}</h2>
              {done && <span className="saved-mark">✓ Done</span>}
            </div>
            {needsPhoto && phase === "move_out" && (
              <BeforeAfterPair label={item.label} beforeUrl={moveIn?.photoUrls[0] ?? null} afterUrl={photos.at(-1) ?? null}
                findings={displayedFindings} activeFindingId={activeFindingId} onSelectFinding={setActiveFindingId} />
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
            {phase === "move_out" && isPrimary && needsPhoto && suggestion && (
              <>
                {suggestion.sameView
                  ? suggestion.findings?.length
                    ? <FindingSuggestionList findings={displayedFindings} readOnly={readOnly} onFocus={setActiveFindingId}
                        onAccept={(finding) => void acceptFinding(item.key, finding).catch(() => undefined)} onChange={(finding) => changeFinding(item.key, finding)} />
                    : <p className="notice notice-success">No damage findings for this comparison.</p>
                  : <p className="photo-request">Match this view: {suggestion.viewAdvice || "Retake the Move-Out photo from the Move-In angle."}</p>}
                {suggestion.debugError && <p className="ai-debug-error subtle">{suggestion.debugError}</p>}
                {!!suggestion.ignoredChanges?.length && <details className="details-toggle"><summary>Ignored (moved items)</summary><ul>{suggestion.ignoredChanges.map((change, i) => <li key={`${change}-${i}`}>{change}</li>)}</ul></details>}
              </>
            )}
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
