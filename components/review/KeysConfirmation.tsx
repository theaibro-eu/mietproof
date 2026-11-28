"use client";

import { useEffect, useRef, useState } from "react";
import { upsertMetersKeys } from "@/lib/db/inspections";
import type { MetersKeys, Phase } from "@/types/mietproof";

function emptyValues(apartmentId: string, phase: Phase): MetersKeys {
  return { apartmentId, phase, keysCount: null, keysConfirmed: false };
}

export function KeysConfirmation({ apartmentId, phase, value, readOnly, onChange }: {
  apartmentId: string;
  phase: Phase;
  value: MetersKeys | null;
  readOnly: boolean;
  onChange: (value: MetersKeys) => void;
}) {
  const [values, setValues] = useState(() => value ?? emptyValues(apartmentId, phase));
  const [status, setStatus] = useState("");
  const dirty = useRef(false);

  useEffect(() => {
    setValues(value ?? emptyValues(apartmentId, phase));
  }, [apartmentId, phase, value]);

  useEffect(() => {
    if (!dirty.current || readOnly) return;
    const timer = window.setTimeout(() => {
      void upsertMetersKeys(values).then(() => setStatus("Saved.")).catch((error: unknown) => {
        setStatus(error instanceof Error ? error.message : "Could not save keys.");
      });
      dirty.current = false;
    }, 600);
    return () => window.clearTimeout(timer);
  }, [values, readOnly]);

  function update(patch: Partial<Pick<MetersKeys, "keysCount" | "keysConfirmed">>) {
    dirty.current = true;
    const next = { ...values, ...patch };
    setValues(next);
    onChange(next);
    setStatus("Saving…");
  }

  return (
    <section className="wizard-panel keys-confirmation">
      <h2>Keys</h2>
      <label>Number of keys handed over
        <input type="number" min="0" step="1" value={values.keysCount ?? ""} disabled={readOnly}
          onChange={(event) => update({ keysCount: event.target.value === "" ? null : Math.max(0, Math.floor(Number(event.target.value))) })} />
      </label>
      <label className="check-line">
        <input type="checkbox" checked={values.keysConfirmed} disabled={readOnly} onChange={(event) => update({ keysConfirmed: event.target.checked })} />
        I confirm the number of keys handed over
      </label>
      <p className="save-status" aria-live="polite">{status}</p>
    </section>
  );
}