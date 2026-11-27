"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { RoomsEditor } from "@/components/setup/RoomsEditor";
import { extraSpaceLabels, propertyTypes } from "@/data/roomTemplates";
import { getApartment, updatePropertySetup } from "@/lib/db/apartments";
import { getEntries } from "@/lib/db/inspections";
import {
  bedroomOptions,
  defaultDetails,
  extrasFor,
  generateRooms,
  hasPhoto,
  propertyTypeLabel,
  questionsFor,
  type QuestionKey,
} from "@/lib/engine/propertyLayout";
import type { Apartment, ExtraSpace, PropertyDetails, PropertyRoom, PropertyType } from "@/types/mietproof";

type Step = "type" | QuestionKey | "rooms";

interface Choice<T> { label: string; value: T; hint?: string }

const UNKNOWN = "I don’t know";

export function PropertySetup() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const search = useSearchParams();
  const [apartment, setApartment] = useState<Apartment | null>(null);
  const [type, setType] = useState<PropertyType | null>(null);
  const [details, setDetails] = useState<PropertyDetails>(defaultDetails("custom"));
  const [rooms, setRooms] = useState<PropertyRoom[]>([]);
  const [stepIndex, setStepIndex] = useState(0);
  const [lockedSlugs, setLockedSlugs] = useState<Set<string>>(new Set());
  const [slugsWithPhotos, setSlugsWithPhotos] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [sizeDraft, setSizeDraft] = useState("");
  const saveTimer = useRef<number | null>(null);

  const steps: Step[] = useMemo(() => (type ? ["type", ...questionsFor(type), "rooms"] : ["type"]), [type]);
  const step = steps[Math.min(stepIndex, steps.length - 1)];

  useEffect(() => {
    let active = true;
    void Promise.all([getApartment(id), getEntries(id, "move_in"), getEntries(id, "move_out")]).then(([apt, inEntries, outEntries]) => {
      if (!active) return;
      setApartment(apt);
      setType(apt.propertyType);
      setDetails(apt.propertyDetails);
      setRooms(apt.rooms);
      setSizeDraft(apt.propertyDetails.sizeSqm ? String(apt.propertyDetails.sizeSqm) : "");
      setLockedSlugs(new Set(apt.moveInLockedAt ? inEntries.map((e) => e.room) : []));
      setSlugsWithPhotos(new Set([...inEntries, ...outEntries].filter((e) => hasPhoto(e)).map((e) => e.room)));
      const wanted = search.get("step");
      if (apt.propertyType && wanted === "rooms") setStepIndex(questionsFor(apt.propertyType).length + 1);
      else if (apt.propertyType && wanted === "details") setStepIndex(1);
    }).catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Could not load the property."); });
    return () => { active = false; };
  }, [id, search]);

  const persist = useCallback((patch: Parameters<typeof updatePropertySetup>[1]) => {
    setStatus("Saving…");
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      void updatePropertySetup(id, patch)
        .then((apt) => { setApartment(apt); setStatus("Saved ✓"); setError(""); })
        .catch((e: unknown) => { setStatus(""); setError(e instanceof Error ? e.message : "Could not save."); });
    }, 300);
  }, [id]);

  const moveInLocked = Boolean(apartment?.moveInLockedAt);

  function goTo(index: number, nextType = type, nextDetails = details) {
    const nextSteps: Step[] = nextType ? ["type", ...questionsFor(nextType), "rooms"] : ["type"];
    const target = Math.max(0, Math.min(index, nextSteps.length - 1));
    if (nextSteps[target] === "rooms" && nextType && !moveInLocked && (!nextDetails.roomsCustomized || rooms.length === 0)) {
      const generated = generateRooms(nextType, nextDetails);
      setRooms(generated);
      persist({ propertyType: nextType, propertyDetails: { ...nextDetails, roomsCustomized: false }, rooms: generated });
    }
    setStepIndex(target);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function chooseType(next: PropertyType) {
    const nextDetails = next === type ? details : { ...defaultDetails(next), sizeSqm: details.sizeSqm };
    setType(next);
    setDetails(nextDetails);
    const label = apartment && apartment.label === "My apartment" ? propertyTypeLabel(next) : undefined;
    persist({ propertyType: next, propertyDetails: nextDetails, ...(label ? { label } : {}) });
    goTo(1, next, nextDetails);
  }

  function answer(patch: Partial<PropertyDetails>, advance = true) {
    const next = { ...details, ...patch };
    setDetails(next);
    persist({ propertyDetails: next });
    if (advance) goTo(stepIndex + 1, type, next);
  }

  function changeRooms(next: PropertyRoom[]) {
    setRooms(next);
    const nextDetails = { ...details, roomsCustomized: true };
    setDetails(nextDetails);
    persist({ rooms: next, propertyDetails: nextDetails });
  }

  function rebuild() {
    if (!type) return;
    if (!window.confirm("Replace your current room list with one built from your answers?")) return;
    const generated = generateRooms(type, details);
    setRooms(generated);
    const nextDetails = { ...details, roomsCustomized: false };
    setDetails(nextDetails);
    persist({ rooms: generated, propertyDetails: nextDetails });
  }

  function finish() {
    if (rooms.length === 0) { setError("Add at least one room first."); return; }
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    setStatus("Saving…");
    void updatePropertySetup(id, { propertyType: type, propertyDetails: details, rooms })
      .then(() => router.push(moveInLocked ? `/apartment/${id}` : `/apartment/${id}/move_in/${rooms[0].slug}`))
      .catch((e: unknown) => { setStatus(""); setError(e instanceof Error ? e.message : "Could not save."); });
  }

  if (!apartment && !error) return <main className="page-shell"><p>Loading…</p></main>;

  const progress = type ? Math.round(((stepIndex + 1) / steps.length) * 100) : 8;

  return (
    <main className="page-shell wizard-shell setup-shell">
      <a className="text-link back-link" href={`/apartment/${id}`}>← Apartment overview</a>
      <div className="wizard-progress">
        <div className="progress-copy">
          <span>Step {stepIndex + 1} of {type ? steps.length : "…"}</span>
          <span>{step === "type" ? "Property type" : step === "rooms" ? "Your rooms" : "Property details"}</span>
        </div>
        <div className="progress-track" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${progress}%` }} /></div>
      </div>

      {error && <p className="notice notice-warning" role="alert">{error}</p>}

      <section className="wizard-panel">
        {step === "type" && (
          <>
            <p className="section-kicker">PROPERTY SETUP</p>
            <h1>What are you checking?</h1>
            <p className="subtle">Pick the closest match. You can change the rooms afterwards.</p>
            <div className="option-grid">
              {propertyTypes.map((p) => (
                <button key={p.type} type="button" className={`option-card${type === p.type ? " selected" : ""}`} aria-pressed={type === p.type} onClick={() => chooseType(p.type)}>
                  <span className="option-emoji" aria-hidden="true">{p.emoji}</span>
                  <span className="option-label">{p.label}</span>
                  <span className="option-hint">{p.hint}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {step === "sizeSqm" && (
          <Question title="How big is it?" hint={type === "individual_room" || type === "shared_apartment" ? "Size of your own room, in square metres." : "Total size in square metres (m²). It’s on your rental contract."}>
            <form className="size-form" onSubmit={(e) => { e.preventDefault(); const n = Number(sizeDraft); answer({ sizeSqm: sizeDraft && n > 0 && n < 2000 ? Math.round(n) : null }); }}>
              <label className="size-input">
                <input type="number" inputMode="numeric" min="1" max="2000" placeholder="e.g. 65" value={sizeDraft} onChange={(e) => setSizeDraft(e.target.value)} aria-label="Size in square metres" />
                <span>m²</span>
              </label>
              <button className="primary-button full-width" type="submit" disabled={!sizeDraft}>Continue</button>
            </form>
            <button className="secondary-button full-width" type="button" onClick={() => { setSizeDraft(""); answer({ sizeSqm: null }); }}>{UNKNOWN}</button>
          </Question>
        )}

        {step === "bedrooms" && (
          <Question title="How many bedrooms?">
            <Choices<number | null> current={details.bedrooms} options={[...bedroomOptions(type ?? "house").map((n) => ({ label: String(n), value: n })), { label: UNKNOWN, value: null }]} onPick={(v) => answer({ bedrooms: v })} />
          </Question>
        )}

        {step === "ownBathroom" && (
          <Question title="Do you have your own bathroom?" hint="Only count a bathroom that belongs to your room alone.">
            <Choices<number | null> current={details.bathrooms} options={[{ label: "Yes", value: 1 }, { label: "No, it’s shared", value: 0 }, { label: UNKNOWN, value: null }]} onPick={(v) => answer({ bathrooms: v })} />
          </Question>
        )}

        {step === "bathrooms" && (
          <Question title={type === "shared_apartment" ? "How many shared bathrooms?" : "How many bathrooms?"} hint="A bathroom has a shower or bath.">
            <Choices<number | null> current={details.bathrooms} options={[{ label: "1", value: 1 }, { label: "2", value: 2 }, { label: "3", value: 3 }, { label: "4", value: 4 }, { label: UNKNOWN, value: null }]} onPick={(v) => answer({ bathrooms: v })} />
          </Question>
        )}

        {step === "separateToilet" && (
          <Question title="Is there a separate toilet?" hint="A small room with only a toilet (WC).">
            <Choices<boolean | null> current={details.separateToilet} options={[{ label: "Yes", value: true }, { label: "No", value: false }, { label: UNKNOWN, value: null }]} onPick={(v) => answer({ separateToilet: v })} />
          </Question>
        )}

        {step === "livingRooms" && (
          <Question title={type === "shared_apartment" ? "How many shared living rooms?" : "How many living rooms?"}>
            <Choices<number | null> current={details.livingRooms} options={[{ label: "None", value: 0 }, { label: "1", value: 1 }, { label: "2", value: 2 }, { label: "3", value: 3 }, { label: UNKNOWN, value: null }]} onPick={(v) => answer({ livingRooms: v })} />
          </Question>
        )}

        {step === "kitchen" && (
          <Question title="What kind of kitchen?">
            <Choices<PropertyDetails["kitchen"]> current={details.kitchen} options={[
              { label: "Separate kitchen", value: "separate", hint: "Its own room with a door" },
              { label: "Open-plan kitchen", value: "open", hint: "Part of the living space" },
              { label: "No kitchen", value: "none" },
              { label: UNKNOWN, value: null },
            ]} onPick={(v) => answer({ kitchen: v })} />
          </Question>
        )}

        {step === "outdoor" && (
          <Question title="Is there a balcony or terrace?">
            <Choices<PropertyDetails["outdoor"]> current={details.outdoor} options={[
              { label: "Balcony", value: "balcony" }, { label: "Terrace", value: "terrace" }, { label: "Both", value: "both" }, { label: "None", value: "none" }, { label: UNKNOWN, value: null },
            ]} onPick={(v) => answer({ outdoor: v })} />
          </Question>
        )}

        {step === "extras" && type && (
          <Question title="Any other spaces?" hint="Tap all that apply, then Continue.">
            <div className="option-grid compact">
              {extrasFor(type).map((extra) => {
                const on = details.extras.includes(extra);
                return (
                  <button key={extra} type="button" className={`option-card${on ? " selected" : ""}`} aria-pressed={on}
                    onClick={() => answer({ extras: on ? details.extras.filter((x) => x !== extra) : [...details.extras, extra] as ExtraSpace[] }, false)}>
                    <span className="option-label">{on ? "✓ " : ""}{extraSpaceLabels[extra]}</span>
                  </button>
                );
              })}
            </div>
            <button className="primary-button full-width" type="button" onClick={() => goTo(stepIndex + 1)}>Continue</button>
          </Question>
        )}

        {step === "rooms" && (
          <>
            <p className="section-kicker">YOUR ROOMS</p>
            <h1>Check your room list</h1>
            <p className="subtle">We’ll guide you through these rooms in this order. Rename, add or remove anything that doesn’t match.</p>
            {moveInLocked && <p className="notice">Move-In is locked. You can add or rename rooms, but rooms in the locked record stay.</p>}
            <RoomsEditor rooms={rooms} lockedSlugs={lockedSlugs} slugsWithPhotos={slugsWithPhotos} onChange={changeRooms} />
            {details.roomsCustomized && !moveInLocked && type !== "custom" && (
              <button className="text-button" type="button" onClick={rebuild}>Rebuild list from my answers</button>
            )}
          </>
        )}

        <p className="save-status" aria-live="polite">{status}</p>

        <div className="nav-row">
          {stepIndex > 0 && <button className="secondary-button" type="button" onClick={() => goTo(stepIndex - 1)}>← Back</button>}
          {step === "rooms" ? (
            <button className="primary-button" type="button" onClick={finish} disabled={rooms.length === 0}>{moveInLocked ? "Save rooms" : "Start taking photos →"}</button>
          ) : step !== "type" && step !== "extras" && step !== "sizeSqm" ? (
            <button className="text-button" type="button" onClick={() => goTo(stepIndex + 1)}>Skip this question</button>
          ) : null}
        </div>
      </section>
    </main>
  );
}

function Question({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <>
      <p className="section-kicker">PROPERTY DETAILS</p>
      <h1>{title}</h1>
      {hint && <p className="subtle">{hint}</p>}
      <div className="question-body">{children}</div>
    </>
  );
}

function Choices<T>({ options, current, onPick }: { options: Choice<T>[]; current: T; onPick: (value: T) => void }) {
  return (
    <div className="choice-list">
      {options.map((o) => (
        <button key={o.label} type="button" className={`choice-big${o.value === current && o.value !== null ? " selected" : ""}${o.label === UNKNOWN ? " unknown" : ""}`} onClick={() => onPick(o.value)}>
          <span>{o.label}</span>
          {o.hint && <small>{o.hint}</small>}
        </button>
      ))}
    </div>
  );
}
