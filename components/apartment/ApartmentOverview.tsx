"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { getApartment } from "@/lib/db/apartments";
import { getEntries } from "@/lib/db/inspections";
import { checklistFor, describeProperty, getRooms, isSetupDone, roomStatus } from "@/lib/engine/propertyLayout";
import type { Apartment, Entry } from "@/types/mietproof";

export function ApartmentOverview() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [apartment, setApartment] = useState<Apartment | null>(null);
  const [moveInEntries, setMoveInEntries] = useState<Entry[]>([]);
  const [moveOutEntries, setMoveOutEntries] = useState<Entry[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void Promise.all([getApartment(id), getEntries(id, "move_in"), getEntries(id, "move_out")]).then(([loaded, inEntries, outEntries]) => {
      if (!active) return;
      if (!isSetupDone(loaded) && inEntries.length === 0) {
        router.replace(`/apartment/${id}/setup`);
        return;
      }
      setApartment(loaded);
      setMoveInEntries(inEntries);
      setMoveOutEntries(outEntries);
    }).catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : "Could not load this apartment.");
    });
    return () => { active = false; };
  }, [id, router]);

  if (error) return <main className="page-shell"><p className="notice notice-warning">{error}</p></main>;
  if (!apartment) return <main className="page-shell"><p>Loading apartment…</p></main>;

  const rooms = getRooms(apartment);
  const checklist = checklistFor(rooms);
  const doneIn = checklist.filter((r) => roomStatus(r, moveInEntries) === "done").length;
  const doneOut = checklist.filter((r) => roomStatus(r, moveOutEntries) === "done").length;
  const moveInLocked = Boolean(apartment.moveInLockedAt);
  const moveOutLocked = Boolean(apartment.moveOutLockedAt);
  const firstRoom = rooms[0]?.slug ?? "kitchen";

  return (
    <main className="page-shell overview-shell">
      <p className="section-kicker">APARTMENT FILE</p>
      <h1 className="page-title">{apartment.label}</h1>
      {apartment.address && <p className="subtle">{apartment.address}</p>}

      <section className="property-card">
        <div>
          <h2>Your property</h2>
          <p>{describeProperty(apartment)}</p>
        </div>
        <div className="property-actions">
          <a className="secondary-button" href={`/apartment/${id}/setup?step=details`}>Edit property</a>
          <a className="secondary-button" href={`/apartment/${id}/setup?step=rooms`}>Edit rooms</a>
        </div>
      </section>

      <div className="step-list">
        <section className="step-card">
          <div><span className="step-number">01</span><h2>Move-In</h2><p>{moveInLocked ? `Locked · ${apartment.moveInHash?.slice(0, 12) ?? "hash saved"}…` : `${doneIn} of ${rooms.length} rooms complete`}</p></div>
          <a className="primary-button" href={moveInLocked ? `/apartment/${id}/move_in/review` : `/apartment/${id}/move_in/${firstRoom}`}>{moveInLocked ? "Locked ✓" : moveInEntries.length ? "Continue Move-In" : "Start Move-In"}</a>
        </section>
        <section className={`step-card${!moveInLocked ? " step-disabled" : ""}`}>
          <div><span className="step-number">02</span><h2>Move-Out</h2><p>{moveOutLocked ? `Signed · ${apartment.moveOutHash?.slice(0, 12) ?? "hash saved"}…` : moveInLocked ? `${doneOut} of ${rooms.length} rooms complete` : "Available after Move-In is locked"}</p></div>
          <a className="primary-button" aria-disabled={!moveInLocked} tabIndex={moveInLocked ? 0 : -1} href={moveInLocked ? (moveOutLocked ? `/apartment/${id}/move_out/review` : `/apartment/${id}/move_out/${firstRoom}`) : undefined}>{moveOutLocked ? "Locked ✓" : moveOutEntries.length ? "Continue Move-Out" : "Start Move-Out"}</a>
        </section>
        <section className={`step-card${!moveOutLocked ? " step-disabled" : ""}`}>
          <div><span className="step-number">03</span><h2>Settlement</h2><p>{moveOutLocked ? "Review fair deductions and prepare a letter" : "Available after Move-Out is signed"}</p></div>
          <a className="secondary-button" aria-disabled={!moveOutLocked} tabIndex={moveOutLocked ? 0 : -1} href={moveOutLocked ? `/apartment/${id}/settlement` : undefined}>Open settlement</a>
        </section>
        <section className={`step-card${!moveOutLocked ? " step-disabled" : ""}`}>
          <div><span className="step-number">04</span><h2>Report</h2><p>{moveOutLocked ? "Handover protocol with evidence and hashes" : "Available after Move-Out is signed"}</p></div>
          <a className="secondary-button" aria-disabled={!moveOutLocked} tabIndex={moveOutLocked ? 0 : -1} href={moveOutLocked ? `/apartment/${id}/report` : undefined}>View report</a>
        </section>
      </div>
    </main>
  );
}
