"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { WalkthroughCapture } from "@/components/media/WalkthroughCapture";
import { useAuthor } from "@/components/shell/useAuthor";
import { getApartment } from "@/lib/db/apartments";
import { getEntries } from "@/lib/db/inspections";
import { checklistFor, getRooms, isSetupDone, roomStatus } from "@/lib/engine/propertyLayout";
import { authorForRole } from "@/lib/engine/roles";
import { getRole } from "@/lib/session/role";
import type { Apartment, Entry, Phase } from "@/types/mietproof";

export function PhaseHub() {
  const { id, phase: phaseParam } = useParams<{ id: string; phase: string }>();
  const router = useRouter();
  const phase: Phase | null = phaseParam === "move_in" || phaseParam === "move_out" ? phaseParam : null;
  const [apartment, setApartment] = useState<Apartment | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const { author, isPrimary } = useAuthor(apartment);

  useEffect(() => {
    if (!phase) return;
    let active = true;
    void getApartment(id).then(async (apt) => {
      if (!isSetupDone(apt)) { router.replace(`/apartment/${id}/setup`); return; }
      const loaded = await getEntries(id, phase, authorForRole(apt, getRole()));
      if (!active) return;
      setApartment(apt);
      setEntries(loaded);
    }).catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Could not load."); });
    return () => { active = false; };
  }, [id, phase, router, reloadKey]);
  const load = () => setReloadKey((k) => k + 1);

  if (!phase) return <main className="page-shell"><p className="notice notice-warning">Unknown phase.</p></main>;
  if (error) return <main className="page-shell"><p className="notice notice-warning">{error}</p></main>;
  if (!apartment) return <main className="page-shell"><p className="subtle">Loading…</p></main>;

  const rooms = getRooms(apartment);
  const checklist = checklistFor(rooms);
  const done = checklist.filter((r) => roomStatus(r, entries) === "done").length;
  const locked = isPrimary && (phase === "move_in" ? apartment.moveInLockedAt : apartment.moveOutLockedAt);
  const title = phase === "move_in" ? "Move-In" : "Move-Out";
  const waiting = phase === "move_out" && !apartment.moveInLockedAt;
  const firstOpen = checklist.find((r) => roomStatus(r, entries) !== "done")?.slug ?? checklist[0]?.slug;

  return (
    <main className="page-shell">
      <p className="section-kicker">{isPrimary ? (apartment.mode === "independent" ? "MY REPORT" : "LANDLORD REPORT") : "REPORT 2 · TENANT"}</p>
      <h1 className="page-title">{title}</h1>
      <p className="subtle">{done} of {rooms.length} rooms complete{apartment.unitNumber ? ` · Top ${apartment.unitNumber}` : ""}</p>
      {!isPrimary && <p className="notice">Optional: add your own photos where you disagree or something was missed. Your landlord’s report stays unchanged.</p>}

      {waiting ? (
        <p className="notice notice-warning">Move-Out opens once the Move-In report is locked.</p>
      ) : locked ? (
        <p className="notice">This report is locked. <Link className="text-link" href={`/apartment/${id}/${phase}/review`}>View it</Link></p>
      ) : (
        <WalkthroughCapture apartmentId={id} phase={phase} author={author} rooms={rooms} onSaved={load} />
      )}

      <section className="room-summary">
        <h2 style={{ margin: "8px 0" }}>Rooms</h2>
        {checklist.map((room) => {
          const status = roomStatus(room, entries);
          const photos = entries.filter((e) => e.room === room.slug).reduce((n, e) => n + e.photoUrls.length, 0);
          return (
            <Link key={room.slug} className={`summary-row ${status}`} href={`/apartment/${id}/${phase}/${room.slug}`}>
              <span>{room.title}</span>
              <span className="subtle">{photos} photo{photos === 1 ? "" : "s"} ›</span>
            </Link>
          );
        })}
      </section>

      {!waiting && (
        <div className="nav-row">
          {firstOpen && !locked && <Link className="secondary-button" href={`/apartment/${id}/${phase}/${firstOpen}`}>Go room by room</Link>}
          {isPrimary ? (
            <Link className="primary-button" href={`/apartment/${id}/${phase}/review`}>{locked ? "View report" : "Review & finish"}</Link>
          ) : (
            <Link className="primary-button" href={`/apartment/${id}/shared`}>Back to shared report</Link>
          )}
        </div>
      )}
    </main>
  );
}
