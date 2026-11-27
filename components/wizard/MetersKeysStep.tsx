"use client";

import { useEffect, useRef, useState } from "react";
import { getMetersKeys, upsertMetersKeys } from "@/lib/db/inspections";
import type { MetersKeys, Phase } from "@/types/mietproof";

interface MetersKeysStepProps {
  apartmentId: string;
  phase: Phase;
  readOnly: boolean;
  onNext: () => void;
}

const emptyValues = (apartmentId: string, phase: Phase): MetersKeys => ({
  apartmentId,
  phase,
  electricityKwh: null,
  gasM3: null,
  waterM3: null,
  keysCount: null,
  keysConfirmed: false,
});

export function MetersKeysStep({ apartmentId, phase, readOnly, onNext }: MetersKeysStepProps) {
  const [values, setValues] = useState(() => emptyValues(apartmentId, phase));
  const [status, setStatus] = useState("");
  const dirty = useRef(false);

  useEffect(() => {
    let active = true;
    void getMetersKeys(apartmentId, phase).then((saved) => {
      if (active && saved) setValues(saved);
    }).catch((error: unknown) => {
      if (active) setStatus(error instanceof Error ? error.message : "Could not load meter readings.");
    });
    return () => { active = false; };
  }, [apartmentId, phase]);

  useEffect(() => {
    if (!dirty.current || readOnly) return;
    const timer = window.setTimeout(() => {
      void upsertMetersKeys(values).then(() => setStatus("All changes saved.")).catch((error: unknown) => {
        setStatus(error instanceof Error ? error.message : "Could not save your changes.");
      });
      dirty.current = false;
    }, 600);
    return () => window.clearTimeout(timer);
  }, [values, readOnly]);

  function updateNumber(key: "electricityKwh" | "gasM3" | "waterM3" | "keysCount", raw: string) {
    dirty.current = true;
    const parsed = raw === "" ? null : Number(raw);
    setValues((current) => ({ ...current, [key]: parsed }));
    setStatus("Saving…");
  }

  function updateKeysConfirmed(checked: boolean) {
    dirty.current = true;
    setValues((current) => ({ ...current, keysConfirmed: checked }));
    setStatus("Saving…");
  }

  return (
    <section className="wizard-panel">
      <h1>Meters and keys</h1>
      <p className="subtle">Enter the readings shown at handover.</p>
      <div className="field-grid">
        <label>Electricity (kWh)<input type="number" min="0" step="any" value={values.electricityKwh ?? ""} disabled={readOnly} onChange={(event) => updateNumber("electricityKwh", event.target.value)} /></label>
        <label>Gas (m³)<input type="number" min="0" step="any" value={values.gasM3 ?? ""} disabled={readOnly} onChange={(event) => updateNumber("gasM3", event.target.value)} /></label>
        <label>Water (m³)<input type="number" min="0" step="any" value={values.waterM3 ?? ""} disabled={readOnly} onChange={(event) => updateNumber("waterM3", event.target.value)} /></label>
        <label>Number of keys<input type="number" min="0" step="1" value={values.keysCount ?? ""} disabled={readOnly} onChange={(event) => updateNumber("keysCount", event.target.value)} /></label>
      </div>
      <label className="check-line">
        <input type="checkbox" checked={values.keysConfirmed} disabled={readOnly} onChange={(event) => updateKeysConfirmed(event.target.checked)} />
        I confirm this is the correct number of keys
      </label>
      <p className="save-status" aria-live="polite">{status}</p>
      <button className="primary-button full-width" type="button" onClick={onNext}>
        Go to review
      </button>
    </section>
  );
}