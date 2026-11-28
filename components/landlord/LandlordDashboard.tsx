"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { CodeChip } from "@/components/shell/CodeChip";
import { createApartment, listApartments } from "@/lib/db/apartments";
import { describeProperty } from "@/lib/engine/propertyLayout";
import { handoverStatus } from "@/lib/engine/roles";
import { addLandlordApartment, getLandlordApartmentIds, removeLandlordApartment, subscribeSession } from "@/lib/session/landlordApartments";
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
  const [aiOnline, setAiOnline] = useState<boolean | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [tenantName, setTenantName] = useState("");
  const [tenantEmail, setTenantEmail] = useState("");
  const [tenantPhone, setTenantPhone] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Apartment | null>(null);
  const [deleteStep, setDeleteStep] = useState<1 | 2>(1);
  const [deleteText, setDeleteText] = useState("");

  useEffect(() => {
    setRole("landlord");
    let active = true;
    void listApartments(ids).then((list) => { if (active) setApartments(list); })
      .catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Could not load your tenants."); });
    return () => { active = false; };
  }, [ids]);

  useEffect(() => {
    let active = true;
    void fetch("/api/ai/health", { cache: "no-store" }).then(async (response) => {
      const result = await response.json() as { ok?: boolean };
      if (active) setAiOnline(result.ok === true);
    }).catch(() => { if (active) setAiOnline(false); });
    return () => { active = false; };
  }, []);

  async function addTenant(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!tenantName.trim()) return;
    setBusy(true);
    setError("");
    try {
      const apartment = await createApartment({
        mode: "shared",
        tenantLabel: tenantName.trim(),
        tenantEmail: tenantEmail.trim() || null,
        tenantPhone: tenantPhone.trim() || null,
        withInviteCode: true,
      });
      addLandlordApartment(apartment.id);
      setActiveApartmentId(apartment.id);
      setCreateOpen(false);
      router.push(`/apartment/${apartment.id}/setup`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add a tenant.");
      setBusy(false);
    }
  }

  async function saveTenant(apt: Apartment) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/tenants/${apt.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantName: editName, tenantEmail: editEmail, tenantPhone: editPhone }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not update tenant.");
      setApartments((current) => current?.map((item) => item.id === apt.id
        ? { ...item, tenantLabel: editName.trim(), tenantEmail: editEmail.trim() || null, tenantPhone: editPhone.trim() || null }
        : item) ?? null);
      setEditingId(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update tenant.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteTenant() {
    if (!deleteTarget) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/tenants/${deleteTarget.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ typedName: deleteText }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not delete tenant.");
      setApartments((current) => current?.filter((item) => item.id !== deleteTarget.id) ?? null);
      removeLandlordApartment(deleteTarget.id);
      setDeleteTarget(null);
      setDeleteText("");
      setDeleteStep(1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete tenant.");
    } finally {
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
          <p className={`ai-health-badge${aiOnline === true ? " is-online" : aiOnline === false ? " is-offline" : ""}`} role="status">
            {aiOnline === null ? "Checking AI…" : aiOnline ? "AI connected" : "AI offline"}
          </p>
        </div>
        <button className="primary-button brand-button" type="button" disabled={busy} onClick={() => setCreateOpen(true)}>+ Create tenant</button>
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
        {apartments?.map((apt) => {
          const status = handoverStatus(apt);
          return (
            <article key={apt.id} className="row-card">
              <Link className="row-title" href={`/apartment/${apt.id}`} onClick={() => setActiveApartmentId(apt.id)}>
                <strong>{apt.tenantLabel ?? "Name not set"}</strong>
                <span>{apt.propertyType ? describeProperty(apt).split(" · ")[0] : "Not set up yet"}{apt.unitNumber ? ` · Top ${apt.unitNumber}` : ""}{apt.roomNumber ? ` · Room ${apt.roomNumber}` : ""}</span>
              </Link>
              <div className="row-side">
                <span className="badge"><span className={`dot ${status.tone}`} />{status.label}</span>
                {apt.inviteCode && <CodeChip code={apt.inviteCode} />}
              </div>
              {apt.moveInLockedAt ? (
                <p className="subtle tenant-lock-note">Locked on {new Date(apt.moveInLockedAt).toLocaleDateString()} · can’t be deleted (evidence)</p>
              ) : editingId === apt.id ? (
                <form className="tenant-edit form-stack" onSubmit={(event) => { event.preventDefault(); void saveTenant(apt); }}>
                  <label>Tenant name<input required maxLength={120} value={editName} onChange={(event) => setEditName(event.target.value)} /></label>
                  <label>Email (optional)<input type="email" maxLength={254} value={editEmail} onChange={(event) => setEditEmail(event.target.value)} /></label>
                  <label>Phone (optional)<input type="tel" maxLength={40} value={editPhone} onChange={(event) => setEditPhone(event.target.value)} /></label>
                  <div className="dialog-actions">
                    <button className="secondary-button" type="button" onClick={() => setEditingId(null)}>Cancel</button>
                    <button className="primary-button" type="submit" disabled={busy}>Save</button>
                  </div>
                </form>
              ) : (
                <div className="tenant-actions">
                  <span className="subtle">{[apt.tenantEmail, apt.tenantPhone].filter(Boolean).join(" · ")}</span>
                  <button className="text-button" type="button" onClick={() => { setEditingId(apt.id); setEditName(apt.tenantLabel ?? ""); setEditEmail(apt.tenantEmail ?? ""); setEditPhone(apt.tenantPhone ?? ""); }}>Edit</button>
                  <button className="text-button" type="button" onClick={() => { setDeleteTarget(apt); setDeleteStep(1); setDeleteText(""); }}>Delete</button>
                </div>
              )}
            </article>
          );
        })}
      </div>
      {createOpen && (
        <div className="dialog-backdrop">
          <section className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="create-tenant-title">
            <h2 id="create-tenant-title">Create tenant</h2>
            <form className="form-stack" onSubmit={(event) => void addTenant(event)}>
              <label>Tenant name<input autoFocus required maxLength={120} value={tenantName} onChange={(event) => setTenantName(event.target.value)} /></label>
              <label>Email (optional)<input type="email" maxLength={254} value={tenantEmail} onChange={(event) => setTenantEmail(event.target.value)} /></label>
              <label>Phone (optional)<input type="tel" maxLength={40} value={tenantPhone} onChange={(event) => setTenantPhone(event.target.value)} /></label>
              <div className="dialog-actions">
                <button className="secondary-button" type="button" disabled={busy} onClick={() => setCreateOpen(false)}>Cancel</button>
                <button className="primary-button" type="submit" disabled={busy || !tenantName.trim()}>{busy ? "Creating…" : "Create tenant"}</button>
              </div>
            </form>
          </section>
        </div>
      )}
      {deleteTarget && (
        <div className="dialog-backdrop">
          <section className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="delete-tenant-title">
            <h2 id="delete-tenant-title">{deleteStep === 1 ? `Delete ${deleteTarget.tenantLabel ?? "tenant"}?` : "Confirm permanent deletion"}</h2>
            {deleteStep === 1 ? (
              <>
                <p>This permanently removes the tenant, inspection records and media. This cannot be undone.</p>
                <div className="dialog-actions">
                  <button className="secondary-button" type="button" onClick={() => setDeleteTarget(null)}>Cancel</button>
                  <button className="text-button" type="button" onClick={() => setDeleteStep(2)}>Continue</button>
                </div>
              </>
            ) : (
              <>
                <p>Type <strong>{deleteTarget.tenantLabel}</strong> to enable permanent deletion.</p>
                <label>Tenant name<input autoFocus value={deleteText} onChange={(event) => setDeleteText(event.target.value)} /></label>
                <div className="dialog-actions">
                  <button className="secondary-button" type="button" disabled={busy} onClick={() => { setDeleteTarget(null); setDeleteStep(1); }}>Cancel</button>
                  <button className="danger-button" type="button" disabled={busy || deleteText.trim() !== deleteTarget.tenantLabel} onClick={() => void deleteTenant()}>{busy ? "Deleting…" : "Delete permanently"}</button>
                </div>
              </>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
