"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { defaultChecklist } from "@/data/defaultChecklist";
import { getApartment } from "@/lib/db/apartments";
import { getEntries } from "@/lib/db/inspections";
import type { Apartment, Entry, Phase } from "@/types/mietproof";
import { MetersKeysStep } from "@/components/wizard/MetersKeysStep";
import { RoomStep } from "@/components/wizard/RoomStep";
import { WizardProgress } from "@/components/wizard/WizardProgress";

const roomSlugs = [...defaultChecklist.map((room) => room.slug), "meters-keys"];

export function RoomWizard() {
  const params = useParams<{ id: string; phase: string; room: string }>();
  const router = useRouter();
  const { id, room: roomSlug } = params;
  const phase: Phase | null = params.phase === "move_in" || params.phase === "move_out" ? params.phase : null;
  const [apartment, setApartment] = useState<Apartment | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [moveInEntries, setMoveInEntries] = useState<Entry[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const roomIndex = roomSlugs.indexOf(roomSlug);

  useEffect(() => {
    if (!phase) return;
    let active = true;
    void Promise.all([getApartment(id), getEntries(id, phase), phase === "move_out" ? getEntries(id, "move_in") : Promise.resolve([])]).then(([loadedApartment, loadedEntries, loadedMoveIn]) => {
      if (!active) return;
      setApartment(loadedApartment);
      setEntries(loadedEntries);
      setMoveInEntries(loadedMoveIn);
      setLoading(false);
    }).catch((loadError: unknown) => {
      if (!active) return;
      setError(loadError instanceof Error ? loadError.message : "Could not load this apartment.");
      setLoading(false);
    });
    return () => { active = false; };
  }, [id, phase]);

  if (!phase) return <main className="page-shell"><p className="notice notice-warning">This inspection phase is not available.</p></main>;
  if (loading) return <main className="page-shell"><p>Loading inspection…</p></main>;
  if (error || !phase || !apartment) {
    return <main className="page-shell"><p className="notice notice-warning">{error || "Inspection unavailable."}</p><a className="text-link" href={`/apartment/${id}`}>Back to overview</a></main>;
  }
  if (roomIndex < 0) {
    return <main className="page-shell"><p className="notice notice-warning">This room does not exist in the checklist.</p><a className="text-link" href={`/apartment/${id}`}>Back to overview</a></main>;
  }
  if (phase === "move_out" && !apartment.moveInLockedAt) {
    return <main className="page-shell"><p className="notice notice-warning">Lock Move-In before starting Move-Out.</p><a className="text-link" href={`/apartment/${id}`}>Back to overview</a></main>;
  }

  const isLocked = phase === "move_in" ? Boolean(apartment.moveInLockedAt) : Boolean(apartment.moveOutLockedAt);
  const currentRoom = defaultChecklist[roomIndex];
  const roomTitle = roomIndex === 4 ? "Meters and keys" : currentRoom.title;
  const reviewHref = `/apartment/${id}/${phase}/review`;

  function goNext() {
    const nextRoom = roomSlugs[roomIndex + 1];
    router.push(nextRoom ? `/apartment/${id}/${phase}/${nextRoom}` : reviewHref);
  }

  return (
    <main className="page-shell wizard-shell">
      <a className="text-link back-link" href={`/apartment/${id}`}>← Apartment overview</a>
      <WizardProgress roomNumber={roomIndex + 1} roomCount={roomSlugs.length} roomTitle={roomTitle} />
      {isLocked && <p className="notice notice-success">This phase is locked and read-only.</p>}
      {roomIndex === 4 ? (
        <MetersKeysStep apartmentId={id} phase={phase} readOnly={isLocked} onNext={() => router.push(reviewHref)} />
      ) : (
        <section className="wizard-panel">
          <div className="section-kicker">{phase === "move_in" ? "MOVE-IN RECORD" : "MOVE-OUT RECORD"}</div>
          <h1>{roomTitle}</h1>
          <p className="subtle">Photograph each item in place. Changes are saved automatically.</p>
          <RoomStep
            key={currentRoom.slug}
            apartmentId={id}
            phase={phase}
            room={currentRoom.slug}
            items={currentRoom.items}
            entries={entries.filter((entry) => entry.room === currentRoom.slug)}
            moveInEntries={moveInEntries}
            readOnly={isLocked}
            onNext={goNext}
          />
        </section>
      )}
    </main>
  );
}