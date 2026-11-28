"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { RoomsEditor } from "@/components/setup/RoomsEditor";
import { austrianLifespans } from "@/data/austrianLifespans";
import { getApartment, updatePropertySetup } from "@/lib/db/apartments";
import { getEntries } from "@/lib/db/inspections";
import { generateRooms, hasPhoto, propertyTypeLabel } from "@/lib/engine/propertyLayout";
import { primaryAuthor } from "@/lib/engine/roles";
import {
  bedroomsFor,
  defaultSpaces,
  detailsFromWizard,
  FURNITURE_ITEMS,
  kindFor,
  propertyTypeFor,
  SPACE_LABELS,
  spacesFromDetails,
  type IncludedSpace,
  type WizardKind,
} from "@/lib/engine/wizard";
import type { Apartment, Furniture, PropertyRoom } from "@/types/mietproof";

type Step = "type" | "bedrooms" | "washrooms" | "spaces" | "unit" | "rooms";

const KIND_CARDS: { kind: WizardKind; label: string; hint: string; emoji: string }[] = [
  { kind: "studio", label: "Studio", hint: "One main room with kitchen and bathroom", emoji: "🏠" },
  { kind: "apartment", label: "Apartment", hint: "Separate bedroom(s) and living space", emoji: "🏢" },
  { kind: "single_room", label: "Single Room (WG)", hint: "One room in a shared flat", emoji: "🛏️" },
];

