"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { CodeChip } from "@/components/shell/CodeChip";
import { useAuthor } from "@/components/shell/useAuthor";
import { getApartment } from "@/lib/db/apartments";
import { getEntries } from "@/lib/db/inspections";
import { checklistFor, describeProperty, getRooms, isSetupDone, roomStatus } from "@/lib/engine/propertyLayout";
import { handoverStatus, primaryAuthor } from "@/lib/engine/roles";
import { setActiveApartmentId } from "@/lib/session/activeApartment";
import { roleHeaders } from "@/lib/session/role";
import type { Apartment, Entry } from "@/types/mietproof";

export function ApartmentOverview() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [apartment, setApartment] = useState<Apartment | null>(null);
  const [moveInEntries, setMoveInEntries] = useState<Entry[]>([]);
  const [moveOutEntries, setMoveOutEntries] = useState<Entry[]>([]);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const { role } = useAuthor(apartment);

  async function submitMoveOut() {
    if (!window.confirm("Submit your Move-Out photos? They will be hashed and locked.")) return;
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`/api/move-out/${id}`, { method: "POST", headers: roleHeaders() });
      const json = await res.json() as { submittedAt?: string; hash?: string; error?: string };
      if (!res.ok) throw new Error(json.error ?? "Could not submit Move-Out.");
      setApartment((a) => a ? { ...a, tenantMoveOutSubmittedAt: json.submittedAt ?? null, tenantMoveOutHash: json.hash ?? null } : a);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not submit Move-Out.");
    } finally {
      setSubmitting(false);
    }
  }

  useEffect(() => {
    let active = true;
    setActiveApartmentId(id);
    void getApartment(id).then(async (loaded) => {
      const by = primaryAuthor(loaded);
      const [inEntries, outEntries] = await Promise.all([getEntries(id, "move_in", by), getEntries(id, "move_out", by)]);
      if (!active) return;
      if (!isSetupDone(loaded) && inEntries.length === 0) { router.replace(`/apartment/${id}/setup`); return; }
      setApartment(loaded);
      setMoveInEntries(inEntries);
      setMoveOutEntries(outEntries);
    }).catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Could not load this apartment."); });
    return () => { active = false; };
  }, [id, router]);

  if (error && !apartment) return <main className="page-shell"><p className="notice notice-warning">{error}</p></main>;
  if (!apartment) return <main className="page-shell"><p className="subtle">Loading…</p></main>;

  const rooms = getRooms(apartment);
  const checklist = checklistFor(rooms);
  const doneIn = checklist.filter((r) => roomStatus(r, moveInEntries) === "done").length;
  const doneOut = checklist.filter((r) => roomStatus(r, moveOutEntries) === "done").length;
  const inLocked = Boolean(apartment.moveInLockedAt);
  const outLocked = Boolean(apartment.moveOutLockedAt);
  const status = handoverStatus(apartment);
  const shared = apartment.mode === "shared";
  const isLandlord = role === "landlord";

  const steps = [
    { n: "01", title: "Move-In", text: inLocked ? "Report locked ✓" : `${doneIn} of ${rooms.length} rooms complete`, href: `/apartment/${id}/move_in`, cta: inLocked ? "View" : moveInEntries.length ? "Continue" : "Start", on: true, primary: !inLocked },
    ...(shared ? [{ n: "02", title: "Shared report", text: apartment.tenantConfirmedAt ? "Tenant approved ✓" : apartment.mergedReport ? "Combined report ready" : inLocked ? "Waiting for the tenant" : "Available after Move-In is locked", href: `/apartment/${id}/shared`, cta: "Open", on: inLocked, primary: inLocked && !outLocked && !isLandlord }] : []),
    { n: shared ? "03" : "02", title: "Move-Out", text: outLocked ? "Signed ✓" : inLocked ? `${doneOut} of ${rooms.length} rooms complete` : "Available after Move-In is locked", href: `/apartment/${id}/move_out`, cta: outLocked ? "View" : "Start", on: inLocked, primary: inLocked && !outLocked && (isLandlord || !shared) },
    { n: shared ? "04" : "03", title: "Settlement & Report", text: outLocked ? "Fair deduction, letter and PDF" : "Available after Move-Out is signed", href: `/apartment/${id}/settlement`, cta: "Open", on: outLocked, primary: outLocked },
  ];

  return (
    <main className="page-shell overview-shell">
      <p className="section-kicker">{apartment.tenantLabel ? apartment.tenantLabel.toUpperCase() : "DASHBOARD"}</p>
      <h1 className="page-title">{apartment.label}{apartment.unitNumber ? ` · Top ${apartment.unitNumber}` : ""}</h1>
      <p className="subtle">Tenant: {apartment.tenantLabel ?? "Tenant"} · Landlord</p>
      <p><span className="badge"><span className={`dot ${status.tone}`} />{status.label}</span></p>
      {error && <p className="notice notice-warning" role="alert">{error}</p>}
      {shared && inLocked && (
        <section className="property-card">
          <div>
            <h2>Tenant Move-Out</h2>
            {apartment.tenantMoveOutSubmittedAt
              ? <p>Submitted {new Date(apartment.tenantMoveOutSubmittedAt).toLocaleString("de-AT")} · SHA-256 <code>{apartment.tenantMoveOutHash?.slice(0, 16)}…</code>{isLandlord && <><br />Photos you add now are stamped “Added after tenant Move-Out”.</>}</p>
              : <p>{isLandlord ? "Waiting for the tenant to submit their Move-Out photos." : "Upload at least one Move-Out photo per room, check the AI self-check, then submit."}</p>}
          </div>
          {!isLandlord && !apartment.tenantMoveOutSubmittedAt && <button className="primary-button" type="button" disabled={submitting} onClick={() => void submitMoveOut()}>{submitting ? "Submitting…" : "Submit Move-Out"}</button>}
        </section>
      )}

      {shared && isLandlord && apartment.inviteCode && (
        <section className="property-card">
          <div>
            <h2>Tenant invite code</h2>
            <p>Share this code. Your tenant enters it under Tenant → “I have a code”.</p>
          </div>
          <CodeChip code={apartment.inviteCode} big />
        </section>
      )}

      <section className="property-card">
        <div>
          <h2>Property</h2>
          <p>{describeProperty(apartment)}</p>
          {apartment.furniture.furnished !== null && <p>{apartment.furniture.furnished ? `Furnished${apartment.furniture.items.length ? `: ${apartment.furniture.items.join(", ")}` : ""}` : "Unfurnished"}</p>}
        </div>
        {(isLandlord || !shared) && (
          <div className="property-actions">
            <Link className="secondary-button" href={`/apartment/${id}/setup`}>Edit property</Link>
            <Link className="secondary-button" href={`/apartment/${id}/setup?step=rooms`}>Edit rooms</Link>
          </div>
        )}
      </section>

      <div className="step-list">
        {steps.map((s) => (
          <section key={s.title} className={`step-card${s.on ? "" : " step-disabled"}`}>
            <div><span className="step-number">{s.n}</span><h2>{s.title}</h2><p>{s.text}</p></div>
            <Link className={s.primary ? "primary-button" : "secondary-button"} aria-disabled={!s.on} tabIndex={s.on ? 0 : -1} href={s.on ? s.href : "#"}>{s.cta}</Link>
          </section>
        ))}
      </div>
    </main>
  );
}
