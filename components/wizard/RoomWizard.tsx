"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { getApartment } from "@/lib/db/apartments";
import { updatePropertySetup } from "@/lib/db/apartments";
import { getEntries } from "@/lib/db/inspections";
import { checklistFor, getRooms, isSetupDone, roomStatus, slugify, type RoomStatus } from "@/lib/engine/propertyLayout";
import { specificItemOptions } from "@/data/roomTemplates";
import { authorForRole, primaryAuthor } from "@/lib/engine/roles";
import { entryWriteError } from "@/lib/engine/guards";
import { getRole } from "@/lib/session/role";
import type { Apartment, Author, ChecklistItem, Entry, Phase } from "@/types/mietproof";
import { WalkthroughCapture } from "@/components/media/WalkthroughCapture";
import { useAuthor } from "@/components/shell/useAuthor";
import { RoomStep } from "@/components/wizard/RoomStep";
import { WizardProgress } from "@/components/wizard/WizardProgress";

const statusIcon: Record<RoomStatus, string> = { done: "✓", partial: "◐", empty: "○" };
const statusText: Record<RoomStatus, string> = { done: "done", partial: "in progress", empty: "not started" };

export function RoomWizard() {
  const params = useParams<{ id: string; phase: string; room: string }>();
  const router = useRouter();
  const { id, room: roomSlug } = params;
  const phase: Phase | null = params.phase === "move_in" || params.phase === "move_out" ? params.phase : null;
  const [apartment, setApartment] = useState<Apartment | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [moveInEntries, setMoveInEntries] = useState<Entry[]>([]);
  const [error, setError] = useState("");
  const [loadedRoom, setLoadedRoom] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [itemPicker, setItemPicker] = useState("");
  const [customItemLabel, setCustomItemLabel] = useState("");
  const [savingItems, setSavingItems] = useState(false);
  const { author, isPrimary } = useAuthor(apartment);

  useEffect(() => {
    if (!phase) return;
    let active = true;
    void getApartment(id).then(async (apt) => {
      const by: Author = authorForRole(apt, getRole());
      const [loaded, inEntries] = await Promise.all([getEntries(id, phase, by), phase === "move_out" ? getEntries(id, "move_in", primaryAuthor(apt)) : Promise.resolve([])]);
      if (!active) return;
      if (!isSetupDone(apt) && loaded.length === 0) { router.replace(`/apartment/${id}/setup`); return; }
      setApartment(apt);
      setEntries(loaded);
      setMoveInEntries(inEntries);
      setLoadedRoom(roomSlug);
    }).catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Could not load this apartment."); });
    return () => { active = false; };
  }, [id, phase, roomSlug, router, reloadKey]);

  const onEntrySaved = useCallback((saved: Entry) => {
    setEntries((all) => [...all.filter((e) => !(e.room === saved.room && e.itemKey === saved.itemKey)), saved]);
  }, []);

  if (!phase) return <main className="page-shell"><p className="notice notice-warning">This inspection phase is not available.</p></main>;
  if (error) return <main className="page-shell"><p className="notice notice-warning">{error}</p><a className="text-link" href={`/apartment/${id}`}>Back to overview</a></main>;
  if (!apartment || loadedRoom !== roomSlug) return <main className="page-shell"><p>Loading inspection…</p></main>;

  const checklist = checklistFor(getRooms(apartment));
  const slugs = checklist.map((r) => r.slug);
  const roomIndex = slugs.indexOf(roomSlug);
  if (roomIndex < 0) {
    return <main className="page-shell"><p className="notice notice-warning">This room is not in your room list.</p><a className="text-link" href={`/apartment/${id}/setup?step=rooms`}>Edit rooms</a></main>;
  }
  if (phase === "move_out" && !apartment.moveInLockedAt) {
    return <main className="page-shell"><p className="notice notice-warning">Lock Move-In before starting Move-Out.</p><a className="text-link" href={`/apartment/${id}`}>Back to overview</a></main>;
  }

  const blocked = entryWriteError(apartment, phase, author);
  if (phase === "move_out" && apartment.mode === "shared" && author === "landlord" && !apartment.tenantMoveOutSubmittedAt) {
    return <main className="page-shell"><p className="notice notice-warning">Waiting for the tenant’s Move-Out report. You can review it and add your own evidence once the tenant submits it.</p><a className="text-link" href={`/apartment/${id}/move_out`}>Back to Move-Out</a></main>;
  }

  const isLocked = Boolean(blocked) || (isPrimary && (phase === "move_in" ? Boolean(apartment.moveInLockedAt) : Boolean(apartment.moveOutLockedAt)));
  const current = checklist[roomIndex];
  const currentPropertyRoom = current ? getRooms(apartment).find((room) => room.slug === current.slug) : undefined;
  const reviewHref = `/apartment/${id}/${phase}/review`;
  const hrefFor = (slug: string) => `/apartment/${id}/${phase}/${slug}`;
  const goNext = () => router.push(slugs[roomIndex + 1] ? hrefFor(slugs[roomIndex + 1]) : reviewHref);
  const goBack = () => router.push(roomIndex > 0 ? hrefFor(slugs[roomIndex - 1]) : `/apartment/${id}`);

  async function saveSpecificItems(items: ChecklistItem[]) {
    if (!currentPropertyRoom || !apartment) return;
    setSavingItems(true);
    setError("");
    try {
      const rooms = getRooms(apartment).map((room) => room.slug === currentPropertyRoom.slug ? { ...room, selectedItems: items } : room);
      setApartment(await updatePropertySetup(id, { rooms }));
      setItemPicker("");
      setCustomItemLabel("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add this item.");
    } finally {
      setSavingItems(false);
    }
  }

  function chooseSpecificItem(itemKey: string) {
    setItemPicker(itemKey);
    if (!current) return;
    const option = specificItemOptions.find((item) => item.key === itemKey);
    if (!option || itemKey === "other") return;
    void saveSpecificItems([...current.items.filter((item) => item.key !== "overview"), option]);
  }

  function addCustomItem(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!current || !customItemLabel.trim()) return;
    const label = customItemLabel.trim().slice(0, 60);
    const baseKey = `other-${slugify(label)}`;
    let key = baseKey;
    for (let suffix = 2; current.items.some((item) => item.key === key); suffix += 1) key = `${baseKey}-${suffix}`;
    void saveSpecificItems([...current.items.filter((item) => item.key !== "overview"), { key, label, kind: "photo" }]);
  }

  return (
    <main className="page-shell wizard-shell">
      <a className="text-link back-link" href={`/apartment/${id}`}>← Apartment overview</a>
      <WizardProgress roomNumber={roomIndex + 1} roomCount={slugs.length} roomTitle={current.title} />

      <nav className="room-strip" aria-label="Rooms">
        {checklist.map((room) => {
          const status = roomStatus(room, entries);
          return (
            <a key={room.slug} href={hrefFor(room.slug)} className={`room-chip ${status}${room.slug === roomSlug ? " current" : ""}`} aria-current={room.slug === roomSlug ? "page" : undefined}>
              <span aria-hidden="true">{statusIcon[status]}</span> {room.title}<span className="visually-hidden"> ({statusText[status]})</span>
            </a>
          );
        })}
      </nav>

      {isLocked && <p className="notice notice-success">{blocked ?? "This phase is locked and read-only."}</p>}
      {!isPrimary && !isLocked && <p className="notice">You are adding your own photos (Report 2). The other party’s report is not changed.</p>}

      {current ? (
        <section className="wizard-panel">
          <div className="section-kicker">{phase === "move_in" ? "MOVE-IN RECORD" : "MOVE-OUT RECORD"}</div>
          <h1>{current.title}</h1>
          <details className="tips" open={roomStatus(current, entries) === "empty"}>
            <summary>📸 How to take useful photos here</summary>
            <ul>{current.tips.map((tip) => <li key={tip}>{tip}</li>)}</ul>
            <p className="subtle">You can add several photos per item from different angles. Everything saves automatically.</p>
          </details>
          {phase === "move_in" && isPrimary && !isLocked && currentPropertyRoom && (
            <section className="specific-item-picker">
              <label htmlFor={`specific-item-${current.slug}`}>Add a specific item</label>
              <select id={`specific-item-${current.slug}`} className="select" value={itemPicker} disabled={savingItems} onChange={(event) => chooseSpecificItem(event.target.value)}>
                <option value="">Choose an item…</option>
                {specificItemOptions.filter((item) => item.key === "other" || !current.items.some((selected) => selected.key === item.key)).map((item) => (
                  <option key={item.key} value={item.key}>{item.label}</option>
                ))}
              </select>
              {itemPicker === "other" && <form className="custom-item-form" onSubmit={addCustomItem}>
                <label htmlFor={`custom-item-${current.slug}`}>Item name</label>
                <div className="rename-form"><input id={`custom-item-${current.slug}`} maxLength={60} value={customItemLabel} onChange={(event) => setCustomItemLabel(event.target.value)} />
                  <button className="secondary-button" type="submit" disabled={savingItems || !customItemLabel.trim()}>Add</button></div>
              </form>}
              {savingItems && <p className="save-status" role="status">Adding item…</p>}
            </section>
          )}
          {!isLocked && (
            <details className="details-toggle">
              <summary>Capture this room with video or photos</summary>
              <WalkthroughCapture key={`cap-${current.slug}`} apartmentId={id} phase={phase} author={author} rooms={getRooms(apartment)} roomHint={current.slug} onSaved={() => setReloadKey((k) => k + 1)} />
            </details>
          )}
          <RoomStep
            key={`${current.slug}-${reloadKey}`}
            apartmentId={id}
            phase={phase}
            author={author}
            isPrimary={isPrimary}
            room={current.slug}
            items={current.items}
            entries={entries.filter((e) => e.room === current.slug)}
            moveInEntries={moveInEntries}
            moveInLockedAt={apartment.moveInLockedAt}
            tenantSubmittedAt={apartment.tenantMoveOutSubmittedAt}
            itemYears={apartment.propertyDetails.itemYears}
            readOnly={isLocked}
            onEntrySaved={onEntrySaved}
            onNext={goNext}
          />
        </section>
      ) : null}

      <div className="nav-row">
        <button className="secondary-button" type="button" onClick={goBack}>← Back</button>
        {current && !isLocked && <button className="text-button" type="button" onClick={goNext}>Skip this room for now</button>}
      </div>
    </main>
  );
}