export function PropertySetup() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const search = useSearchParams();
  const [apartment, setApartment] = useState<Apartment | null>(null);
  const [kind, setKind] = useState<WizardKind | null>(null);
  const [bedrooms, setBedrooms] = useState<number | null>(null);
  const [washrooms, setWashrooms] = useState(1);
  const [multiWash, setMultiWash] = useState(false);
  const [spaces, setSpaces] = useState<IncludedSpace[]>([]);
  const [unitNumber, setUnitNumber] = useState("");
  const [roomNumber, setRoomNumber] = useState("");
  const [address, setAddress] = useState("");
  const [landlordName, setLandlordName] = useState("");
  const [furniture, setFurniture] = useState<Furniture>({ furnished: null, items: [] });
  const [rooms, setRooms] = useState<PropertyRoom[]>([]);
  const [customized, setCustomized] = useState(false);
  const [step, setStep] = useState<Step>("type");
  const [lockedSlugs, setLockedSlugs] = useState<Set<string>>(new Set());
  const [slugsWithPhotos, setSlugsWithPhotos] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const timer = useRef<number | null>(null);

  const steps: Step[] = kind === "apartment"
    ? ["type", "bedrooms", "washrooms", "spaces", "unit", "rooms"]
    : ["type", "washrooms", "spaces", "unit", "rooms"];
  const index = Math.max(0, steps.indexOf(step));

  useEffect(() => {
    let active = true;
    void getApartment(id).then(async (apt) => {
      const by = primaryAuthor(apt);
      const [inEntries, outEntries] = await Promise.all([getEntries(id, "move_in", by), getEntries(id, "move_out", by)]);
      if (!active) return;
      setApartment(apt);
      const k = kindFor(apt.propertyType);
      setKind(k);
      setBedrooms(bedroomsFor(apt.propertyType, apt.propertyDetails));
      const wash = apt.propertyDetails.bathrooms ?? 1;
      setWashrooms(wash);
      setMultiWash(wash > 1);
      setSpaces(k ? spacesFromDetails(apt.propertyDetails) : []);
      setUnitNumber(apt.unitNumber ?? "");
      setRoomNumber(apt.roomNumber ?? "");
      setAddress(apt.address ?? "");
      setLandlordName(apt.landlordName ?? "");
      setFurniture(apt.furniture);
      setRooms(apt.rooms);
      setCustomized(apt.propertyDetails.roomsCustomized);
      setLockedSlugs(new Set(apt.moveInLockedAt ? inEntries.map((e) => e.room) : []));
      setSlugsWithPhotos(new Set([...inEntries, ...outEntries].filter((e) => hasPhoto(e)).map((e) => e.room)));
      const wanted = search.get("step");
      if (k && (wanted === "rooms" || wanted === "unit")) setStep(wanted);
    }).catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Could not load the property."); });
    return () => { active = false; };
  }, [id, search]);

  const persist = useCallback((patch: Parameters<typeof updatePropertySetup>[1], delay = 250) => {
    setStatus("Saving…");
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      void updatePropertySetup(id, patch)
        .then((apt) => { setApartment(apt); setStatus("Saved ✓"); setError(""); })
        .catch((e: unknown) => { setStatus(""); setError(e instanceof Error ? e.message : "Could not save."); });
    }, delay);
  }, [id]);

  const locked = Boolean(apartment?.moveInLockedAt);

  function saveStructure(next: { kind: WizardKind; bedrooms: number | null; washrooms: number; spaces: IncludedSpace[] }, regenerate: boolean) {
    const type = propertyTypeFor(next.kind, next.bedrooms);
    const details = { ...detailsFromWizard(next.kind, next.bedrooms, next.washrooms, next.spaces, apartment?.propertyDetails), roomsCustomized: customized && !regenerate };
    const shouldRegenerate = regenerate && !locked && !customized;
    const nextRooms = shouldRegenerate ? generateRooms(type, details) : rooms;
    if (shouldRegenerate) setRooms(nextRooms);
    const label = !apartment || apartment.label === "My apartment" || apartment.label === propertyTypeLabel(apartment.propertyType) ? propertyTypeLabel(type) : undefined;
    persist({ propertyType: type, propertyDetails: details, rooms: nextRooms, ...(label ? { label } : {}) });
  }

  function go(next: Step) {
    setStep(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function nextStep(from: Step, k: WizardKind | null = kind) {
    const order: Step[] = k === "apartment" ? ["type", "bedrooms", "washrooms", "spaces", "unit", "rooms"] : ["type", "washrooms", "spaces", "unit", "rooms"];
    go(order[Math.min(order.indexOf(from) + 1, order.length - 1)]);
  }

  function chooseKind(k: WizardKind) {
    const changed = k !== kind;
    const nextSpaces = changed ? defaultSpaces(k) : spaces;
    const nextBedrooms = k === "apartment" ? bedrooms ?? 1 : null;
    setKind(k);
    setSpaces(nextSpaces);
    setBedrooms(nextBedrooms);
    saveStructure({ kind: k, bedrooms: nextBedrooms, washrooms, spaces: nextSpaces }, true);
    nextStep("type", k);
  }

  function chooseBedrooms(n: number) {
    setBedrooms(n);
    saveStructure({ kind: "apartment", bedrooms: n, washrooms, spaces }, true);
    nextStep("bedrooms");
  }

  function chooseWashrooms(n: number) {
    setWashrooms(n);
    if (kind) saveStructure({ kind, bedrooms, washrooms: n, spaces }, true);
    nextStep("washrooms");
  }

  function toggleSpace(s: IncludedSpace) {
    const next = spaces.includes(s) ? spaces.filter((x) => x !== s) : [...spaces, s];
    setSpaces(next);
    if (kind) saveStructure({ kind, bedrooms, washrooms, spaces: next }, true);
  }

  function saveUnit(patch: { unitNumber?: string; roomNumber?: string; address?: string; landlordName?: string; furniture?: Furniture }) {
    if (patch.unitNumber !== undefined) setUnitNumber(patch.unitNumber);
    if (patch.roomNumber !== undefined) setRoomNumber(patch.roomNumber);
    if (patch.address !== undefined) setAddress(patch.address);
    if (patch.landlordName !== undefined) setLandlordName(patch.landlordName);
    if (patch.furniture) setFurniture(patch.furniture);
    persist({
      unitNumber: (patch.unitNumber ?? unitNumber).trim() || null,
      roomNumber: (patch.roomNumber ?? roomNumber).trim() || null,
      address: (patch.address ?? address).trim() || null,
      landlordName: (patch.landlordName ?? landlordName).trim() || null,
      furniture: patch.furniture ?? furniture,
    }, 600);
  }

  function saveDetails(patch: Partial<Apartment["propertyDetails"]>) {
    if (!apartment) return;
    const propertyDetails = { ...apartment.propertyDetails, ...patch };
    setApartment({ ...apartment, propertyDetails });
    persist({ propertyDetails }, 600);
  }

  function saveItemYear(key: string, raw: string) {
    if (!apartment) return;
    const itemYears = { ...(apartment.propertyDetails.itemYears ?? {}) };
    const year = Math.floor(Number(raw));
    if (raw === "" || !Number.isFinite(year)) delete itemYears[key];
    else itemYears[key] = year;
    saveDetails({ itemYears });
  }

  function changeRooms(next: PropertyRoom[]) {
    setRooms(next);
    setCustomized(true);
    if (apartment) persist({ rooms: next, propertyDetails: { ...apartment.propertyDetails, roomsCustomized: true } });
  }

  function rebuild() {
    if (!kind || !window.confirm("Replace your room list with one built from your answers?")) return;
    const type = propertyTypeFor(kind, bedrooms);
    const details = detailsFromWizard(kind, bedrooms, washrooms, spaces, apartment?.propertyDetails);
    const generated = generateRooms(type, details);
    setRooms(generated);
    setCustomized(false);
    persist({ rooms: generated, propertyDetails: details });
  }

  function finish() {
    if (rooms.length === 0) { setError("Add at least one room first."); return; }
    if (timer.current) window.clearTimeout(timer.current);
    setStatus("Saving…");
    void updatePropertySetup(id, { rooms })
      .then(() => router.push(locked ? `/apartment/${id}` : `/apartment/${id}/move_in`))
      .catch((e: unknown) => { setStatus(""); setError(e instanceof Error ? e.message : "Could not save."); });
  }

  if (!apartment && !error) return <main className="page-shell"><p className="subtle">Loading…</p></main>;
  const progress = Math.round(((index + 1) / steps.length) * 100);

  return (
    <main className="page-shell wizard-shell setup-shell">
      <div className="wizard-progress">
        <div className="progress-copy"><span>Step {index + 1} of {steps.length}</span><span className="subtle">{status}</span></div>
        <div className="progress-track" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${progress}%` }} /></div>
      </div>
      {error && <p className="notice notice-warning" role="alert">{error}</p>}

      <section className="wizard-panel">
        {step === "type" && (
          <>
            <h1>What kind of property is it?</h1>
            <p className="subtle">Tap one. You can change everything later.</p>
            <div className="option-grid">
              {KIND_CARDS.map((c) => (
                <button key={c.kind} type="button" className={`option-card${kind === c.kind ? " selected" : ""}`} aria-pressed={kind === c.kind} onClick={() => chooseKind(c.kind)}>
                  <span className="option-emoji" aria-hidden="true">{c.emoji}</span>
                  <span className="option-label">{c.label}</span>
                  <span className="option-hint">{c.hint}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {step === "bedrooms" && (
          <>
            <h1>How many bedrooms?</h1>
            <div className="option-grid compact">
              {[1, 2, 3, 4].map((n) => (
                <button key={n} type="button" className={`choice-big${bedrooms === n ? " selected" : ""}`} onClick={() => chooseBedrooms(n)}>{n === 4 ? "4+" : n}</button>
              ))}
            </div>
          </>
        )}

        {step === "washrooms" && (
          <>
            <h1>How many washrooms?</h1>
            <p className="subtle">A washroom has a shower or bath.</p>
            <div className="choice-list" style={{ marginTop: 20 }}>
              <button type="button" className={`choice-big${!multiWash && washrooms === 1 ? " selected" : ""}`} onClick={() => { setMultiWash(false); chooseWashrooms(1); }}>Single washroom</button>
              <button type="button" className={`choice-big${multiWash ? " selected" : ""}`} onClick={() => setMultiWash(true)}>Multiple washrooms</button>
            </div>
            {multiWash && (
              <div className="option-grid compact">
                {[2, 3].map((n) => (
                  <button key={n} type="button" className={`choice-big${washrooms === n ? " selected" : ""}`} onClick={() => chooseWashrooms(n)}>{n === 3 ? "3+" : n}</button>
                ))}
              </div>
            )}
          </>
        )}

        {step === "spaces" && (
          <>
            <h1>{kind === "single_room" ? "Which shared spaces are included?" : "Which spaces are included?"}</h1>
            <p className="subtle">We’ve picked the usual ones. Tap to change, then Continue.</p>
            <div className="option-grid compact">
              {(Object.keys(SPACE_LABELS) as IncludedSpace[]).map((s) => {
                const on = spaces.includes(s);
                return (
                  <button key={s} type="button" className={`option-card${on ? " selected" : ""}`} aria-pressed={on} onClick={() => toggleSpace(s)}>
                    <span className="option-label">{on ? "✓ " : ""}{SPACE_LABELS[s]}</span>
                  </button>
                );
              })}
            </div>
            <button className="primary-button full-width" type="button" onClick={() => nextStep("spaces")}>Continue</button>
          </>
        )}

        {step === "unit" && (
          <>
            <h1>Unit & furniture</h1>
            <p className="subtle">All optional. Skip anything you don’t know.</p>
            <div className="form-stack" style={{ marginTop: 18 }}>
              <label>Apartment number (Top)<input inputMode="text" maxLength={20} placeholder="e.g. 7" value={unitNumber} onChange={(e) => saveUnit({ unitNumber: e.target.value })} /></label>
              {kind === "single_room" && <label>Room number<input maxLength={20} placeholder="e.g. 3" value={roomNumber} onChange={(e) => saveUnit({ roomNumber: e.target.value })} /></label>}
              <label>Address<input maxLength={160} placeholder="Street, postcode, city" autoComplete="street-address" value={address} onChange={(e) => saveUnit({ address: e.target.value })} /></label>
              <label>Landlord name<input maxLength={120} autoComplete="name" value={landlordName} onChange={(e) => saveUnit({ landlordName: e.target.value })} /></label>
              {apartment && (
                <>
                  <label>Deposit / Kaution (€)
                    <input type="number" min="0" step="1" inputMode="decimal" value={apartment.propertyDetails.depositEur ?? ""}
                      onChange={(e) => saveDetails({ depositEur: e.target.value === "" ? null : Math.max(0, Number(e.target.value)) })} />
                  </label>
                  <fieldset className="item-years">
                    <legend>Year installed or last renewed (optional)</legend>
                    <p className="subtle">Used to pre-fill the item age when a damage is charged at depreciated value (Zeitwert).</p>
                    <div className="field-grid">
                      {austrianLifespans.map((l) => (
                        <label key={l.key}>{l.label}
                          <input type="number" min="1950" max={new Date().getFullYear()} step="1" inputMode="numeric" placeholder="e.g. 2022"
                            value={apartment.propertyDetails.itemYears?.[l.key] ?? ""}
                            onChange={(e) => saveItemYear(l.key, e.target.value)} />
                        </label>
                      ))}
                    </div>
                  </fieldset>
                </>
              )}
              <div className="segmented" role="group" aria-label="Furnished">
                <button type="button" aria-pressed={furniture.furnished === true} onClick={() => saveUnit({ furniture: { ...furniture, furnished: true } })}>Furnished</button>
                <button type="button" aria-pressed={furniture.furnished === false} onClick={() => saveUnit({ furniture: { furnished: false, items: [] } })}>Unfurnished</button>
              </div>
              {furniture.furnished && (
                <div className="option-grid compact" style={{ margin: 0 }}>
                  {FURNITURE_ITEMS.map((item) => {
                    const on = furniture.items.includes(item);
                    return (
                      <button key={item} type="button" className={`option-card${on ? " selected" : ""}`} aria-pressed={on}
                        onClick={() => saveUnit({ furniture: { ...furniture, items: on ? furniture.items.filter((i) => i !== item) : [...furniture.items, item] } })}>
                        <span className="option-label">{on ? "✓ " : ""}{item}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <button className="primary-button full-width" type="button" style={{ marginTop: 18 }} onClick={() => nextStep("unit")}>Continue</button>
          </>
        )}

        {step === "rooms" && (
          <>
            <h1>Your rooms</h1>
            <p className="subtle">This is your checklist. Rename, add or remove anything that doesn’t match.</p>
            {locked && <p className="notice">Move-In is locked. You can add or rename rooms, but rooms in the locked record stay.</p>}
            <RoomsEditor rooms={rooms} lockedSlugs={lockedSlugs} slugsWithPhotos={slugsWithPhotos} onChange={changeRooms} />
            {customized && !locked && <button className="text-button" type="button" onClick={rebuild}>Rebuild list from my answers</button>}
            <button className="primary-button full-width" type="button" style={{ marginTop: 18 }} disabled={rooms.length === 0} onClick={finish}>{locked ? "Save rooms" : "Continue to Move-In →"}</button>
          </>
        )}

        {index > 0 && (
          <div className="nav-row">
            <button className="secondary-button" type="button" onClick={() => go(steps[index - 1])}>← Back</button>
          </div>
        )}
      </section>
    </main>
  );
}
