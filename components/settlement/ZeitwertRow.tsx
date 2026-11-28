"use client";

import { BeforeAfterPair } from "@/components/media/BeforeAfterPair";
import { austrianLifespans } from "@/data/austrianLifespans";
import { repairCostReferences } from "@/data/repairCostReferences";
import type { DamageFinding, ZeitwertLine } from "@/types/mietproof";

const statusText = { verified_at: "Austrian source (AK Wien)", fallback_ch: "Swiss reference table", user_set: "Entered by you" } as const;
const eur = (value: number) => new Intl.NumberFormat("de-AT", { style: "currency", currency: "EUR" }).format(value);

export type DamagePatch = Partial<Pick<DamageFinding, "quoteEur" | "ageYears" | "lifespanKey" | "customLifespanYears" | "costSource" | "costReferenceKey">>;

/** One settlement line per confirmed damage, with its own photo proof. */
export function ZeitwertRow({ finding, number, label, beforeUrl, afterUrl, beforeDate, afterDate, line, readOnly, onChange }: {
  finding: DamageFinding;
  number: number;
  label: string;
  beforeUrl: string | null;
  afterUrl: string | null;
  beforeDate?: string | null;
  afterDate?: string | null;
  line: ZeitwertLine | null;
  readOnly: boolean;
  onChange: (patch: DamagePatch) => void;
}) {
  const lifespan = austrianLifespans.find((item) => item.key === finding.lifespanKey) ?? null;
  const num = (raw: string) => (raw === "" ? null : Math.max(0, Number(raw)));
  const costSource = finding.costSource ?? "quote";
  const reference = repairCostReferences.find((r) => r.key === finding.costReferenceKey) ?? null;
  return (
    <article className="item-card zeitwert-row">
      <h2><span className="finding-number static">{number}</span> {label}</h2>
      <BeforeAfterPair label={label} beforeUrl={beforeUrl} afterUrl={finding.sourcePhotoUrl ?? afterUrl} beforeDate={beforeDate} afterDate={afterDate}
        findings={[{ id: finding.id, label, box: finding.box, sourcePhotoUrl: finding.sourcePhotoUrl ?? afterUrl }]} activeFindingId={finding.id} />
      <div className="damage-meta">
        {finding.cropUrl && <figure className="damage-crop"><img src={finding.cropUrl} alt={`Close-up: ${label}`} /><figcaption>Crop · confirmed by user</figcaption></figure>}
        <dl>
          {finding.severity && <><dt>Severity</dt><dd>{finding.severity}</dd></>}
          {finding.locationDescription && <><dt>Location</dt><dd>{finding.locationDescription}</dd></>}
          {finding.expertSuggestion && <><dt>Expert suggestion</dt><dd>{finding.expertSuggestion}</dd></>}
        </dl>
      </div>
      <fieldset className="cost-source" disabled={readOnly}>
        <legend>Cost source</legend>
        <label className="check-line"><input type="radio" name={`cost-${finding.id}`} checked={costSource === "quote"} onChange={() => onChange({ costSource: "quote", costReferenceKey: null })} /> Contractor quote</label>
        <label className="check-line"><input type="radio" name={`cost-${finding.id}`} checked={costSource === "estimate"} disabled={repairCostReferences.length === 0}
          onChange={() => onChange({ costSource: "estimate" })} /> Estimate from sourced reference table{repairCostReferences.length === 0 ? " (no sourced entries yet)" : ""}</label>
      </fieldset>
      <div className="field-grid">
        {costSource === "quote" ? (
          <label>Contractor quote (€)<input type="number" min="0" step="0.01" inputMode="decimal" disabled={readOnly} value={finding.quoteEur ?? ""} onChange={(e) => onChange({ quoteEur: num(e.target.value) })} /></label>
        ) : (
          <label>Reference estimate
            <select className="select" disabled={readOnly} value={finding.costReferenceKey ?? ""} onChange={(e) => onChange({ costReferenceKey: e.target.value || null })}>
              <option value="">Choose…</option>
              {repairCostReferences.map((r) => <option key={r.key} value={r.key}>{r.label} – {eur(r.amountEur)} {r.unit}</option>)}
            </select>
          </label>
        )}
        <label>Item age (years)<input type="number" min="0" step="0.5" inputMode="decimal" disabled={readOnly} value={finding.ageYears ?? ""} onChange={(e) => onChange({ ageYears: num(e.target.value) })} /></label>
        <label>Lifespan
          <select className="select" disabled={readOnly} value={finding.lifespanKey ?? ""} onChange={(e) => onChange({ lifespanKey: e.target.value })}>
            <option value="" disabled>Choose…</option>
            {austrianLifespans.map((item) => <option key={item.key} value={item.key}>{item.label}{item.years ? ` – ${item.years} years` : ""}</option>)}
          </select>
        </label>
        {lifespan?.years === null && (
          <label>Your lifespan (years)<input type="number" min="1" step="1" disabled={readOnly} value={finding.customLifespanYears ?? ""} onChange={(e) => onChange({ customLifespanYears: num(e.target.value) })} /></label>
        )}
      </div>
      {reference && <p className="subtle">Estimate · {reference.sourceName} · <a className="text-link" href={reference.sourceUrl} target="_blank" rel="noopener noreferrer">source</a> · retrieved {reference.retrievedOn}</p>}
      {lifespan && (
        <p className="subtle">
          Lifespan source: {statusText[lifespan.status]}
          {lifespan.sourceUrl && <> · <a className="text-link" href={lifespan.sourceUrl} target="_blank" rel="noopener noreferrer">{lifespan.sourceName}</a></>}
        </p>
      )}
      <p className="row-result">
        {line ? <>Maximum fair deduction: <strong>{eur(line.maxFairEur)}</strong> ({eur(line.quoteEur)} × {Math.round(line.ratioRemaining * 1000) / 10}% value remaining)</> : "Enter the cost, item age and lifespan to calculate."}
      </p>
    </article>
  );
}
