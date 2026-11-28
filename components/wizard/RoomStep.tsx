"use client";

import { useEffect, useRef, useState } from "react";
import { BeforeAfterPair } from "@/components/media/BeforeAfterPair";
import { CameraCapture } from "@/components/media/CameraCapture";
import { PhotoGallery } from "@/components/media/PhotoGallery";
import { RetakeNotice } from "@/components/media/RetakeNotice";
import { VideoCapture } from "@/components/media/VideoCapture";
import { FindingSuggestionList, ManualDamageForm } from "@/components/review/FindingSuggestionList";
import { FunctionalCheck } from "@/components/wizard/FunctionalCheck";
import { upsertEntry } from "@/lib/db/inspections";
import { getFindingsForEntries, updateFinding } from "@/lib/db/findings";
import { confidenceBucket } from "@/lib/engine/damage";
import { stampsForPhotos } from "@/lib/engine/evidence";
import { persistConfirmedFinding, toFindingPatch, type SettlementPatch } from "@/lib/media/persistFinding";
import type { UploadedFile } from "@/lib/media/upload";
import { getPendingSuggestions, setPendingSuggestion, type PendingFinding, type PendingSuggestion } from "@/lib/session/pendingSuggestions";
import { markHandoverChanged } from "@/lib/session/handoverEvents";
import type { SuggestedDamage } from "@/lib/ai/diff";
import type { Author, ChecklistItem, Classification, DamageFinding, Entry, Phase, PhotoMeta, Severity } from "@/types/mietproof";

type SavePatch = Partial<Pick<Entry, "photoUrls" | "checkOk" | "note" | "confirmed" | "videoUrl" | "videoThumbUrl" | "photoMeta">>;

interface RoomStepProps {
  apartmentId: string;
  phase: Phase;
  author: Author;
  room: string;
  items: ChecklistItem[];
  entries: Entry[];
  moveInEntries: Entry[];
  moveInLockedAt?: string | null;
  tenantSubmittedAt?: string | null;
  itemYears?: Record<string, number>;
  readOnly: boolean;
  isPrimary: boolean;
  onEntrySaved: (entry: Entry) => void;
  onNext: () => void;
}

interface DiffResponse { sameView: boolean; viewAdvice: string; damages: SuggestedDamage[]; ignoredChanges: string[]; aiOffline?: boolean; debugError?: string }

export async function requestDiff(apartmentId: string, room: string, itemKey: string, note: string, author: Author): Promise<PendingSuggestion> {
  const res = await fetch("/api/ai/diff", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ apartmentId, room, itemKey, note, author }) });
  if (!res.ok) throw new Error("Comparison failed.");
  const result = await res.json() as DiffResponse;
  return {
    sameView: result.sameView,
    viewAdvice: result.viewAdvice,
    ignoredChanges: result.ignoredChanges,
    ...(result.aiOffline ? { aiOffline: true } : {}),
    ...(result.debugError ? { debugError: result.debugError } : {}),
    findings: result.damages.map((d) => ({
      id: crypto.randomUUID(),
      category: d.category,
      surface: d.surface,
      box: d.box2d,
      aiClassification: d.classification,
      classification: d.classification,
      confirmed: false,
      neutralDescription: d.locationDescription ? `${d.damageLabel}, ${d.locationDescription}` : d.damageLabel,
      reasoning: d.reasoning,
      confidence: confidenceBucket(d.confidence),
      confidenceScore: d.confidence,
      damageLabel: d.damageLabel,
      locationDescription: d.locationDescription,
      severity: d.severity,
      expertSuggestion: d.expertSuggestion,
      itemCategory: d.itemCategory,
      sourcePhotoUrl: d.sourcePhotoUrl,
      videoTimestamp: d.videoTimestamp,
      estimatedSize: d.estimatedSize,
      repairPlan: d.repairPlan,
    })),
  };
}

const toPending = (f: DamageFinding): PendingFinding => ({ ...f, id: f.id, savedId: f.id });

