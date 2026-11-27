"use client";

import { austrianLifespans } from "@/data/austrianLifespans";
import type { Entry, ZeitwertLine } from "@/types/mietproof";

const statusText = { verified_at: "Austrian source (AK Wien)", fallback_ch: "Swiss reference table", user_set: "Entered by you" } as const;

interface ZeitwertRowProps {
  entry: Entry;
  label: string;
  beforeUrl: string | null;
  customYears: string;
  line: ZeitwertLine | null;
  fairRange: [number, number] | null;
  readOnly: boolean;
  onQuote: (value: string) => void;
  onAge: (value: string) => void;
  onLifespanKey: (key: string) => void;
  onCustomYears: (value: string) => void;
}

const eur = (value: number) => new Intl.NumberFormat("de-AT", { style: "currency", currency: "EUR" }).format(value);

export function ZeitwertRow({ entry, label, beforeUrl, customYears, line, fairRange, readOnly, onQuote, onAge, onLifespanKey, onCustomYears }: ZeitwertRowProps) {
  const lifespan = austrianLifespans.find((item) => item.key === entry.lifespanKey) ?? null;
  return (
    <article className="item-card zeitwert-row">
      <h2>{label}</h2>
      <div className="pair">
        <figure>{beforeUrl ? <img src={beforeUrl} alt={`${label} at Move-In`} /> : <div className="pair-empty">No photo</div>}<figcaption>Move-In</figcaption></figure>
        <figure>{entry.photoUrl ? <img src={entry.photoUrl} alt={`${label} at Move-Out`} /> : <div className="pair-empty">No photo</div>}<figcaption>Move-Out</figcaption></figure>
      </div>
      {entry.aiDescription && <p className="subtle">{entry.aiDescription}</p>}
      {entry.aiCostMin !== null && entry.aiCostMax !== null && (
        <p><span className="badge"><span className="dot warn" />AI repair estimate {eur(Math.min(entry.aiCostMin, entry.aiCostMax))} – {eur(Math.max(entry.aiCostMin, entry.aiCostMax))}</span></p>
      )}
      <div className="field-grid">
        <label>Repair quote or demand (€)<input type="number" min="0" step="0.01" inputMode="decimal" disabled={readOnly} value={entry.repairQuoteEur ?? ""} onChange={(e) => onQuote(e.target.value)} /></label>
        <label>Item age (years)<input type="number" min="0" step="0.5" inputMode="decimal" disabled={readOnly} value={entry.itemAgeYears ?? ""} onChange={(e) => onAge(e.target.value)} /></label>
        <label>Lifespan
          <select className="select" disabled={readOnly} value={entry.lifespanKey ?? ""} onChange={(e) => onLifespanKey(e.target.value)}>
            <option value="" disabled>Choose…</option>
            {austrianLifespans.map((item) => <option key={item.key} value={item.key}>{item.label}{item.years ? ` – ${item.years} years` : ""}</option>)}
          </select>
        </label>
        {lifespan?.years === null && (
          <label>Your lifespan (years)<input type="number" min="1" step="1" disabled={readOnly} value={customYears} onChange={(e) => onCustomYears(e.target.value)} /></label>
        )}
      </div>
      {lifespan && (
        <p className="subtle">
          {statusText[lifespan.status]}
          {lifespan.sourceUrl && <> · <a className="text-link" href={lifespan.sourceUrl} target="_blank" rel="noopener noreferrer">{lifespan.sourceName}</a></>}
        </p>
      )}
      <p className="row-result">
        {line ? <>Maximum fair deduction: <strong>{eur(line.maxFairEur)}</strong> ({Math.round(line.ratioRemaining * 1000) / 10}% value remaining)</> : "Enter quote, age and lifespan to calculate."}
      </p>
      {fairRange && <p className="subtle">Expected fair range from the AI estimate: <strong>{eur(fairRange[0])} – {eur(fairRange[1])}</strong></p>}
    </article>
  );
}
