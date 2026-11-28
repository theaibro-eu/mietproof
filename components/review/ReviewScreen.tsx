"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { BeforeAfterPair } from "@/components/media/BeforeAfterPair";
import { CompletenessBanner } from "@/components/review/CompletenessBanner";
import { FindingSuggestionList } from "@/components/review/FindingSuggestionList";
import { LockButton } from "@/components/review/LockButton";
import { PdfDownloadLoader } from "@/components/pdf/PdfDownloadLoader";
import { requestDiff } from "@/components/wizard/RoomStep";
import { getApartment } from "@/lib/db/apartments";
import { getEntries } from "@/lib/db/inspections";
import { getFindingsForEntries, updateFinding } from "@/lib/db/findings";
import { checkCompleteness } from "@/lib/engine/completeness";
import { checklistFor, getRooms, hasPhoto, itemLabel, roomStatus } from "@/lib/engine/propertyLayout";
import { authorForRole, primaryAuthor } from "@/lib/engine/roles";
import { persistConfirmedFinding, toFindingPatch, type SettlementPatch } from "@/lib/media/persistFinding";
import { markHandoverChanged } from "@/lib/session/handoverEvents";
import { getRole } from "@/lib/session/role";
import { useAuthor } from "@/components/shell/useAuthor";
import { entryWriteError } from "@/lib/engine/guards";
import { getPendingSuggestions, setPendingSuggestion, type PendingFinding, type PendingSuggestion } from "@/lib/session/pendingSuggestions";
import type { Apartment, AuditFinding, Classification, DamageFinding, Entry, Phase } from "@/types/mietproof";

interface PhotoCheck { room: string; itemKey: string; label: string; message: string }

