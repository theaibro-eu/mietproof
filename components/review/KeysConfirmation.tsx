"use client";

import { useEffect, useId, useRef, useState } from "react";
import { upsertMetersKeys } from "@/lib/db/inspections";
import type { MetersKeys, Phase } from "@/types/mietproof";

type SaveState = "idle" | "saving" | "saved" | "error";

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
  const inputId = useId();
  const [values, setValues] = useState(() => value ?? emptyValues(apartmentId, phase));
  const [state, setState] = useState<SaveState>("idle");
  const [message, setMessage] = useState("");
  const dirty = useRef(false);

  useEffect(() => {
    if (!dirty.current) setValues(value ?? emptyValues(apartmentId, phase));
  }, [apartmentId, phase, value]);

  useEffect(() => {
    if (!dirty.current || readOnly) return;
    const timer = window.setTimeout(() => {
      dirty.current = false;
      void upsertMetersKeys(values)
        .then(() => { setState("saved"); setMessage(""); })
        .catch((error: unknown) => { setState("error"); setMessage(error instanceof Error ? error.message : "Could not save keys."); });
    }, 600);
    return () => window.clearTimeout(timer);
  }, [values, readOnly]);

  function update(patch: Partial<Pick<MetersKeys, "keysCount" | "keysConfirmed">>) {
    dirty.current = true;
    const next = { ...values, ...patch };
    setValues(next);
    onChange(next);
    setState("saving");
  }

  const invalid = !values.keysCount || values.keysCount < 1;

  return (
    <section className="wizard-panel keys-confirmation" id="keys">
      <h2>Keys</h2>
      <div className="keys-field">
        <label htmlFor={inputId}>Number of keys handed over</label>
        <input id={inputId} className="keys-input" type="number" inputMode="numeric" min={1} step={1} required value={values.keysCount ?? ""} disabled={readOnly}
          aria-invalid={invalid} aria-describedby={`${inputId}-hint`}
          onChange={(event) => update({ keysCount: event.target.value === "" ? null : Math.max(0, Math.floor(Number(event.target.value))) })} />
        <p id={`${inputId}-hint`} className="subtle keys-hint">{invalid ? "Enter at least 1 key." : `Keys: ${values.keysCount}`}</p>
      </div>
      <label className="check-line">
        <input type="checkbox" checked={values.keysConfirmed} disabled={readOnly || invalid} onChange={(event) => update({ keysConfirmed: event.target.checked })} />
        I confirm the number of keys handed over
      </label>
      <p className="save-status" aria-live="polite">
        {state === "saving" && "Saving…"}
        {state === "saved" && <span className="saved-ok"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M5 13l4 4L19 7" /></svg> Saved</span>}
        {state === "error" && <span role="alert">{message}</span>}
      </p>
    </section>
  );
}
