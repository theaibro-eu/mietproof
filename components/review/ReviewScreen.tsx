"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { CompletenessBanner } from "@/components/review/CompletenessBanner";
import { LockButton } from "@/components/review/LockButton";
import { defaultChecklist } from "@/data/defaultChecklist";
import { getApartment } from "@/lib/db/apartments";
import { acceptAll, getEntries, getMetersKeys } from "@/lib/db/inspections";
import { checkCompleteness } from "@/lib/engine/completeness";
import { getPendingSuggestions, setPendingSuggestion } from "@/lib/session/pendingSuggestions";
import type { Apartment, AuditFinding, CompletenessIssue, Entry, MetersKeys, Phase } from "@/types/mietproof";

export function ReviewScreen() {
  const { id, phase: phaseParam } = useParams<{ id: string; phase: string }>();
  const router = useRouter();
  const phase: Phase | null = phaseParam === "move_in" || phaseParam === "move_out" ? phaseParam : null;
  const [apartment, setApartment] = useState<Apartment | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [metersKeys, setMetersKeys] = useState<MetersKeys | null>(null);
  const [issues, setIssues] = useState<CompletenessIssue[]>([]);
  const [findings, setFindings] = useState<AuditFinding[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!phase) return;
    let active = true;
    void Promise.all([getApartment(id), getEntries(id, phase), getMetersKeys(id, phase)]).then(([loadedApartment, loadedEntries, loadedMeters]) => {
      if (!active) return;
      setApartment(loadedApartment);
      setEntries(loadedEntries);
      setMetersKeys(loadedMeters);
      setIssues(checkCompleteness(phase, defaultChecklist, loadedEntries, loadedMeters, [], id));
      if (phase === "move_out" && !loadedApartment.moveOutLockedAt) {
        void fetch("/api/ai/audit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ entries: loadedEntries.map((e) => ({ room: e.room, itemKey: e.itemKey, classification: e.classification, description: e.aiDescription, note: e.note, checkOk: e.checkOk })) }),
        }).then(async (res) => {
          if (!res.ok || !active) return;
          const result = (await res.json()) as { findings: AuditFinding[] };
          setFindings(result.findings);
          setIssues(checkCompleteness(phase, defaultChecklist, loadedEntries, loadedMeters, result.findings, id));
        }).catch(() => undefined);
      }
    }).catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : "Could not load this review.");
    });
    return () => { active = false; };
  }, [id, phase]);

  async function acceptSuggestions() {
    setBusy(true);
    setError("");
    try {
      const pending = getPendingSuggestions(id);
      await acceptAll(id, pending);
      for (const key of Object.keys(pending)) setPendingSuggestion(id, key, null);
      const updatedEntries = await getEntries(id, "move_out");
      setEntries(updatedEntries);
      setIssues(checkCompleteness("move_out", defaultChecklist, updatedEntries, metersKeys, findings, id));
    } catch (acceptError) {
      setError(acceptError instanceof Error ? acceptError.message : "Could not accept suggestions.");
    } finally {
      setBusy(false);
    }
  }

  function onLocked() {
    router.push(phase === "move_in" ? `/apartment/${id}` : `/apartment/${id}/settlement`);
  }

  if (!phase) return <main className="page-shell"><p className="notice notice-warning">Invalid review phase.</p></main>;
  if (error && !apartment) return <main className="page-shell"><p className="notice notice-warning">{error}</p></main>;
  if (!apartment) return <main className="page-shell"><p>Checking inspection…</p></main>;
  const isLocked = phase === "move_in" ? Boolean(apartment.moveInLockedAt) : Boolean(apartment.moveOutLockedAt);

  return (
    <main className="page-shell review-shell">
      <a className="text-link back-link" href={`/apartment/${id}`}>← Apartment overview</a>
      <p className="section-kicker">FINAL CHECK</p>
      <h1 className="page-title">{phase === "move_in" ? "Review Move-In" : "Review Move-Out"}</h1>
      <CompletenessBanner issues={issues} />
      {error && <p className="notice notice-warning" role="alert">{error}</p>}
      {phase === "move_out" && !isLocked && (
        <button className="secondary-button full-width accept-all" type="button" disabled={busy} onClick={() => void acceptSuggestions()}>
          {busy ? "Accepting…" : "Accept all suggestions"}
        </button>
      )}
      {isLocked ? (
        <section className="hash-panel">
          <h2>Locked and read-only</h2>
          <p>SHA-256</p>
          <code>{phase === "move_in" ? apartment.moveInHash : apartment.moveOutHash}</code>
        </section>
      ) : (
        <LockButton
          apartmentId={id}
          phase={phase}
          entries={entries}
          metersKeys={metersKeys}
          disabled={issues.length > 0}
          onLocked={onLocked}
        />
      )}
    </main>
  );
}