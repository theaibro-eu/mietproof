"use client";

import { atRates } from "@/data/atRates";
import { austrianLifespans } from "@/data/austrianLifespans";
import { breakdownFor, rangeText, type Breakdown } from "@/lib/costing";
import type { Classification, RepairPlan } from "@/types/mietproof";

export interface BreakdownFields {
  classification: Classification;
  repairPlan?: RepairPlan | null;
  quoteEur?: number | null;
  ageYears?: number | null;
  lifespanKey?: string | null;
  itemCategory?: string | null;
  customLifespanYears?: number | null;
  estimatedSize?: string | null;
}

export type BreakdownPatch = Partial<Pick<BreakdownFields, "quoteEur" | "ageYears" | "lifespanKey" | "customLifespanYears">>;

export const AI_DISCLAIMER = "AI describes the damage. Amounts are calculated from cited rates and Austrian rules.";

export function computeBreakdown(f: BreakdownFields, itemYears?: Record<string, number>): Breakdown {
  return breakdownFor({
    classification: f.classification,
    repairPlan: f.repairPlan ?? null,
    quoteEur: f.quoteEur ?? null,
    ageYears: f.ageYears ?? null,
    lifespanKey: f.lifespanKey ?? null,
    itemCategory: f.itemCategory ?? null,
    customLifespanYears: f.customLifespanYears ?? null,
  }, { rates: atRates, lifespans: austrianLifespans, itemYears });
}

export function deductionBadge(b: Breakdown): string {
  if (b.deduction.classification === "normal_wear") return "€0 · normal wear";
  if (b.deduction.classification === "pre_existing") return "€0 · already at Move-In";
  return b.deduction.needs === "nothing" ? `Deduction ${rangeText(b.deduction.range)}` : "Deduction: needs input";
}

const num = (raw: string) => (raw === "" ? null : Math.max(0, Number(raw)));
const tradeLabel: Record<RepairPlan["trade"], string> = { painter: "Painter", plumber: "Plumber", carpenter: "Carpenter", flooring: "Flooring", cleaning: "Cleaning", other: "Other trade" };

export function RepairBreakdown({ fields, breakdown, readOnly, moveInPhotoUrl, onChange, open = false }: {
  fields: BreakdownFields;
  breakdown: Breakdown;
  readOnly: boolean;
  moveInPhotoUrl?: string | null;
  onChange: (patch: BreakdownPatch) => void;
  open?: boolean;
}) {
  const plan = fields.repairPlan ?? null;
  const { estimate, cost, deduction, lifespan } = breakdown;
  const isNew = deduction.classification === "new_damage";
  return (
    <details className="repair-breakdown" open={open}>
      <summary>Repair breakdown</summary>
      {plan ? (
        <div className="repair-plan">
          <p><strong>Trade:</strong> {tradeLabel[plan.trade]} · <strong>Hours:</strong> {plan.estimatedLaborHours} · <strong>Quantity:</strong> {plan.quantity} {plan.unit}{fields.estimatedSize ? ` · Size: ${fields.estimatedSize}` : ""}</p>
          <p className="breakdown-heading">What is required</p>
          <ol>{plan.whatIsRequired.map((step, i) => <li key={`${step}-${i}`}>{step}</li>)}</ol>
          {plan.materialsNeeded.length > 0 && <><p className="breakdown-heading">Materials</p><ul>{plan.materialsNeeded.map((m, i) => <li key={`${m}-${i}`}>{m}</li>)}</ul></>}
        </div>
      ) : <p className="subtle">No repair plan from the AI. Enter a contractor quote below.</p>}

      <table className="cost-table">
        <tbody>
          <tr><th scope="row">Pro (contractor)</th><td>{estimate ? rangeText(estimate.pro) : "Enter a quote"}</td></tr>
          <tr><th scope="row">DIY materials (info)</th><td>{estimate ? rangeText(estimate.diy) : "—"}</td></tr>
          <tr><th scope="row">Cost source</th><td>{cost ? (cost.sourceUrl ? <a className="text-link" href={cost.sourceUrl} target="_blank" rel="noopener noreferrer">{cost.label}</a> : cost.label) : "No sourced rate for this trade – enter a quote"}</td></tr>
        </tbody>
      </table>
      {estimate && <p className="subtle">Estimate = callout €{estimate.callout} + {estimate.hours} h × {rangeText(estimate.hourly)}/h + {estimate.quantity} {estimate.unit} × {rangeText(estimate.materialPerUnit)}</p>}

      <div className="field-grid breakdown-fields">
        <label>Enter contractor quote (€)
          <input type="number" min="0" step="0.01" inputMode="decimal" disabled={readOnly} value={fields.quoteEur ?? ""} onChange={(e) => onChange({ quoteEur: num(e.target.value) })} />
        </label>
        {isNew && (
          <>
            <label>Item age (years){breakdown.ageSource === "property_setup" && <span className="subtle"> · from Property setup</span>}
              <input type="number" min="0" step="0.5" inputMode="decimal" disabled={readOnly} value={fields.ageYears ?? breakdown.ageYears ?? ""} onChange={(e) => onChange({ ageYears: num(e.target.value) })} />
            </label>
            <label>Lifespan
              <select className="select" disabled={readOnly} value={fields.lifespanKey ?? lifespan?.key ?? ""} onChange={(e) => onChange({ lifespanKey: e.target.value || null })}>
                <option value="">Choose…</option>
                {austrianLifespans.map((l) => <option key={l.key} value={l.key}>{l.label}{l.years ? ` – ${l.years} years` : " – enter years"}</option>)}
              </select>
            </label>
            {lifespan?.years === null && (
              <label>Lifespan (years, entered by you)
                <input type="number" min="1" step="1" disabled={readOnly} value={fields.customLifespanYears ?? ""} onChange={(e) => onChange({ customLifespanYears: num(e.target.value) })} />
              </label>
            )}
          </>
        )}
      </div>

      <div className="deduction-maths">
        <p className="breakdown-heading">Deposit deduction</p>
        <p>{deduction.reason}</p>
        {deduction.classification === "pre_existing" && moveInPhotoUrl && <p><a className="text-link" href={moveInPhotoUrl} target="_blank" rel="noopener noreferrer">See the Move-In photo</a></p>}
        {deduction.steps.map((s) => <p key={s} className="maths-line">{s}</p>)}
        {isNew && deduction.needs === "nothing" && <p>Fair maximum: <strong>{`€${deduction.fairMax}`}</strong></p>}
        {isNew && lifespan && <p className="subtle">Lifespan source: {lifespan.sourceUrl ? <a className="text-link" href={lifespan.sourceUrl} target="_blank" rel="noopener noreferrer">{lifespan.sourceName}</a> : lifespan.sourceName}{lifespan.sourceDate ? ` (${lifespan.sourceDate})` : ""}</p>}
      </div>
      <p className="ai-disclaimer">{AI_DISCLAIMER}</p>
    </details>
  );
}