export function RoomStep({ apartmentId, phase, author, room, items, entries, moveInEntries, moveInLockedAt, tenantSubmittedAt, itemYears, readOnly, isPrimary, onEntrySaved, onNext }: RoomStepProps) {
  const [entryByKey, setEntryByKey] = useState(() => new Map(entries.map((entry) => [entry.itemKey, entry])));
  const latest = useRef(entryByKey);
  const [notes, setNotes] = useState(() => Object.fromEntries(entries.map((entry) => [entry.itemKey, entry.note ?? ""])));
  const [statusByKey, setStatusByKey] = useState<Record<string, string>>({});
  const [suggestions, setSuggestions] = useState<Record<string, PendingSuggestion>>({});
  const [savedFindings, setSavedFindings] = useState<Record<string, DamageFinding[]>>({});
  const [activeFindingId, setActiveFindingId] = useState<string | null>(null);
  const [aiStatus, setAiStatus] = useState<Record<string, string>>({});
  const [findingError, setFindingError] = useState<Record<string, string>>({});
  const [retake, setRetake] = useState<Record<string, string>>({});
  const timers = useRef(new Map<string, number>());

  useEffect(() => { setSuggestions(getPendingSuggestions(apartmentId)); }, [apartmentId]);
  useEffect(() => {
    let active = true;
    void getFindingsForEntries(entries.map((e) => e.id)).then((all) => {
      if (!active) return;
      const byKey: Record<string, DamageFinding[]> = {};
      for (const f of all) {
        const key = entries.find((e) => e.id === f.entryId)?.itemKey;
        if (key) (byKey[key] ??= []).push(f);
      }
      setSavedFindings(byKey);
    }).catch(() => undefined);
    return () => { active = false; };
  }, [entries]);
  useEffect(() => () => { for (const timer of timers.current.values()) window.clearTimeout(timer); }, []);

  const suggestionKey = (itemKey: string) => `${author}/${room}/${itemKey}`;
  const comparing = phase === "move_out";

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
      if (patch.photoUrls || patch.videoUrl !== undefined) markHandoverChanged(apartmentId);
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
      if (comparing) {
        setAiStatus((s) => ({ ...s, [item.key]: "Comparing with Move-In…" }));
        storeSuggestion(item.key, await requestDiff(apartmentId, room, item.key, notes[item.key] ?? "", author));
      }
    } catch {
      if (comparing) storeSuggestion(item.key, { sameView: false, viewAdvice: "AI offline – add damage manually if you see any.", findings: [], ignoredChanges: [], aiOffline: true });
    } finally {
      setAiStatus((s) => ({ ...s, [item.key]: "" }));
    }
  }

  function metaWith(itemKey: string, uploaded?: UploadedFile): Record<string, PhotoMeta> {
    const meta = { ...(latest.current.get(itemKey)?.photoMeta ?? {}) };
    if (uploaded) meta[uploaded.url] = { sha256: uploaded.sha256, uploadedAt: uploaded.uploadedAt };
    return meta;
  }

  async function updatePhotos(item: ChecklistItem, photos: string[], uploaded?: UploadedFile) {
    await save(item.key, { photoUrls: photos, photoMeta: metaWith(item.key, uploaded), ...(phase === "move_out" ? { confirmed: false } : {}) });
    if (uploaded) void runAi(item, uploaded.url);
    else if (photos.length === 0) storeSuggestion(item.key, null);
  }

  function replaceFinding(itemKey: string, updated: PendingFinding) {
    const suggestion = suggestions[suggestionKey(itemKey)];
    if (suggestion) {
      const exists = suggestion.findings.some((f) => f.id === updated.id);
      storeSuggestion(itemKey, { ...suggestion, findings: exists ? suggestion.findings.map((f) => (f.id === updated.id ? updated : f)) : [...suggestion.findings, updated] });
    } else {
      setSavedFindings((all) => ({ ...all, [itemKey]: (all[itemKey] ?? []).map((f) => (f.id === updated.savedId ? { ...f, ...updated, id: f.id } as DamageFinding : f)) }));
    }
  }

  async function confirmFinding(itemKey: string, finding: PendingFinding) {
    const entry = latest.current.get(itemKey);
    if (!entry) return;
    setFindingError((s) => ({ ...s, [itemKey]: "" }));
    try {
      if (finding.savedId) {
        await updateFinding(finding.savedId, { classification: finding.classification, confirmed: true, rejected: false });
        replaceFinding(itemKey, { ...finding, confirmed: true, rejected: false });
        return;
      }
      const saved = await persistConfirmedFinding(apartmentId, phase, entry, finding);
      setSavedFindings((all) => ({ ...all, [itemKey]: [...(all[itemKey] ?? []), saved] }));
      replaceFinding(itemKey, { ...finding, savedId: saved.id, confirmed: true, rejected: false, cropUrl: saved.cropUrl });
      markHandoverChanged(apartmentId);
    } catch (error) {
      setFindingError((s) => ({ ...s, [itemKey]: error instanceof Error ? error.message : "Could not save this damage." }));
    }
  }

  async function rejectFinding(itemKey: string, finding: PendingFinding) {
    try {
      if (finding.savedId) await updateFinding(finding.savedId, { confirmed: false, rejected: true });
      replaceFinding(itemKey, { ...finding, confirmed: false, rejected: true });
      markHandoverChanged(apartmentId);
    } catch (error) {
      setFindingError((s) => ({ ...s, [itemKey]: error instanceof Error ? error.message : "Could not reject this damage." }));
    }
  }

  function changeClassification(itemKey: string, finding: PendingFinding, classification: Classification) {
    if (finding.savedId) void updateFinding(finding.savedId, { classification }).catch(() => undefined);
    replaceFinding(itemKey, { ...finding, classification });
  }

  function editFinding(itemKey: string, finding: PendingFinding, patch: SettlementPatch) {
    if (finding.savedId) void updateFinding(finding.savedId, toFindingPatch(patch)).catch((e: unknown) => setFindingError((s) => ({ ...s, [itemKey]: e instanceof Error ? e.message : "Could not save." })));
    replaceFinding(itemKey, { ...finding, ...patch });
  }

  function addManualDamage(itemKey: string, input: { damageLabel: string; locationDescription: string; severity: Severity }) {
    const suggestion = suggestions[suggestionKey(itemKey)] ?? { sameView: true, viewAdvice: "", findings: [], ignoredChanges: [] };
    const manual: PendingFinding = {
      id: crypto.randomUUID(), category: "OTHER", surface: "other", box: [0, 0, 1000, 1000],
      aiClassification: "NEW_DAMAGE", classification: "NEW_DAMAGE", confirmed: false, manual: true,
      neutralDescription: input.locationDescription ? `${input.damageLabel}, ${input.locationDescription}` : input.damageLabel,
      reasoning: "Entered manually", confidence: "high", ...input,
      sourcePhotoUrl: latest.current.get(itemKey)?.photoUrls.at(-1) ?? null,
    };
    storeSuggestion(itemKey, { ...suggestion, findings: [...suggestion.findings, manual] });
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
        const moveIn = moveInEntries.find((e) => e.room === room && e.itemKey === item.key && e.photoUrls.length > 0)
          ?? moveInEntries.find((e) => e.room === room && e.itemKey === "overview" && e.photoUrls.length > 0);
        const suggestion = suggestions[suggestionKey(item.key)];
        const saved = savedFindings[item.key] ?? [];
        const displayed: PendingFinding[] = suggestion?.findings.length ? suggestion.findings : saved.map(toPending);
        const stamps = phase === "move_out" ? stampsForPhotos(entry?.photoMeta ?? {}, author, tenantSubmittedAt ?? null) : {};
        return (
          <article className={`item-card${done ? " item-done" : ""}`} key={item.key} id={item.key}>
            <div className="item-heading">
              <span className="item-index">{String(index + 1).padStart(2, "0")}</span>
              <h2>{item.label}</h2>
              {done && <span className="saved-mark">✓ Done</span>}
            </div>
            {needsPhoto && comparing && (
              <BeforeAfterPair label={item.label} beforeUrl={moveIn?.photoUrls[0] ?? null} afterUrl={photos.at(-1) ?? null}
                beforeDate={moveInLockedAt ?? moveIn?.updatedAt} afterDate={entry?.updatedAt}
                findings={displayed.map((f) => ({ id: f.id, label: f.damageLabel ?? f.category, box: f.box, sourcePhotoUrl: f.manual ? null : f.sourcePhotoUrl, rejected: f.rejected || f.manual }))}
                activeFindingId={activeFindingId} onSelectFinding={setActiveFindingId} />
            )}
            {needsPhoto && (
              <>
                <PhotoGallery photos={photos} label={item.label} apartmentId={apartmentId} phase={phase} room={room} itemKey={item.key} readOnly={readOnly} stamps={stamps}
                  onChange={(next, _replaced, uploaded) => updatePhotos(item, next, uploaded)} />
                <CameraCapture apartmentId={apartmentId} phase={phase} room={room} itemKey={item.key} readOnly={readOnly} hasPhotos={photos.length > 0}
                  label={item.label} matchPhotoUrl={comparing ? moveIn?.photoUrls[0] ?? null : null}
                  onUploaded={(uploaded) => updatePhotos(item, [...(latest.current.get(item.key)?.photoUrls ?? []), uploaded.url], uploaded)} />
              </>
            )}
            {retake[item.key] && <RetakeNotice message={retake[item.key]} />}
            {aiStatus[item.key] && <p className="save-status"><span className="spinner" /> {aiStatus[item.key]}</p>}
            {comparing && needsPhoto && photos.length > 0 && (
              <section className="damage-review" aria-label={`Damage check for ${item.label}`}>
                <h3>{author === "tenant" && !isPrimary ? "Self-check" : "Damage check"}</h3>
                {suggestion?.aiOffline && <p className="ai-health-badge is-offline" role="status">AI offline</p>}
                {suggestion && !suggestion.sameView && !suggestion.aiOffline && <p className="photo-request">Match this view: {suggestion.viewAdvice || "Retake the Move-Out photo from the Move-In angle."}</p>}
                {displayed.length > 0
                  ? <>
                      <p className="subtle">Found {displayed.filter((f) => !f.rejected).length} possible damage{displayed.filter((f) => !f.rejected).length === 1 ? "" : "s"}. Only damages you confirm are used in the settlement.</p>
                      <FindingSuggestionList findings={displayed} readOnly={readOnly} activeId={activeFindingId} fallbackPhotoUrl={photos.at(-1) ?? null} onFocus={setActiveFindingId}
                        moveInPhotoUrl={moveIn?.photoUrls[0] ?? null} itemYears={itemYears}
                        onConfirm={(f) => void confirmFinding(item.key, f)} onReject={(f) => void rejectFinding(item.key, f)}
                        onChangeClassification={(f, c) => changeClassification(item.key, f, c)}
                        onEdit={(f, patch) => editFinding(item.key, f, patch)} />
                    </>
                  : suggestion?.sameView && <p className="notice notice-success">No damage found in this comparison.</p>}
                {findingError[item.key] && <p className="notice notice-warning" role="alert">{findingError[item.key]}</p>}
                {suggestion?.debugError && <p className="ai-debug-error subtle">{suggestion.debugError}</p>}
                {!!suggestion?.ignoredChanges.length && <details className="details-toggle"><summary>Ignored (moved items)</summary><ul>{suggestion.ignoredChanges.map((change, i) => <li key={`${change}-${i}`}>{change}</li>)}</ul></details>}
                {!readOnly && <ManualDamageForm onAdd={(input) => addManualDamage(item.key, input)} />}
              </section>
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