export function ReviewScreen() {
  const { id, phase: phaseParam } = useParams<{ id: string; phase: string }>();
  const router = useRouter();
  const phase: Phase | null = phaseParam === "move_in" || phaseParam === "move_out" ? phaseParam : null;
  const [apartment, setApartment] = useState<Apartment | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [moveIn, setMoveIn] = useState<Entry[]>([]);
  const [findings, setFindings] = useState<AuditFinding[]>([]);
  const [suggestions, setSuggestions] = useState<Record<string, PendingSuggestion>>({});
  const [savedFindings, setSavedFindings] = useState<Record<string, DamageFinding[]>>({});
  const [activeFindingId, setActiveFindingId] = useState<string | null>(null);
  const [photoChecks, setPhotoChecks] = useState<PhotoCheck[] | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!phase) return;
    let active = true;
    void getApartment(id).then(async (apt) => {
      const by = authorForRole(apt, getRole());
      const [loaded, inEntries] = await Promise.all([getEntries(id, phase, by), phase === "move_out" ? getEntries(id, "move_in", primaryAuthor(apt)) : Promise.resolve([])]);
      const allFindings = await getFindingsForEntries(loaded.map((e) => e.id));
      const saved: Record<string, DamageFinding[]> = {};
      for (const f of allFindings) {
        const entry = loaded.find((e) => e.id === f.entryId);
        if (entry) (saved[`${by}/${entry.room}/${entry.itemKey}`] ??= []).push(f);
      }
      if (!active) return;
      setApartment(apt);
      setEntries(loaded);
      setMoveIn(inEntries);
      setSuggestions(getPendingSuggestions(id));
      setSavedFindings(saved);
    }).catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Could not load this review."); });
    return () => { active = false; };
  }, [id, phase]);

  const { author, isPrimary } = useAuthor(apartment);

  if (!phase) return <main className="page-shell"><p className="notice notice-warning">Invalid review phase.</p></main>;
  if (error && !apartment) return <main className="page-shell"><p className="notice notice-warning">{error}</p></main>;
  if (!apartment) return <main className="page-shell"><p>Checking inspection…</p></main>;

  const rooms = getRooms(apartment);
  const checklist = checklistFor(rooms);
  const issues = checkCompleteness(phase, checklist, entries, id);
  const phaseLockedAt = phase === "move_in" ? apartment.moveInLockedAt : apartment.moveOutLockedAt;
  const blocked = phaseLockedAt ? null : entryWriteError(apartment, phase, author);
  const isLocked = Boolean(blocked) || (isPrimary && Boolean(phaseLockedAt));
  const photoEntries = entries.filter((e) => hasPhoto(e) && checklist.some((r) => r.slug === e.room));
  const key = (e: Pick<Entry, "room" | "itemKey">) => `${author}/${e.room}/${e.itemKey}`;

  async function analyseMoveOut() {
    setBusy(true);
    setError("");
    const targets = photoEntries.filter((e) => !e.confirmed && !suggestions[key(e)]);
    setProgress({ done: 0, total: targets.length });
    for (const [i, entry] of targets.entries()) {
      try {
        const result = await requestDiff(id, entry.room, entry.itemKey, entry.note ?? "", author);
        setPendingSuggestion(id, key(entry), result);
      } catch {
        setPendingSuggestion(id, key(entry), { sameView: false, viewAdvice: "AI offline – add damage manually if you see any.", findings: [], ignoredChanges: [], aiOffline: true });
      }
      setSuggestions(getPendingSuggestions(id));
      setProgress({ done: i + 1, total: targets.length });
    }
    try {
      const res = await fetch("/api/ai/audit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ apartmentId: id }) });
      if (res.ok) setFindings(((await res.json()) as { findings: AuditFinding[] }).findings);
    } catch { /* audit is advisory */ }
    setBusy(false);
  }

  async function checkMoveInPhotos() {
    setBusy(true);
    const results: PhotoCheck[] = [];
    setProgress({ done: 0, total: photoEntries.length });
    for (const [i, entry] of photoEntries.entries()) {
      const url = entry.photoUrls.at(-1) ?? entry.photoUrl;
      try {
        const res = await fetch("/api/ai/interrogate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ apartmentId: id, room: entry.room, itemKey: entry.itemKey, imageUrl: url }) });
        const data = (await res.json()) as { ok?: boolean; retakeInstruction?: string };
        if (res.ok && data.ok === false) results.push({ room: entry.room, itemKey: entry.itemKey, label: itemLabel(rooms, entry.room, entry.itemKey), message: data.retakeInstruction || "Please retake this photo." });
      } catch { /* skip */ }
      setProgress({ done: i + 1, total: photoEntries.length });
    }
    setPhotoChecks(results);
    setBusy(false);
  }

  function updatePending(entry: Entry, updated: PendingFinding) {
    const current = getPendingSuggestions(id)[key(entry)];
    if (current) {
      setPendingSuggestion(id, key(entry), { ...current, findings: current.findings.map((item) => (item.id === updated.id ? updated : item)) });
      setSuggestions(getPendingSuggestions(id));
    } else if (updated.savedId) {
      setSavedFindings((all) => ({ ...all, [key(entry)]: (all[key(entry)] ?? []).map((f) => (f.id === updated.savedId ? {
        ...f, classification: updated.classification, confirmed: updated.confirmed, rejected: Boolean(updated.rejected),
        quoteEur: updated.quoteEur ?? null, ageYears: updated.ageYears ?? null, lifespanKey: updated.lifespanKey ?? null, customLifespanYears: updated.customLifespanYears ?? null,
      } : f)) }));
    }
  }

  async function confirmFinding(entry: Entry, finding: PendingFinding) {
    try {
      if (finding.savedId) {
        await updateFinding(finding.savedId, { classification: finding.classification, confirmed: true, rejected: false });
        updatePending(entry, { ...finding, confirmed: true, rejected: false });
      } else {
        const saved = await persistConfirmedFinding(id, entry.phase, entry, finding);
        setSavedFindings((all) => ({ ...all, [key(entry)]: [...(all[key(entry)] ?? []), saved] }));
        updatePending(entry, { ...finding, savedId: saved.id, confirmed: true, rejected: false, cropUrl: saved.cropUrl });
      }
      markHandoverChanged(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save this damage.");
    }
  }

  async function rejectFinding(entry: Entry, finding: PendingFinding) {
    try {
      if (finding.savedId) await updateFinding(finding.savedId, { confirmed: false, rejected: true });
      updatePending(entry, { ...finding, confirmed: false, rejected: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not reject this damage.");
    }
  }

  function changeFinding(entry: Entry, finding: PendingFinding, classification: Classification) {
    if (finding.savedId) void updateFinding(finding.savedId, { classification }).catch(() => undefined);
    updatePending(entry, { ...finding, classification });
  }

  function editFinding(entry: Entry, finding: PendingFinding, patch: SettlementPatch) {
    if (finding.savedId) void updateFinding(finding.savedId, toFindingPatch(patch)).catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not save."));
    updatePending(entry, { ...finding, ...patch });
  }

  const analysed = photoEntries.filter((e) => e.confirmed || suggestions[key(e)] || (savedFindings[key(e)]?.length ?? 0) > 0).length;

  return (
    <main className="page-shell review-shell">
      <a className="text-link back-link" href={`/apartment/${id}`}>← Apartment overview</a>
      <p className="section-kicker">FINAL CHECK</p>
      <div className="page-header-row">
        <h1 className="page-title">{phase === "move_in" ? "Review Move-In" : "Review Move-Out"}</h1>
        <PdfDownloadLoader apartmentId={id} scope={phase} compact />
      </div>

      <section className="room-summary">
        {checklist.map((room) => {
          const status = roomStatus(room, entries);
          const photos = entries.filter((e) => e.room === room.slug).reduce((n, e) => n + e.photoUrls.length, 0);
          return (
            <a key={room.slug} className={`summary-row ${status}`} href={`/apartment/${id}/${phase}/${room.slug}`}>
              <span>{status === "done" ? "✓" : status === "partial" ? "◐" : "○"} {room.title}</span>
              <span className="subtle">{photos} photo{photos === 1 ? "" : "s"}</span>
            </a>
          );
        })}
      </section>

      {isPrimary && <CompletenessBanner issues={issues} />}
      {error && <p className="notice notice-warning" role="alert">{error}</p>}

      {!isLocked && isPrimary && photoEntries.length > 0 && (
        <section className="ai-panel">
          <h2>{phase === "move_in" ? "AI photo check" : "AI analysis"}</h2>
          <p className="subtle">
            {phase === "move_in"
              ? "The AI checks that each photo clearly shows the right item and asks for specific extra photos where needed."
              : `The AI compares Move-In and Move-Out photos for each item, using your property and room details. ${analysed} of ${photoEntries.length} items analysed.`}
          </p>
          <button className="primary-button full-width" type="button" disabled={busy} onClick={() => void (phase === "move_in" ? checkMoveInPhotos() : analyseMoveOut())}>
            {busy ? "Analysing…" : phase === "move_in" ? "Check my photos with AI" : analysed > 0 ? "Analyse remaining items" : "Start AI analysis"}
          </button>
          {progress && busy && (
            <div className="wizard-progress">
              <div className="progress-copy"><span><span className="spinner" /> Item {progress.done} of {progress.total}</span></div>
              <div className="progress-track"><span style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 100}%` }} /></div>
            </div>
          )}
          {photoChecks && (photoChecks.length === 0
            ? <p className="notice notice-success">All photos look usable. ✓</p>
            : <ul className="issue-list">{photoChecks.map((c) => <li key={`${c.room}/${c.itemKey}`}><a href={`/apartment/${id}/move_in/${c.room}#${c.itemKey}`}><strong>{c.label}:</strong> {c.message}</a></li>)}</ul>)}
        </section>
      )}

      {phase === "move_out" && isPrimary && photoEntries.some((e) => e.confirmed || suggestions[key(e)] || (savedFindings[key(e)]?.length ?? 0) > 0) && (
        <section className="results">
          <h2>Results</h2>
          <p className="subtle">Confirm or reject each AI-detected damage. Only confirmed damages become settlement lines.</p>
          {photoEntries.filter((e) => e.confirmed || suggestions[key(e)] || (savedFindings[key(e)]?.length ?? 0) > 0).map((entry) => {
            const s = suggestions[key(entry)];
            const before = moveIn.find((m) => m.room === entry.room && m.itemKey === entry.itemKey && m.photoUrls.length > 0)
              ?? moveIn.find((m) => m.room === entry.room && m.itemKey === "overview" && m.photoUrls.length > 0);
            const displayedFindings: PendingFinding[] = s?.findings.length ? s.findings : (savedFindings[key(entry)] ?? []).map((finding) => ({ ...finding, id: finding.id, savedId: finding.id }));
            return (
              <article key={key(entry)} className="item-card">
                <h3>{itemLabel(rooms, entry.room, entry.itemKey)}</h3>
                <BeforeAfterPair label={itemLabel(rooms, entry.room, entry.itemKey)} beforeUrl={before?.photoUrls[0] ?? null} afterUrl={entry.photoUrls.at(-1) ?? null}
                  beforeDate={apartment.moveInLockedAt} afterDate={entry.updatedAt}
                  findings={displayedFindings.map((f) => ({ id: f.id, label: f.damageLabel ?? f.category, box: f.box, sourcePhotoUrl: f.manual ? null : f.sourcePhotoUrl, rejected: f.rejected || f.manual }))}
                  activeFindingId={activeFindingId} onSelectFinding={setActiveFindingId} />
                {s?.aiOffline && <p className="ai-health-badge is-offline" role="status">AI offline – add damage manually in the room if needed</p>}
                {s && !s.sameView && !s.aiOffline && <p className="photo-request">Match this view: {s.viewAdvice}</p>}
                {displayedFindings.length > 0 && <FindingSuggestionList findings={displayedFindings} readOnly={isLocked} activeId={activeFindingId} fallbackPhotoUrl={entry.photoUrls.at(-1) ?? null}
                  moveInPhotoUrl={before?.photoUrls[0] ?? null} itemYears={apartment.propertyDetails.itemYears}
                  onEdit={(f, patch) => editFinding(entry, f, patch)}
                  onFocus={setActiveFindingId} onConfirm={(f) => void confirmFinding(entry, f)} onReject={(f) => void rejectFinding(entry, f)}
                  onChangeClassification={(f, c) => changeFinding(entry, f, c)} />}
                {s?.sameView && displayedFindings.length === 0 && <p className="notice notice-success">No damage found in this comparison.</p>}
                {s?.debugError && <p className="ai-debug-error subtle">{s.debugError}</p>}
                {!!s?.ignoredChanges?.length && <details className="details-toggle"><summary>Ignored (moved items)</summary><ul>{s.ignoredChanges.map((change, i) => <li key={`${change}-${i}`}>{change}</li>)}</ul></details>}
              </article>
            );
          })}
        </section>
      )}

      {!isPrimary ? (
        <section className="hash-panel">
          <h2>Your photos are saved</h2>
          <p className="subtle">They are kept as Report 2 next to your landlord’s report.</p>
          <a className="primary-button full-width" href={`/apartment/${id}/shared`}>Go to the shared report</a>
        </section>
      ) : blocked ? (
        <p className="notice notice-warning" role="status">{blocked}</p>
      ) : isLocked ? (
        <section className="hash-panel">
          <h2>Locked and read-only ✓</h2>
          <p className="subtle">Locked {new Date((phase === "move_in" ? apartment.moveInLockedAt : apartment.moveOutLockedAt) ?? "").toLocaleString("de-AT")}</p>
          {phase === "move_in" && apartment.mode === "shared" && <a className="primary-button full-width" href={`/apartment/${id}/shared`}>Share with tenant</a>}
          <details className="details-toggle">
            <summary>Details</summary>
            <p>SHA-256 fingerprint</p>
            <code>{phase === "move_in" ? apartment.moveInHash : apartment.moveOutHash}</code>
          </details>
        </section>
      ) : (
        <LockButton apartmentId={id} phase={phase} entries={entries} disabled={issues.length > 0 || busy}
          onLocked={() => router.push(phase === "move_in" ? (apartment.mode === "shared" ? `/apartment/${id}/shared` : `/apartment/${id}`) : `/apartment/${id}/settlement`)} />
      )}
    </main>
  );
}
