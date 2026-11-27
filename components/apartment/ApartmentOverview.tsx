"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { getApartment } from "@/lib/db/apartments";
import { getEntries } from "@/lib/db/inspections";
import type { Apartment, Entry } from "@/types/mietproof";

export function ApartmentOverview() {
  const { id } = useParams<{ id: string }>();
  const [apartment, setApartment] = useState<Apartment | null>(null);
  const [moveInEntries, setMoveInEntries] = useState<Entry[]>([]);
  const [moveOutEntries, setMoveOutEntries] = useState<Entry[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void Promise.all([getApartment(id), getEntries(id, "move_in"), getEntries(id, "move_out")]).then(([loaded, inEntries, outEntries]) => {
      if (!active) return;
      setApartment(loaded);
      setMoveInEntries(inEntries);
      setMoveOutEntries(outEntries);
    }).catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : "Could not load this apartment.");
    });
    return () => { active = false; };
  }, [id]);

  if (error) return <main className="page-shell"><p className="notice notice-warning">{error}</p></main>;
  if (!apartment) return <main className="page-shell"><p>Loading apartment…</p></main>;

  const moveInLocked = Boolean(apartment.moveInLockedAt);
  const moveOutLocked = Boolean(apartment.moveOutLockedAt);
  const moveInHref = `/apartment/${id}/move_in/${moveInEntries.length ? "kitchen" : "kitchen"}`;
  const moveOutHref = `/apartment/${id}/move_out/${moveOutEntries.length ? "kitchen" : "kitchen"}`;

  return (
    <main className="page-shell overview-shell">
      <p className="section-kicker">APARTMENT FILE</p>
      <h1 className="page-title">{apartment.label}</h1>
      <p className="subtle">{apartment.address ?? "Add the apartment address in your handover record."}</p>
      <div className="step-list">
        <section className="step-card">
          <div><span className="step-number">01</span><h2>Move-In</h2><p>{moveInLocked ? `Locked · ${apartment.moveInHash?.slice(0, 12) ?? "hash saved"}…` : `${moveInEntries.length} saved items`}</p></div>
          <a className="primary-button" href={moveInLocked ? `/apartment/${id}/move_in/review` : moveInHref}>{moveInLocked ? "Locked ✓" : moveInEntries.length ? "Continue Move-In" : "Start Move-In"}</a>
        </section>
        <section className={`step-card${!moveInLocked ? " step-disabled" : ""}`}>
          <div><span className="step-number">02</span><h2>Move-Out</h2><p>{moveOutLocked ? `Signed · ${apartment.moveOutHash?.slice(0, 12) ?? "hash saved"}…` : moveInLocked ? `${moveOutEntries.length} saved items` : "Available after Move-In is locked"}</p></div>
          <a className="primary-button" aria-disabled={!moveInLocked} tabIndex={moveInLocked ? 0 : -1} href={moveInLocked ? (moveOutLocked ? `/apartment/${id}/move_out/review` : moveOutHref) : undefined}>{moveOutLocked ? "Locked ✓" : moveOutEntries.length ? "Continue Move-Out" : "Start Move-Out"}</a>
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