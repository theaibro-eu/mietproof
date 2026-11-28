"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { CodeChip } from "@/components/shell/CodeChip";
import { useAuthor } from "@/components/shell/useAuthor";
import { confirmAsTenant, getApartment } from "@/lib/db/apartments";
import { getEntries } from "@/lib/db/inspections";
import { checklistFor, getRooms, itemLabel } from "@/lib/engine/propertyLayout";
import { setActiveApartmentId } from "@/lib/session/activeApartment";
import type { Apartment, Entry, MergedReport, MergeStatus } from "@/types/mietproof";

const STATUS: Record<MergeStatus, { label: string; tone: string }> = {
  agreed: { label: "Agreed", tone: "ok" },
  discrepancy: { label: "Different", tone: "err" },
  landlord_only: { label: "Landlord only", tone: "warn" },
  tenant_only: { label: "Tenant only", tone: "warn" },
};

export function SharedWorkspace() {
  const { id } = useParams<{ id: string }>();
  const [apartment, setApartment] = useState<Apartment | null>(null);
  const [landlord, setLandlord] = useState<Entry[]>([]);
  const [tenant, setTenant] = useState<Entry[]>([]);
  const [merged, setMerged] = useState<MergedReport | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const { role } = useAuthor(apartment);

  useEffect(() => {
    let active = true;
    setActiveApartmentId(id);
    void Promise.all([getApartment(id), getEntries(id, "move_in", "landlord"), getEntries(id, "move_in", "tenant")]).then(([apt, l, t]) => {
      if (!active) return;
      setApartment(apt);
      setLandlord(l);
      setTenant(t);
      setMerged(apt.mergedReport);
    }).catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Could not load."); });
    return () => { active = false; };
  }, [id, reloadKey]);

  async function confirm() {
    setBusy("confirm");
    try { await confirmAsTenant(id); setReloadKey((k) => k + 1); } catch (e) { setError(e instanceof Error ? e.message : "Could not confirm."); } finally { setBusy(""); }
  }

  async function merge() {
    setBusy("merge");
    setError("");
    try {
      const res = await fetch("/api/ai/merge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ apartmentId: id }) });
      const data = (await res.json()) as MergedReport & { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not merge.");
      setMerged(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not merge.");
    } finally {
      setBusy("");
    }
  }

  if (error && !apartment) return <main className="page-shell"><p className="notice notice-warning">{error}</p></main>;
  if (!apartment) return <main className="page-shell"><p className="subtle">Loading…</p></main>;

  const rooms = getRooms(apartment);
  const checklist = checklistFor(rooms);
  const tenantPhotos = tenant.reduce((n, e) => n + e.photoUrls.length, 0);
  const ready = Boolean(apartment.moveInLockedAt);
  const isTenant = role === "tenant";

  return (
    <main className="page-shell">
      <p className="section-kicker">SHARED HANDOVER{apartment.tenantLabel ? ` · ${apartment.tenantLabel.toUpperCase()}` : ""}</p>
      {apartment.moveInLockedAt && <p className="subtle">Tenant: {apartment.tenantLabel ?? "Tenant"} · Landlord: {apartment.landlordName ?? "Landlord"}</p>}
      <h1 className="page-title">Move-In report</h1>
      <p className="subtle">{apartment.label}{apartment.unitNumber ? ` · Top ${apartment.unitNumber}` : ""}{apartment.roomNumber ? ` · Room ${apartment.roomNumber}` : ""}{apartment.address ? ` · ${apartment.address}` : ""}</p>
      {error && <p className="notice notice-warning" role="alert">{error}</p>}

      {!isTenant && apartment.inviteCode && (
        <section className="property-card">
          <div><h2>Invite code for your tenant</h2><p>{apartment.tenantConfirmedAt ? `Tenant confirmed on ${new Date(apartment.tenantConfirmedAt).toLocaleString("de-AT")}.` : "The tenant has not confirmed yet."}</p></div>
          <CodeChip code={apartment.inviteCode} big />
        </section>
      )}

      {!ready ? (
        <p className="notice notice-warning">{isTenant ? "Your landlord is still preparing the Move-In report. Please check again later." : "Lock your Move-In report to share it with the tenant."}{!isTenant && <> <Link className="text-link" href={`/apartment/${id}/move_in`}>Go to Move-In</Link></>}</p>
      ) : (
        <>
          {isTenant && (
            <section className="ai-panel">
              {apartment.tenantConfirmedAt ? (
                <p className="notice">You confirmed this report on {new Date(apartment.tenantConfirmedAt).toLocaleString("de-AT")}.</p>
              ) : (
                <>
                  <h2>Does this match what you see?</h2>
                  <p className="subtle">Adding photos is optional. If something is missing or wrong, add your own photos or video.</p>
                  <button className="primary-button full-width" type="button" disabled={busy === "confirm"} onClick={() => void confirm()}>{busy === "confirm" ? "Confirming…" : "✓ Everything is correct – confirm"}</button>
                </>
              )}
              <Link className="secondary-button full-width" href={`/apartment/${id}/move_in`}>+ Add my own photos or video</Link>
            </section>
          )}

          {tenantPhotos > 0 && (
            <section className="ai-panel">
              <h2>Combined report</h2>
              <p className="subtle">The tenant added {tenantPhotos} photo{tenantPhotos === 1 ? "" : "s"} (Report 2). The AI merges both reports and highlights any differences.</p>
              <button className="primary-button full-width" type="button" disabled={busy === "merge"} onClick={() => void merge()}>
                {busy === "merge" ? <><span className="spinner" /> Comparing both reports…</> : merged ? "Update combined report" : "Create combined report"}
              </button>
              {merged && (
                <>
                  <p><strong>{merged.summary}</strong></p>
                  <p className="subtle">
                    {(["agreed", "discrepancy", "landlord_only", "tenant_only"] as MergeStatus[]).map((s) => `${merged.items.filter((i) => i.status === s).length} ${STATUS[s].label.toLowerCase()}`).join(" · ")}
                  </p>
                  <div className="row-list" style={{ marginTop: 0 }}>
                    {[...merged.items].sort((a, b) => Number(b.status === "discrepancy") - Number(a.status === "discrepancy")).map((item) => (
                      <article key={`${item.room}/${item.itemKey}`} className="merge-row">
                        <strong><span className={`dot ${STATUS[item.status].tone}`} />{itemLabel(rooms, item.room, item.itemKey)} · {STATUS[item.status].label}</strong>
                        <div className="merge-cols">
                          <div><small>Landlord (Report 1)</small>{item.landlordView}</div>
                          <div><small>Tenant (Report 2)</small>{item.tenantView}</div>
                        </div>
                        {item.note && <p className="subtle" style={{ margin: 0 }}>{item.note}</p>}
                      </article>
                    ))}
                  </div>
                  <details className="details-toggle">
                    <summary>Details</summary>
                    <p className="subtle">Generated {new Date(merged.generatedAt).toLocaleString("de-AT")} · {merged.aiUsed ? "AI comparison" : "automatic comparison (AI unavailable)"}</p>
                  </details>
                </>
              )}
            </section>
          )}

          <h2>Landlord’s report</h2>
          <div className="row-list">
            {checklist.map((room) => {
              const roomEntries = landlord.filter((e) => e.room === room.slug && e.photoUrls.length > 0);
              const tenantCount = tenant.filter((e) => e.room === room.slug).reduce((n, e) => n + e.photoUrls.length, 0);
              return (
                <article key={room.slug} className="merge-row">
                  <strong>{room.title}{tenantCount > 0 && <span className="badge" style={{ marginLeft: 8 }}>+{tenantCount} from tenant</span>}</strong>
                  {roomEntries.length === 0 ? <p className="subtle" style={{ margin: 0 }}>No photos.</p> : (
                    <ul className="gallery-grid">
                      {roomEntries.flatMap((e) => e.photoUrls.slice(0, 2).map((url, i) => (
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
