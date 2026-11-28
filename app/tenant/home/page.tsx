"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { createApartment, listApartments, listByOwner } from "@/lib/db/apartments";
import { describeProperty } from "@/lib/engine/propertyLayout";
import { handoverStatus } from "@/lib/engine/roles";
import { setActiveApartmentId } from "@/lib/session/activeApartment";
import { getTenantUser, setTenantUser, subscribeSession } from "@/lib/session/tenantUser";
import { forgetDeviceSession, getDeviceSession, type DeviceTenancy } from "@/lib/session/deviceSession";
import { clearActiveApartment } from "@/lib/session/activeApartment";
import { setRole } from "@/lib/session/role";
import type { Apartment } from "@/types/mietproof";

export default function TenantHome() {
  const router = useRouter();
  const user = useSyncExternalStore(subscribeSession, getTenantUser, () => null);
  const [apartments, setApartments] = useState<Apartment[] | null>(null);
  const [tenancies, setTenancies] = useState<DeviceTenancy[]>([]);
  const [sharedApartments, setSharedApartments] = useState<Apartment[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const update = () => setTenancies(getDeviceSession()?.tenancies ?? []);
    update();
    return subscribeSession(update);
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    void listByOwner(user).then((list) => { if (active) setApartments(list); })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Could not load your reports."); });
    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    const ids = tenancies.map((tenancy) => tenancy.tenancyId);
    if (ids.length === 0) { setSharedApartments([]); return; }
    let active = true;
    void listApartments(ids).then((list) => { if (active) setSharedApartments(list); })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Could not load your rentals."); });
    return () => { active = false; };
  }, [tenancies]);

  if (!user && tenancies.length === 0) {
    return (
      <main className="page-shell wizard-shell">
        <section className="wizard-panel"><h1>Tenant portal</h1><p className="subtle">Open a rental with your landlord’s access code or continue to your independent reports.</p><Link className="primary-button full-width" href="/tenant/join">Open my rental</Link><Link className="secondary-button full-width" href="/tenant/independent">Independent tenant sign in</Link></section>
      </main>
    );
  }

  async function add() {
    setBusy(true);
    try {
      const apt = await createApartment({ mode: "independent", ownerUsername: user });
      setActiveApartmentId(apt.id);
      router.push(`/apartment/${apt.id}/setup`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the report.");
      setBusy(false);
    }
  }

  return (
    <main className="page-shell">
      <div className="list-head">
        <div>
          <p className="section-kicker">TENANT PORTAL</p>
          <h1 className="page-title">My rentals and reports</h1>
          <p className="subtle">Your own timestamped records, independent of your landlord.</p>
        </div>
        <button className="primary-button" type="button" disabled={busy} onClick={() => void add()}>{busy ? "Creating…" : "+ Document an apartment"}</button>
      </div>
      {error && <p className="notice notice-warning" role="alert">{error}</p>}
      {sharedApartments.length > 0 && <>
        <h2>Rentals shared by your landlord</h2>
        <div className="row-list">
          {sharedApartments.map((apt) => {
            const status = handoverStatus(apt);
            return <article key={apt.id} className="row-card">
              <Link className="row-title" href={`/apartment/${apt.id}/shared`} onClick={() => { setActiveApartmentId(apt.id); setRole("tenant"); }}>
                <strong>{apt.label}{apt.unitNumber ? ` · Top ${apt.unitNumber}` : ""}</strong>
                <span>Tenant: {apt.tenantLabel ?? "Tenant"} · Landlord: {apt.landlordName ?? "Landlord"}</span>
              </Link>
              <div className="row-side"><span className="badge"><span className={`dot ${status.tone}`} />{status.label}</span></div>
            </article>;
          })}
        </div>
      </>}
      {user && <h2>My independent reports</h2>}
      {apartments?.length === 0 && <section className="wizard-panel" style={{ marginTop: 24 }}><h2 style={{ marginTop: 0 }}>No reports yet</h2><p className="subtle">Start by documenting the apartment you are moving into.</p></section>}
      <div className="row-list">
        {apartments?.map((apt) => {
          const status = handoverStatus(apt);
          return (
            <article key={apt.id} className="row-card">
              <Link className="row-title" href={`/apartment/${apt.id}`} onClick={() => setActiveApartmentId(apt.id)}>
                <strong>{apt.label}{apt.unitNumber ? ` · Top ${apt.unitNumber}` : ""}</strong>
                <span>{apt.propertyType ? describeProperty(apt).split(" · ")[0] : "Not set up yet"} · created {new Date(apt.createdAt).toLocaleDateString("de-AT")}</span>
              </Link>
              <div className="row-side"><span className="badge"><span className={`dot ${status.tone}`} />{status.label}</span></div>
            </article>
          );
        })}
      </div>
      <button className="text-button" type="button" style={{ marginTop: 24 }} onClick={() => { setTenantUser(null); forgetDeviceSession(); clearActiveApartment(); router.push("/"); }}>Log out of this device</button>
    </main>
  );
}
