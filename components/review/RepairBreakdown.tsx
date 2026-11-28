"use client";

import { useEffect, useRef, useState } from "react";
import { austrianLifespans } from "@/data/austrianLifespans";
import { breakdownFor, eurText, rangeText, type Breakdown } from "@/lib/costing";
import type { Classification, RepairCostEstimate, RepairPlan } from "@/types/mietproof";

export interface BreakdownFields {
  classification: Classification;
  repairPlan?: RepairPlan | null;
  costEstimate?: RepairCostEstimate | null;
  quoteEur?: number | null;
  ageYears?: number | null;
  lifespanKey?: string | null;
  itemCategory?: string | null;
  customLifespanYears?: number | null;
  estimatedSize?: string | null;
  damageLabel?: string | null;
}

export type BreakdownPatch = Partial<Pick<BreakdownFields, "quoteEur" | "ageYears" | "lifespanKey" | "customLifespanYears" | "costEstimate">>;

export const AI_DISCLAIMER = "AI describes the damage. Amounts are calculated in code from a quote, cited web prices or an unverified benchmark, and Austrian rules.";

export function computeBreakdown(f: BreakdownFields, itemYears?: Record<string, number>): Breakdown {
  return breakdownFor({
    classification: f.classification,
    repairPlan: f.repairPlan ?? null,
    costEstimate: f.costEstimate ?? null,
    quoteEur: f.quoteEur ?? null,
    ageYears: f.ageYears ?? null,
    lifespanKey: f.lifespanKey ?? null,
    itemCategory: f.itemCategory ?? null,
    customLifespanYears: f.customLifespanYears ?? null,
  }, { lifespans: austrianLifespans, itemYears });
}

const inflight = new Map<string, Promise<RepairCostEstimate | null>>();

function fetchEstimate(f: BreakdownFields, plan: RepairPlan): Promise<RepairCostEstimate | null> {
  const body = { trade: plan.trade, itemCategory: f.itemCategory ?? "other", laborHours: plan.estimatedLaborHours, title: f.damageLabel ?? "", estimatedSize: f.estimatedSize ?? "", materialsNeeded: plan.materialsNeeded.slice(0, 12) };
  const key = JSON.stringify(body);
  let p = inflight.get(key);
  if (!p) {
    p = fetch("/api/estimate-repair-cost", { method: "POST", headers: { "Content-Type": "application/json" }, body: key })
      .then(async (res) => (res.ok ? ((await res.json()) as { estimate: RepairCostEstimate | null }).estimate : null))
      .catch(() => null);
    inflight.set(key, p);
  }
  return p;
}

export function deductionBadge(b: Breakdown): string {
  if (b.deduction.classification === "normal_wear") return "€0 · normal wear";
  if (b.deduction.classification === "pre_existing") return "€0 · already at Move-In";
  if (b.deduction.classification === "no_move_in_baseline") return "€0 · not valid as evidence";
  return b.deduction.needs === "nothing" ? `Deduction ${rangeText(b.deduction.range)}` : "Deduction: needs input";
}

const num = (raw: string) => (raw === "" ? null : Math.max(0, Number(raw)));
const tradeLabel: Record<RepairPlan["trade"], string> = { painter: "Painter (Maler)", plumber: "Plumber (Installateur)", carpenter: "Carpenter (Tischler)", electrician: "Electrician (Elektriker)", flooring: "Flooring (Bodenleger)", cleaning: "Cleaning (Reinigung)", other: "Other trade" };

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
  const [checking, setChecking] = useState(false);
  const requested = useRef(false);
  const wantsWeb = !readOnly && isNew && Boolean(plan) && !fields.costEstimate && fields.quoteEur == null;

  const latest = useRef({ fields, onChange });
  useEffect(() => { latest.current = { fields, onChange }; });

  useEffect(() => {
    const current = latest.current.fields;
    if (!wantsWeb || !current.repairPlan || requested.current) return;
    requested.current = true;
    let active = true;
    queueMicrotask(() => { if (active) setChecking(true); });
    void fetchEstimate(current, current.repairPlan).then((e) => {
      if (!active) return;
      setChecking(false);
      if (e) latest.current.onChange({ costEstimate: e });
    });
    return () => { active = false; requested.current = false; };
  }, [wantsWeb]);

  const origin = cost?.origin ?? null;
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
          <tr><th scope="row">Pro (contractor)</th><td>{origin === "quote" && cost ? `${rangeText(cost.range)} (quote)` : estimate ? rangeText(estimate.pro) : "Enter a quote"}</td></tr>
          <tr><th scope="row">DIY (materials only)</th><td>{estimate ? (estimate.materials > 0 ? eurText(estimate.materials) : "Not included") : "—"}</td></tr>
          <tr><th scope="row">Cost source</th><td>
            {origin === "quote" && <span className="origin-tag">Quote</span>}
            {origin === "web" && <><span className="origin-tag">Web</span>{estimate && estimate.sources.length > 0 && <ul className="source-links">{estimate.sources.map((s) => <li key={s.uri}><a className="text-link" href={s.uri} target="_blank" rel="noopener noreferrer">{s.title}</a></li>)}</ul>}</>}
            {origin === "benchmark" && <span className="origin-tag unverified">Benchmark · unverified</span>}
            {!origin && (checking ? "Checking current prices…" : "No benchmark for this trade – enter a quote")}
          </td></tr>
        </tbody>
      </table>
      {estimate && <p className="subtle">Estimate = call-out {eurText(estimate.callout)} + {estimate.hours} h × {rangeText(estimate.hourly)}/h + materials {eurText(estimate.materials)}{origin === "quote" ? " (replaced by your quote)" : ""}</p>}
      {estimate && origin !== "quote" && estimate.note && <p className="subtle">{estimate.note}</p>}
      {checking && origin === "benchmark" && <p className="save-status" role="status"><span className="spinner" /> Checking current web prices…</p>}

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
        {deduction.classification === "no_move_in_baseline" ? <p className="no-baseline-badge" role="note">⚠ {deduction.reason}</p> : <p>{deduction.reason}</p>}
        {deduction.classification === "pre_existing" && moveInPhotoUrl && <p><a className="text-link" href={moveInPhotoUrl} target="_blank" rel="noopener noreferrer">See the Move-In photo</a></p>}
        {deduction.steps.map((s) => <p key={s} className="maths-line">{s}</p>)}
        {isNew && deduction.needs === "nothing" && <p>Fair maximum: <strong>{`€${deduction.fairMax}`}</strong></p>}
        {isNew && lifespan && <p className="subtle">Lifespan source: {lifespan.sourceUrl ? <a className="text-link" href={lifespan.sourceUrl} target="_blank" rel="noopener noreferrer">{lifespan.sourceName}</a> : lifespan.sourceName}{lifespan.sourceDate ? ` (${lifespan.sourceDate})` : ""}</p>}
      </div>
      <p className="ai-disclaimer">{AI_DISCLAIMER}</p>
    </details>
  );
}
