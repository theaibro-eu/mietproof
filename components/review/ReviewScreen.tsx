"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { BeforeAfterPair } from "@/components/media/BeforeAfterPair";
import { CompletenessBanner } from "@/components/review/CompletenessBanner";
import { KeysConfirmation } from "@/components/review/KeysConfirmation";
import { nextClassification } from "@/components/review/DiffSuggestionCard";
import { FindingSuggestionList } from "@/components/review/FindingSuggestionList";
import { LockButton } from "@/components/review/LockButton";
import { requestDiff } from "@/components/wizard/RoomStep";
import { getApartment } from "@/lib/db/apartments";
import { getEntries, getMetersKeys } from "@/lib/db/inspections";
import { createFinding, getFindings, updateFinding } from "@/lib/db/findings";
import { checkCompleteness } from "@/lib/engine/completeness";
import { checklistFor, getRooms, hasPhoto, itemLabel, roomStatus } from "@/lib/engine/propertyLayout";
import { authorForRole, primaryAuthor } from "@/lib/engine/roles";
import { getRole } from "@/lib/session/role";
import { useAuthor } from "@/components/shell/useAuthor";
import { getPendingSuggestions, setPendingSuggestion, type PendingFinding, type PendingSuggestion } from "@/lib/session/pendingSuggestions";
import type { Apartment, AuditFinding, DamageFinding, Entry, MetersKeys, Phase } from "@/types/mietproof";

interface PhotoCheck { room: string; itemKey: string; label: string; message: string }

