"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { BeforeAfterPair } from "@/components/media/BeforeAfterPair";
import { CompletenessBanner } from "@/components/review/CompletenessBanner";
import { DiffSuggestionCard, nextClassification } from "@/components/review/DiffSuggestionCard";
import { LockButton } from "@/components/review/LockButton";
import { requestDiff } from "@/components/wizard/RoomStep";
import { getApartment } from "@/lib/db/apartments";
import { acceptAll, getEntries, getMetersKeys, upsertEntry } from "@/lib/db/inspections";
import { checkCompleteness } from "@/lib/engine/completeness";
import { checklistFor, getRooms, hasPhoto, itemLabel, roomStatus } from "@/lib/engine/propertyLayout";
import { authorForRole, primaryAuthor } from "@/lib/engine/roles";
import { getRole } from "@/lib/session/role";
import { useAuthor } from "@/components/shell/useAuthor";
import { getPendingSuggestions, setPendingSuggestion, type PendingSuggestion } from "@/lib/session/pendingSuggestions";
import type { Apartment, AuditFinding, Entry, MetersKeys, Phase } from "@/types/mietproof";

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
      if (!active) return;
      setApartment(apt);
      setEntries(loaded);
      setMetersKeys(meters);
      setMoveIn(inEntries);
      setSuggestions(getPendingSuggestions(id));
    }).catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Could not load this review."); });
    return () => { active = false; };
  }, [id, phase]);

  const { author, isPrimary } = useAuthor(apartment);

  if (!phase) return <main className="page-shell"><p className="notice notice-warning">Invalid review phase.</p></main>;
  if (error && !apartment) return <main className="page-shell"><p className="notice notice-warning">{error}</p></main>;
  if (!apartment) return <main className="page-shell"><p>Checking inspection…</p></main>;

  const rooms = getRooms(apartment);
  const checklist = checklistFor(rooms);
  const issues = checkCompleteness(phase, checklist, entries, metersKeys, findings, id);
  const isLocked = isPrimary && (phase === "move_in" ? Boolean(apartment.moveInLockedAt) : Boolean(apartment.moveOutLockedAt));
  const photoEntries = entries.filter((e) => hasPhoto(e) && checklist.some((r) => r.slug === e.room));
  const key = (e: Pick<Entry, "room" | "itemKey">) => `${e.room}/${e.itemKey}`;

  async function analyseMoveOut() {
    setBusy(true);
    setError("");
    const targets = photoEntries.filter((e) => !e.confirmed && !suggestions[key(e)]);
    setProgress({ done: 0, total: targets.length });
    for (const [i, entry] of targets.entries()) {
      try {
        const result = await requestDiff(id, entry.room, entry.itemKey, entry.note ?? "");
        setPendingSuggestion(id, key(entry), result);
      } catch {
        setPendingSuggestion(id, key(entry), { classification: "NORMAL_WEAR", neutralDescription: entry.note ?? "", reasoning: "AI unavailable – please decide", confidence: "low", additionalPhotoRequest: null });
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

  async function accept(entry: Entry, suggestion: PendingSuggestion) {
    const saved = await upsertEntry({
      apartmentId: id, phase: "move_out", submittedBy: author, room: entry.room, itemKey: entry.itemKey,
      aiClassification: suggestion.classification, aiDescription: suggestion.neutralDescription, aiReasoning: suggestion.reasoning,
      classification: suggestion.classification, confirmed: true,
      aiCostMin: suggestion.costMinEur ?? null, aiCostMax: suggestion.costMaxEur ?? null,
      lifespanKey: entry.lifespanKey ?? checklist.find((r) => r.slug === entry.room)?.items.find((i) => i.key === entry.itemKey)?.lifespanKey ?? suggestion.itemCategory ?? null,
    });
    setEntries((all) => all.map((e) => (key(e) === key(saved) ? saved : e)));
    setPendingSuggestion(id, key(entry), null);
    setSuggestions(getPendingSuggestions(id));
  }

  function change(entry: Entry, suggestion: PendingSuggestion | undefined) {
    const from = suggestion?.classification ?? entry.classification ?? "NORMAL_WEAR";
    setPendingSuggestion(id, key(entry), { classification: nextClassification(from), neutralDescription: suggestion?.neutralDescription ?? entry.aiDescription ?? "", reasoning: "Changed by you", confidence: "low", additionalPhotoRequest: null });
    setSuggestions(getPendingSuggestions(id));
    if (entry.confirmed) {
      setEntries((all) => all.map((e) => (key(e) === key(entry) ? { ...e, confirmed: false } : e)));
      void upsertEntry({ apartmentId: id, phase: "move_out", submittedBy: author, room: entry.room, itemKey: entry.itemKey, confirmed: false }).catch(() => undefined);
    }
  }

  async function acceptEverything() {
    setBusy(true);
    try {
      const pending = getPendingSuggestions(id);
      await acceptAll(id, author, Object.fromEntries(Object.entries(pending).map(([k, s]) => [k, { ...s, lifespanKey: s.itemCategory ?? null }])));
      for (const k of Object.keys(pending)) setPendingSuggestion(id, k, null);
      setSuggestions({});
      setEntries(await getEntries(id, "move_out", author));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not accept suggestions.");
    } finally {
      setBusy(false);
    }
  }

  const analysed = photoEntries.filter((e) => e.confirmed || suggestions[key(e)]).length;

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

      {phase === "move_out" && isPrimary && photoEntries.some((e) => e.confirmed || suggestions[key(e)]) && (
        <section className="results">
          <h2>Results</h2>
          {!isLocked && Object.keys(suggestions).length > 0 && (
            <button className="secondary-button full-width accept-all" type="button" disabled={busy} onClick={() => void acceptEverything()}>Accept all suggestions</button>
          )}
          {photoEntries.filter((e) => e.confirmed || suggestions[key(e)]).map((entry) => {
            const s = suggestions[key(entry)];
            const before = moveIn.find((m) => key(m) === key(entry));
            return (
              <article key={key(entry)} className="item-card">
                <h3>{itemLabel(rooms, entry.room, entry.itemKey)}</h3>
                <BeforeAfterPair label={entry.itemKey} beforeUrl={before?.photoUrls[0] ?? null} afterUrl={entry.photoUrls.at(-1) ?? null} />
                {s ? (
                  <DiffSuggestionCard classification={s.classification} description={s.neutralDescription} reasoning={s.reasoning} confidence={s.confidence} additionalPhotoRequest={s.additionalPhotoRequest ?? null}
                    confirmed={false} readOnly={isLocked} onAccept={() => void accept(entry, s).catch(() => undefined)} onChange={() => change(entry, s)} />
                ) : entry.classification ? (
                  <DiffSuggestionCard classification={entry.classification} description={entry.aiDescription ?? ""} reasoning="" confirmed={entry.confirmed} readOnly={isLocked} onAccept={() => undefined} onChange={() => change(entry, undefined)} />
                ) : null}
                {s?.additionalPhotoRequest && <a className="text-link" href={`/apartment/${id}/move_out/${entry.room}#${entry.itemKey}`}>Add the requested photo →</a>}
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
