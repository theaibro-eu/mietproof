"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { WalkthroughCapture } from "@/components/media/WalkthroughCapture";
import { useAuthor } from "@/components/shell/useAuthor";
import { getApartment } from "@/lib/db/apartments";
import { getEntries } from "@/lib/db/inspections";
import { checklistFor, getRooms, isSetupDone, itemLabel, roomStatus } from "@/lib/engine/propertyLayout";
import { entryWriteError } from "@/lib/engine/guards";
import { authorForRole } from "@/lib/engine/roles";
import { getRole, roleHeaders } from "@/lib/session/role";
import type { Apartment, Entry, Phase } from "@/types/mietproof";

export function PhaseHub() {
  const { id, phase: phaseParam } = useParams<{ id: string; phase: string }>();
  const router = useRouter();
  const phase: Phase | null = phaseParam === "move_in" || phaseParam === "move_out" ? phaseParam : null;
  const [apartment, setApartment] = useState<Apartment | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [tenantOut, setTenantOut] = useState<Entry[]>([]);
  const [addingOwn, setAddingOwn] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const { author, isPrimary } = useAuthor(apartment);

  useEffect(() => {
    if (!phase) return;
    let active = true;
    void getApartment(id).then(async (apt) => {
      if (!isSetupDone(apt)) { router.replace(`/apartment/${id}/setup`); return; }
      const role = getRole();
      const reviewTenant = phase === "move_out" && apt.mode === "shared" && role === "landlord";
      const [loaded, tenantLoaded] = await Promise.all([getEntries(id, phase, authorForRole(apt, role)), reviewTenant ? getEntries(id, "move_out", "tenant") : Promise.resolve([])]);
      if (!active) return;
      setApartment(apt);
      setEntries(loaded);
      setTenantOut(tenantLoaded);
    }).catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Could not load."); });
    return () => { active = false; };
  }, [id, phase, router, reloadKey]);
  const load = () => setReloadKey((k) => k + 1);

  async function confirmTenantReport() {
    if (!window.confirm("Accept the tenant’s Move-Out report as final? Move-Out will be locked for both of you.")) return;
    setConfirming(true);
    setError("");
    try {
      const res = await fetch(`/api/move-out/${id}/confirm`, { method: "POST", headers: roleHeaders() });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not confirm.");
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not confirm.");
    } finally {
      setConfirming(false);
    }
  }

  if (!phase) return <main className="page-shell"><p className="notice notice-warning">Unknown phase.</p></main>;
  if (error && !apartment) return <main className="page-shell"><p className="notice notice-warning">{error}</p></main>;
  if (!apartment) return <main className="page-shell"><p className="subtle">Loading…</p></main>;

  const rooms = getRooms(apartment);
  const checklist = checklistFor(rooms);
  const done = checklist.filter((r) => roomStatus(r, entries) === "done").length;
  const blocked = entryWriteError(apartment, phase, author);
  const locked = Boolean(blocked) || (isPrimary && (phase === "move_in" ? apartment.moveInLockedAt : apartment.moveOutLockedAt));
  const title = phase === "move_in" ? "Move-In" : "Move-Out";
  const waiting = phase === "move_out" && !apartment.moveInLockedAt;
  const firstOpen = checklist.find((r) => roomStatus(r, entries) !== "done")?.slug ?? checklist[0]?.slug;
  const landlordSharedOut = phase === "move_out" && apartment.mode === "shared" && author === "landlord";

  if (landlordSharedOut && !apartment.moveOutLockedAt) {
    const submitted = Boolean(apartment.tenantMoveOutSubmittedAt);
    return (
      <main className="page-shell">
        <p className="section-kicker">LANDLORD · MOVE-OUT</p>
        <h1 className="page-title">Move-Out</h1>
        {error && <p className="notice notice-warning" role="alert">{error}</p>}
        {waiting ? (
          <p className="notice notice-warning">Move-Out opens once the Move-In report is locked.</p>
        ) : !submitted ? (
          <p className="notice notice-warning" role="status">Waiting for the tenant’s Move-Out report. You can review it here once the tenant submits it.</p>
        ) : (
          <>
            <p className="subtle">The tenant submitted their Move-Out report on {new Date(apartment.tenantMoveOutSubmittedAt as string).toLocaleString("de-AT")} · SHA-256 <code>{apartment.tenantMoveOutHash?.slice(0, 16)}…</code></p>
            <div className="nav-row">
              <button className="primary-button" type="button" disabled={confirming} onClick={() => void confirmTenantReport()}>{confirming ? "Confirming…" : "✓ Confirm tenant’s Move-Out report"}</button>
              <button className="secondary-button" type="button" aria-expanded={addingOwn} onClick={() => setAddingOwn((v) => !v)}>+ Add my own photos or video</button>
            </div>
            {addingOwn && (
              <>
                <p className="notice">Your photos are compared with the Move-In report and stamped “Added after tenant Move-Out”.</p>
                <WalkthroughCapture apartmentId={id} phase={phase} author={author} rooms={rooms} onSaved={load} />
                <section className="room-summary">
                  <h2 style={{ margin: "8px 0" }}>My photos by room</h2>
                  {checklist.map((room) => {
                    const photos = entries.filter((e) => e.room === room.slug).reduce((n, e) => n + e.photoUrls.length, 0);
                    return <Link key={room.slug} className={`summary-row ${roomStatus(room, entries)}`} href={`/apartment/${id}/move_out/${room.slug}`}><span>{room.title}</span><span className="subtle">{photos} photo{photos === 1 ? "" : "s"} ›</span></Link>;
                  })}
                </section>
                {entries.length > 0 && <Link className="primary-button" href={`/apartment/${id}/move_out/review`}>Review my findings &amp; finish</Link>}
              </>
            )}
            <h2>Tenant’s Move-Out report (read-only)</h2>
            <div className="row-list">
              {checklist.map((room) => {
                const roomEntries = tenantOut.filter((e) => e.room === room.slug && e.photoUrls.length > 0);
                return (
                  <article key={room.slug} className="merge-row">
                    <strong>{room.title}</strong>
                    {roomEntries.length === 0 ? <p className="subtle" style={{ margin: 0 }}>No photos.</p> : (
                      <ul className="gallery-grid">
                        {roomEntries.flatMap((e) => e.photoUrls.map((url, i) => (
                          <li key={`${e.itemKey}-${i}`}>
                            <a href={url} target="_blank" rel="noopener noreferrer"><img src={url} alt={itemLabel(rooms, room.slug, e.itemKey)} /></a>
                            <span className="subtle" style={{ fontSize: 14 }}>{room.items.find((x) => x.key === e.itemKey)?.label ?? e.itemKey}</span>
                          </li>
                        )))}
                      </ul>
                    )}
                  </article>
                );
              })}
            </div>
          </>
        )}
      </main>
    );
  }

  return (
    <main className="page-shell">
      <p className="section-kicker">{isPrimary ? (apartment.mode === "independent" ? "MY REPORT" : "LANDLORD REPORT") : "REPORT 2 · TENANT"}</p>
      <h1 className="page-title">{title}</h1>
      <p className="subtle">{done} of {rooms.length} rooms complete{apartment.unitNumber ? ` · Top ${apartment.unitNumber}` : ""}</p>
      {!isPrimary && !locked && <p className="notice">Optional: add your own photos where you disagree or something was missed. Your landlord’s report stays unchanged.</p>}

      {waiting ? (
        <p className="notice notice-warning">Move-Out opens once the Move-In report is locked.</p>
      ) : locked ? (
        <p className="notice">{blocked ?? "This report is locked."} {isPrimary && <Link className="text-link" href={`/apartment/${id}/${phase}/review`}>View it</Link>}</p>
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