export function ReviewScreen() {
  const { id, phase: phaseParam } = useParams<{ id: string; phase: string }>();
  const router = useRouter();
  const phase: Phase | null = phaseParam === "move_in" || phaseParam === "move_out" ? phaseParam : null;
  const [apartment, setApartment] = useState<Apartment | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [moveIn, setMoveIn] = useState<Entry[]>([]);
  const [metersKeys, setMetersKeys] = useState<MetersKeys | null>(null);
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
      const [loaded, meters, inEntries] = await Promise.all([getEntries(id, phase, by), getMetersKeys(id, phase), phase === "move_out" ? getEntries(id, "move_in", primaryAuthor(apt)) : Promise.resolve([])]);
      const saved = await Promise.all(loaded.map(async (entry) => [keyOf(entry), await getFindings(entry.id)] as const));
      if (!active) return;
      setApartment(apt);
      setEntries(loaded);
      setMetersKeys(meters);
      setMoveIn(inEntries);
      setSuggestions(getPendingSuggestions(id));
      setSavedFindings(Object.fromEntries(saved));
    }).catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Could not load this review."); });
    return () => { active = false; };
  }, [id, phase]);

  const { author, isPrimary } = useAuthor(apartment);

  if (!phase) return <main className="page-shell"><p className="notice notice-warning">Invalid review phase.</p></main>;
  if (error && !apartment) return <main className="page-shell"><p className="notice notice-warning">{error}</p></main>;
  if (!apartment) return <main className="page-shell"><p>Checking inspection…</p></main>;

  const rooms = getRooms(apartment);
  const checklist = checklistFor(rooms);
  const issues = checkCompleteness(phase, checklist, entries, metersKeys, id);
  const isLocked = isPrimary && (phase === "move_in" ? Boolean(apartment.moveInLockedAt) : Boolean(apartment.moveOutLockedAt));
  const photoEntries = entries.filter((e) => hasPhoto(e) && checklist.some((r) => r.slug === e.room));
  const key = (e: Pick<Entry, "room" | "itemKey">) => `${e.room}/${e.itemKey}`;

  function keyOf(e: Pick<Entry, "room" | "itemKey">) { return `${e.room}/${e.itemKey}`; }

  async function analyseMoveOut() {
    setBusy(true);
    setError("");
    const targets = photoEntries.filter((e) => !e.confirmed && !suggestions[key(e)]);
    setProgress({ done: 0, total: targets.length });
    for (const [i, entry] of targets.entries()) {
      try {
        const result = await requestDiff(id, entry.room, entry.itemKey, entry.note ?? "");
        setPendingSuggestion(id, key(entry), result);
      } catch (error) {
        setPendingSuggestion(id, key(entry), { sameView: false, viewAdvice: "AI unavailable – please decide", findings: [], ignoredChanges: [],
          ...(process.env.NODE_ENV !== "production" ? { debugError: error instanceof Error ? error.message : String(error) } : {}) });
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

  async function acceptFinding(entry: Entry, finding: PendingFinding) {
    let savedId = finding.savedId;
    let saved: DamageFinding | undefined;
    if (savedId) await updateFinding(savedId, finding.classification, true);
    else {
      saved = await createFinding(entry.id, { category: finding.category, surface: finding.surface, box: finding.box,
        aiClassification: finding.aiClassification, classification: finding.classification, confirmed: true,
        neutralDescription: finding.neutralDescription, reasoning: finding.reasoning, confidence: finding.confidence });
      savedId = saved.id;
      setSavedFindings((all) => ({ ...all, [key(entry)]: [...(all[key(entry)] ?? []), saved!] }));
    }
    const allSuggestions = getPendingSuggestions(id);
    const current = allSuggestions[key(entry)];
    if (current) {
      setPendingSuggestion(id, key(entry), { ...current, findings: (current.findings ?? []).map((item) => item.id === finding.id
        ? { ...item, savedId, confirmed: true } : item) });
      setSuggestions(getPendingSuggestions(id));
    }
  }

  function changeFinding(entry: Entry, finding: PendingFinding) {
    const classification = nextClassification(finding.classification);
    if (finding.savedId) void updateFinding(finding.savedId, classification, false).catch(() => undefined);
    const current = getPendingSuggestions(id)[key(entry)];
    if (!current) return;
    setPendingSuggestion(id, key(entry), { ...current, findings: (current.findings ?? []).map((item) => item.id === finding.id
      ? { ...item, classification, reasoning: "Changed by you", confirmed: false } : item) });
    setSuggestions(getPendingSuggestions(id));
  }

  async function acceptEverything() {
    setBusy(true);
    try {
      const pending = getPendingSuggestions(id);
      for (const [entryKey, suggestion] of Object.entries(pending)) {
        const entry = photoEntries.find((candidate) => key(candidate) === entryKey);
        if (!entry) continue;
        for (const finding of suggestion.findings ?? []) {
          if (!finding.confirmed) await acceptFinding(entry, finding);
        }
      }
      setSuggestions(getPendingSuggestions(id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not accept suggestions.");
    } finally {
      setBusy(false);
    }
  }

  const analysed = photoEntries.filter((e) => e.confirmed || suggestions[key(e)] || (savedFindings[key(e)]?.length ?? 0) > 0).length;

  return (
    <main className="page-shell review-shell">
      <a className="text-link back-link" href={`/apartment/${id}`}>← Apartment overview</a>
      <p className="section-kicker">FINAL CHECK</p>
      <h1 className="page-title">{phase === "move_in" ? "Review Move-In" : "Review Move-Out"}</h1>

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
          {!isLocked && Object.keys(suggestions).length > 0 && (
            <button className="secondary-button full-width accept-all" type="button" disabled={busy} onClick={() => void acceptEverything()}>Accept all suggestions</button>
          )}
          {photoEntries.filter((e) => e.confirmed || suggestions[key(e)] || (savedFindings[key(e)]?.length ?? 0) > 0).map((entry) => {
            const s = suggestions[key(entry)];
            const before = moveIn.find((m) => key(m) === key(entry));
            const displayedFindings: PendingFinding[] = s?.findings ?? (savedFindings[key(entry)] ?? []).map((finding) => ({ ...finding, id: finding.id, savedId: finding.id }));
            return (
              <article key={key(entry)} className="item-card">
                <h3>{itemLabel(rooms, entry.room, entry.itemKey)}</h3>
                <BeforeAfterPair label={entry.itemKey} beforeUrl={before?.photoUrls[0] ?? null} afterUrl={entry.photoUrls.at(-1) ?? null}
                  findings={displayedFindings} activeFindingId={activeFindingId} onSelectFinding={setActiveFindingId} />
                {s && !s.sameView && <p className="photo-request">Match this view: {s.viewAdvice}</p>}
                {s?.sameView && s.findings?.length ? <FindingSuggestionList findings={displayedFindings} readOnly={isLocked} onFocus={setActiveFindingId}
                  onAccept={(finding) => void acceptFinding(entry, finding).catch(() => undefined)} onChange={(finding) => changeFinding(entry, finding)} /> : null}
                {s?.sameView && !s.findings?.length && <p className="notice notice-success">No damage findings for this comparison.</p>}
                {s?.debugError && <p className="ai-debug-error subtle">{s.debugError}</p>}
                {!!s?.ignoredChanges?.length && <details className="details-toggle"><summary>Ignored (moved items)</summary><ul>{s.ignoredChanges.map((change, i) => <li key={`${change}-${i}`}>{change}</li>)}</ul></details>}
                {!s && displayedFindings.length > 0 && <FindingSuggestionList findings={displayedFindings} readOnly={isLocked} onFocus={setActiveFindingId}
                  onAccept={(finding) => void acceptFinding(entry, finding).catch(() => undefined)} onChange={(finding) => changeFinding(entry, finding)} />}
              </article>
            );
          })}
        </section>
      )}

      <KeysConfirmation apartmentId={id} phase={phase} value={metersKeys} readOnly={!isPrimary || isLocked} onChange={setMetersKeys} />

      {!isPrimary ? (
        <section className="hash-panel">
          <h2>Your photos are saved</h2>
          <p className="subtle">They are kept as Report 2 next to your landlord’s report.</p>
          <a className="primary-button full-width" href={`/apartment/${id}/shared`}>Go to the shared report</a>
        </section>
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
        <LockButton apartmentId={id} phase={phase} entries={entries} metersKeys={metersKeys} disabled={issues.length > 0 || busy}
          onLocked={() => router.push(phase === "move_in" ? (apartment.mode === "shared" ? `/apartment/${id}/shared` : `/apartment/${id}`) : `/apartment/${id}/settlement`)} />
      )}
    </main>
  );
}
