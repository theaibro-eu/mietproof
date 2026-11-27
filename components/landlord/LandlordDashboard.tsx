"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { CodeChip } from "@/components/shell/CodeChip";
import { createApartment, listApartments } from "@/lib/db/apartments";
import { describeProperty } from "@/lib/engine/propertyLayout";
import { handoverStatus } from "@/lib/engine/roles";
import { addLandlordApartment, getLandlordApartmentIds, subscribeSession } from "@/lib/session/landlordApartments";
import { setActiveApartmentId } from "@/lib/session/activeApartment";
import { setRole } from "@/lib/session/role";
import type { Apartment } from "@/types/mietproof";

const EMPTY: string[] = [];
let cachedRaw = "";
let cachedIds: string[] = EMPTY;
function idsSnapshot(): string[] {
  const ids = getLandlordApartmentIds();
  const raw = ids.join(",");
  if (raw !== cachedRaw) { cachedRaw = raw; cachedIds = ids; }
  return cachedIds;
}

export function LandlordDashboard() {
  const router = useRouter();
  const ids = useSyncExternalStore(subscribeSession, idsSnapshot, () => EMPTY);
  const [apartments, setApartments] = useState<Apartment[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setRole("landlord");
    let active = true;
    void listApartments(ids).then((list) => { if (active) setApartments(list); })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Could not load your tenants."); });
    return () => { active = false; };
  }, [ids]);

  async function addTenant() {
    setBusy(true);
    setError("");
    try {
      const apartment = await createApartment({ mode: "shared", tenantLabel: `Tenant ${ids.length + 1}`, withInviteCode: true });
      addLandlordApartment(apartment.id);
      setActiveApartmentId(apartment.id);
      router.push(`/apartment/${apartment.id}/setup`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add a tenant.");
      setBusy(false);
    }
  }

  return (
    <main className="page-shell">
      <div className="list-head">
        <div>
          <p className="section-kicker">LANDLORD</p>
          <h1 className="page-title">Tenants</h1>
          <p className="subtle">Each tenant gets a unique code to join the shared handover.</p>
        </div>
        <button className="primary-button" type="button" disabled={busy} onClick={() => void addTenant()}>{busy ? "Creating…" : "+ Add New Tenant / Property"}</button>
      </div>
      {error && <p className="notice notice-warning" role="alert">{error}</p>}
      {apartments === null && !error && <p className="subtle">Loading…</p>}
      {apartments?.length === 0 && (
        <section className="wizard-panel" style={{ marginTop: 24 }}>
          <h2 style={{ marginTop: 0 }}>No tenants yet</h2>
          <p className="subtle">Add your first tenant or property. You’ll set it up in a few taps and get an invite code to share.</p>
        </section>
      )}
      <div className="row-list">
        {apartments?.map((apt, index) => {
          const status = handoverStatus(apt);
          return (
            <article key={apt.id} className="row-card">
              <Link className="row-title" href={`/apartment/${apt.id}`} onClick={() => setActiveApartmentId(apt.id)}>
                <strong>{apt.tenantLabel ?? `Tenant ${index + 1}`}</strong>
                <span>{apt.propertyType ? describeProperty(apt).split(" · ")[0] : "Not set up yet"}{apt.unitNumber ? ` · Top ${apt.unitNumber}` : ""}{apt.roomNumber ? ` · Room ${apt.roomNumber}` : ""}</span>
              </Link>
              <div className="row-side">
                <span className="badge"><span className={`dot ${status.tone}`} />{status.label}</span>
                {apt.inviteCode && <CodeChip code={apt.inviteCode} />}
              </div>
            </article>
          );
        })}
      </div>
    </main>
  );
}
