"use client";

import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { setActiveApartmentId, getActiveApartmentId } from "@/lib/session/activeApartment";
import { setRole, subscribeSession } from "@/lib/session/role";
import { createApartment } from "@/lib/db/apartments";
import type { Role } from "@/types/mietproof";

export function HomeScreen() {
  const router = useRouter();
  const activeId = useSyncExternalStore(subscribeSession, getActiveApartmentId, () => null);
  const [busyRole, setBusyRole] = useState<Role | null>(null);
  const [message, setMessage] = useState("");

  async function startAs(role: Role) {
    setBusyRole(role);
    setMessage("");
    try {
      const apartment = await createApartment();
      setRole(role);
      setActiveApartmentId(apartment.id);
      router.push(`/apartment/${apartment.id}/setup`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not create an apartment. Check your connection and try again.");
      setBusyRole(null);
    }
  }

  function openDemo() {
    const demoId = process.env.NEXT_PUBLIC_DEMO_APARTMENT_ID;
    if (!demoId) {
      setMessage("The demo apartment is not configured yet.");
      return;
    }
    setRole("tenant");
    setActiveApartmentId(demoId);
    router.push(`/apartment/${demoId}`);
  }

  return (
    <main className="home-shell">
      <section className="home-copy">
        <p className="section-kicker">AUSTRIAN APARTMENT HANDOVER</p>
        <h1>Fair deposit settlement in Austria, documented in minutes.</h1>
        <p className="home-promise">A clear record of what was there, what changed, and what is fair.</p>
        <div className="role-actions">
          <button className="primary-button full-width" type="button" disabled={busyRole !== null} onClick={() => void startAs("tenant")}>
            {busyRole === "tenant" ? "Starting…" : "I’m the tenant"}
          </button>
          <button className="secondary-button full-width" type="button" disabled={busyRole !== null} onClick={() => void startAs("landlord")}>
            {busyRole === "landlord" ? "Starting…" : "I’m the landlord"}
          </button>
        </div>
        <div className="home-links">
          <button className="text-button" type="button" onClick={openDemo}>Open demo flat (Klagenfurt)</button>
          {activeId && <button className="text-button" type="button" onClick={() => router.push(`/apartment/${activeId}`)}>Continue my apartment</button>}
        </div>
        {message && <p className="notice notice-warning" role="alert">{message}</p>}
      </section>
      <aside className="home-record" aria-label="Handover record preview">
        <div className="record-topline"><span>HANDOVER RECORD</span><span>AT / 01</span></div>
        <div className="record-illustration" aria-hidden="true">
          <div className="room room-main"><span className="room-window" /><span className="room-door" /></div>
          <div className="room room-side"><span className="room-window" /></div>
          <div className="room room-bottom"><span className="room-door" /></div>
          <span className="record-dot" />
        </div>
        <div className="record-caption"><span>Move-In / Move-Out</span><strong>Evidence, compared fairly.</strong></div>
        <div className="record-rule" />
        <p className="record-hash">SHA-256 · Changes detectable after signing</p>
      </aside>
    </main>
  );
}