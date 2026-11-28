"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { CodeChip } from "@/components/shell/CodeChip";
import { PdfDownloadLoader } from "@/components/pdf/PdfDownloadLoader";
import { publishCombinedReport, useCombinedReport } from "@/components/shell/combinedReport";
import { useAuthor } from "@/components/shell/useAuthor";
import { getApartment } from "@/lib/db/apartments";
import { getEntries } from "@/lib/db/inspections";
import { formatCounts, normalizeStoredReport } from "@/lib/engine/mergeRules";
import { checklistFor, getRooms, itemLabel } from "@/lib/engine/propertyLayout";
import { setActiveApartmentId } from "@/lib/session/activeApartment";
import { roleHeaders } from "@/lib/session/role";
import type { Apartment, Entry, MergedReport, MergeStatus } from "@/types/mietproof";

const STATUS: Record<MergeStatus, { label: string; tone: string }> = {
  agreed: { label: "Agreed", tone: "ok" },
  different: { label: "Different", tone: "err" },
  landlord_only: { label: "Landlord only", tone: "warn" },
  tenant_only: { label: "Tenant only", tone: "warn" },
};

export function SharedWorkspace() {
  const { id } = useParams<{ id: string }>();
  const [apartment, setApartment] = useState<Apartment | null>(null);
  const [landlord, setLandlord] = useState<Entry[]>([]);
  const [tenant, setTenant] = useState<Entry[]>([]);
  const [merged, setMerged] = useState<MergedReport | null>(null);
  const live = useCombinedReport();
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
      setMerged(normalizeStoredReport(apt.mergedReport));
    }).catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Could not load."); });
    return () => { active = false; };
  }, [id, reloadKey]);

  async function confirm() {
    if (!window.confirm("Approve the landlord’s Move-In report as final? You cannot add your own Move-In photos afterwards.")) return;
    setBusy("confirm");
    setError("");
    try {
      const res = await fetch(`/api/move-in/${id}/approve`, { method: "POST", headers: roleHeaders() });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not approve.");
      setReloadKey((k) => k + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not approve.");
    } finally {
      setBusy("");
    }
  }

  async function merge() {
    setBusy("merge");
    setError("");
    try {
      const res = await fetch("/api/ai/merge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ apartmentId: id }) });
      const data = (await res.json()) as MergedReport & { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not merge.");
      setMerged(normalizeStoredReport(data));
      publishCombinedReport(data);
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
  const report = live.apartmentId === id && live.report ? live.report : merged;
  const updating = busy === "merge" || (live.apartmentId === id && live.updating);
  const counts = report?.counts;
  const approved = Boolean(apartment.tenantConfirmedAt);

  return (
    <main className="page-shell">
      <p className="section-kicker">SHARED HANDOVER{apartment.tenantLabel ? ` · ${apartment.tenantLabel.toUpperCase()}` : ""}</p>
      {apartment.moveInLockedAt && <p className="subtle">Tenant: {apartment.tenantLabel ?? "Tenant"} · Landlord</p>}
      <div className="page-header-row">
        <h1 className="page-title">Move-In report</h1>
        {ready && <PdfDownloadLoader apartmentId={id} scope="shared" compact />}
      </div>
      <p className="subtle">{apartment.label}{apartment.unitNumber ? ` · Top ${apartment.unitNumber}` : ""}{apartment.roomNumber ? ` · Room ${apartment.roomNumber}` : ""}{apartment.address ? ` · ${apartment.address}` : ""}</p>
      {error && <p className="notice notice-warning" role="alert">{error}</p>}

      {!isTenant && apartment.inviteCode && (
        <section className="property-card">
          <div><h2>Invite code for your tenant</h2><p>{apartment.tenantConfirmedAt ? `The tenant approved your Move-In report on ${new Date(apartment.tenantConfirmedAt).toLocaleString("de-AT")}. It is now the final Move-In record.` : "The tenant has not approved yet."}</p></div>
          <CodeChip code={apartment.inviteCode} big />
        </section>
      )}

      {!ready ? (
        <p className="notice notice-warning">{isTenant ? "Your landlord is still preparing the Move-In report. Please check again later." : "Lock your Move-In report to share it with the tenant."}{!isTenant && <> <Link className="text-link" href={`/apartment/${id}/move_in`}>Go to Move-In</Link></>}</p>
      ) : (
        <>
          {isTenant && (
            <section className="ai-panel">
              {approved ? (
                <p className="notice notice-success" role="status">You have approved the landlord’s Move-In report{apartment.tenantConfirmedAt ? ` (${new Date(apartment.tenantConfirmedAt).toLocaleString("de-AT")})` : ""}. It is the final Move-In record, so Move-In photos can no longer be added.</p>
              ) : (
                <>
                  <h2>Does this match what you see?</h2>
                  <p className="subtle">Adding photos is optional. If something is missing or wrong, add your own photos or video.</p>
                  <button className="primary-button full-width" type="button" disabled={busy === "confirm"} onClick={() => void confirm()}>{busy === "confirm" ? "Approving…" : "✓ Everything is correct – approve"}</button>
                  <Link className="secondary-button full-width" href={`/apartment/${id}/move_in`}>+ Add my own photos or video</Link>
                </>
              )}
            </section>
          )}

          {!isTenant && approved && <p className="notice notice-success" role="status">The tenant approved your Move-In report. It is the final Move-In record.</p>}

          {tenantPhotos > 0 && !approved && (
            <section className="ai-panel">
              <h2>Combined report</h2>
              <p className="subtle">The tenant added {tenantPhotos} photo{tenantPhotos === 1 ? "" : "s"} (Report 2). The combined report updates automatically when either of you adds or deletes a photo.</p>
              {updating && <p className="save-status" role="status"><span className="spinner" /> Updating…</p>}
              {!updating && live.apartmentId === id && live.stale && <p className="save-status" role="status">Changes detected – updating shortly…</p>}
              <button className="secondary-button full-width" type="button" disabled={updating} onClick={() => void merge()}>
                {report ? "Update now" : "Create combined report"}
              </button>
              {report && (
                <>
                  {report.needsManualReview && <p className="notice notice-warning">Needs manual review – the AI comparison was unavailable or invalid. Statuses below come from the automatic rules.</p>}
                  <p><strong>{report.summary}</strong></p>
                  {counts && <p className="subtle merge-counts">{formatCounts(counts)}</p>}
                  <div className="row-list" style={{ marginTop: 0 }}>
                    {[...report.items].sort((a, b) => Number(b.status === "different") - Number(a.status === "different")).map((item) => (
                      <article key={`${item.room}/${item.itemKey}`} className="merge-row">
                        <strong><span className={`dot ${STATUS[item.status].tone}`} />{itemLabel(rooms, item.room, item.itemKey)} · {STATUS[item.status].label}</strong>
                        <div className="merge-cols">
                          <div><small>Landlord (Report 1)</small>{item.landlordView}</div>
                          <div><small>Tenant (Report 2)</small>{item.tenantView}</div>
                        </div>
                        {item.damages.length > 0 && (
                          <ul className="merge-damages">
                            {item.damages.map((d, i) => (
                              <li key={`${d.sourcePhotoId}-${i}`}>
                                <div className="pair-image merge-damage-photo">
                                  <img src={d.sourcePhotoUrl} alt={`${d.damageLabel} in ${d.visibleIn === "tenant" ? "tenant" : "landlord"} photo`} />
                                  <span className="finding-box is-active" style={{ top: `${d.box2d[0] / 10}%`, left: `${d.box2d[1] / 10}%`, width: `${(d.box2d[3] - d.box2d[1]) / 10}%`, height: `${(d.box2d[2] - d.box2d[0]) / 10}%` }}><span className="finding-marker">{i + 1}</span></span>
                                </div>
                                <div>
                                  <strong>{i + 1}. {d.damageLabel}</strong> · {d.severity}
                                  {d.locationDescription && <p className="subtle" style={{ margin: 0 }}>Location: {d.locationDescription}</p>}
                                  <p className="subtle" style={{ margin: 0 }}>Visible in: {d.visibleIn === "both" ? "both reports" : d.visibleIn === "tenant" ? "tenant’s report only" : "landlord’s report only"} · AI-detected, please check</p>
                                </div>
                              </li>
                            ))}
                          </ul>
                        )}
                        {item.note && <p className="subtle" style={{ margin: 0 }}>{item.note}</p>}
                        {item.userActionSuggestion && <p className="notice" style={{ margin: 0 }}>{item.userActionSuggestion}</p>}
                      </article>
                    ))}
                  </div>
                  <details className="details-toggle">
                    <summary>Details</summary>
                    <p className="subtle">Generated {new Date(report.generatedAt).toLocaleString("de-AT")} · {report.aiUsed ? "AI comparison, statuses checked by rules" : "automatic comparison (AI unavailable)"}</p>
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
