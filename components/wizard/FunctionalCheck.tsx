"use client";

interface FunctionalCheckProps {
  label: string;
  value: boolean | null;
  readOnly: boolean;
  onChange: (value: boolean) => void;
}

export function FunctionalCheck({ label, value, readOnly, onChange }: FunctionalCheckProps) {
  return (
    <fieldset className="functional-check" disabled={readOnly}>
      <legend>{label}</legend>
      <div className="choice-row">
        <button className={value === true ? "choice-button selected" : "choice-button"} type="button" aria-pressed={value === true} onClick={() => onChange(true)}>
          Yes, works
        </button>
        <button className={value === false ? "choice-button selected" : "choice-button"} type="button" aria-pressed={value === false} onClick={() => onChange(false)}>
          No
        </button>
      </div>
    </fieldset>
  );
}