import { sourcedRates, type RateRow } from "@/data/atRates";
import type { LifespanEntry, RateUnit, RepairPlan, ZeitwertLine } from "@/types/mietproof";

export type DamageClass = "normal_wear" | "pre_existing" | "new_damage";
export type Range = [number, number];
export type { RepairPlan };

export interface CostEstimate {
  pro: Range;
  diy: Range;
  callout: number;
  hours: number;
  hourly: Range;
  materialPerUnit: Range;
  quantity: number;
  unit: RateUnit;
  sourceName: string;
  sourceUrl: string;
  sourceDate: string;
}

export interface ChosenCost {
  range: Range;
  kind: "quote" | "estimate";
  label: string;
  sourceUrl: string | null;
}

export interface Deduction {
  classification: DamageClass;
  range: Range;
  fairMax: number;
  reason: string;
  steps: string[];
  needs: "nothing" | "cost" | "age" | "lifespan";
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const eurText = (n: number) => `€${Number.isInteger(n) ? n : n.toFixed(2)}`;
const rangeText = ([a, b]: Range) => (a === b ? eurText(a) : `${eurText(a)}–${eurText(b)}`);

export const LABOR_HOURS_MIN = 0.25;
export const LABOR_HOURS_MAX = 40;

export function isValidLaborHours(hours: number): boolean {
  return Number.isFinite(hours) && hours >= LABOR_HOURS_MIN && hours <= LABOR_HOURS_MAX;
}

/** pro = callout + hours × hourly + quantity × material; diy = materials only. Null when the trade has no sourced row. */
export function estimateCost(plan: RepairPlan, rows: RateRow[]): CostEstimate | null {
  if (!isValidLaborHours(plan.estimatedLaborHours) || !(plan.quantity >= 0)) return null;
  const row = sourcedRates(rows).find((r) => r.trade === plan.trade);
  if (!row) return null;
  const qty = row.material_unit === plan.unit ? plan.quantity : 0;
  const diy: Range = [round2(qty * row.material_cost_per_unit_min), round2(qty * row.material_cost_per_unit_max)];
  const pro: Range = [
    round2(row.callout_eur + plan.estimatedLaborHours * row.hourly_rate_eur_min + diy[0]),
    round2(row.callout_eur + plan.estimatedLaborHours * row.hourly_rate_eur_max + diy[1]),
  ];
  return {
    pro, diy, callout: row.callout_eur, hours: plan.estimatedLaborHours,
    hourly: [row.hourly_rate_eur_min, row.hourly_rate_eur_max],
    materialPerUnit: [row.material_cost_per_unit_min, row.material_cost_per_unit_max],
    quantity: qty, unit: row.material_unit,
    sourceName: row.source_name, sourceUrl: row.source_url, sourceDate: row.source_date,
  };
}

/** A user quote always wins over the estimate. */
export function chooseCost(quoteEur: number | null, estimate: CostEstimate | null): ChosenCost | null {
  if (quoteEur !== null && Number.isFinite(quoteEur) && quoteEur >= 0) {
    return { range: [round2(quoteEur), round2(quoteEur)], kind: "quote", label: "Quote", sourceUrl: null };
  }
  if (estimate) {
    return { range: estimate.pro, kind: "estimate", label: `Estimate (${estimate.sourceName}, ${estimate.sourceDate})`, sourceUrl: estimate.sourceUrl };
  }
  return null;
}

export function lifespanYearsFor(lifespan: LifespanEntry | undefined, customYears: number | null): number | null {
  const years = lifespan?.years ?? customYears;
  return years && years > 0 ? years : null;
}

/** Austrian rules: normal wear and documented pre-existing damage cost €0; new damage is charged at Zeitwert. */
export function depositDeduction(input: { classification: DamageClass; cost: ChosenCost | null; ageYears: number | null; lifespanYears: number | null }): Deduction {
  const { classification, cost, ageYears, lifespanYears } = input;
  const zero = (reason: string): Deduction => ({ classification, range: [0, 0], fairMax: 0, reason, steps: ["€0"], needs: "nothing" });
  if (classification === "normal_wear") return zero("Normal wear (gewöhnliche Abnützung) is covered by the rent – the tenant does not pay (§ 1111 ABGB).");
  if (classification === "pre_existing") return zero("Already documented at Move-In – not caused by this tenant.");
  const pending = (needs: Deduction["needs"], reason: string): Deduction => ({ classification, range: [0, 0], fairMax: 0, reason, steps: [], needs });
  if (!cost) return pending("cost", "Enter a quote to calculate the deduction.");
  if (ageYears === null || !Number.isFinite(ageYears) || ageYears < 0) return pending("age", "Enter the item age to calculate the deduction.");
  if (lifespanYears === null) return pending("lifespan", "Choose a lifespan to calculate the deduction.");
  const factor = Math.max(0, 1 - ageYears / lifespanYears);
  const range: Range = [round2(cost.range[0] * factor), round2(cost.range[1] * factor)];
  const steps = [
    `${rangeText(cost.range)} × (1 − ${ageYears}/${lifespanYears}) = ${rangeText(range)}`,
    ...(factor === 0 ? [`The item has reached its lifespan (${lifespanYears} years), so its value is €0.`] : []),
  ];
  return { classification, range, fairMax: range[1], reason: "New damage: charged at depreciated value (Zeitwert).", steps, needs: "nothing" };
}

export function totalDeduction(lines: { confirmed: boolean; deduction: Deduction }[]): Range {
  return lines.filter((l) => l.confirmed).reduce<Range>((acc, l) => [round2(acc[0] + l.deduction.range[0]), round2(acc[1] + l.deduction.range[1])], [0, 0]);
}

export function remainingDeposit(depositEur: number | null, total: Range): Range | null {
  if (depositEur === null || !Number.isFinite(depositEur) || depositEur < 0) return null;
  return [round2(Math.max(0, depositEur - total[1])), round2(Math.max(0, depositEur - total[0]))];
}

export function ageFromYear(year: number | null | undefined, now = new Date()): number | null {
  if (!year || !Number.isFinite(year) || year > now.getFullYear()) return null;
  return now.getFullYear() - year;
}

const CLASS_MAP = { NORMAL_WEAR: "normal_wear", PRE_EXISTING: "pre_existing", NEW_DAMAGE: "new_damage" } as const;
export const toDamageClass = (c: keyof typeof CLASS_MAP): DamageClass => CLASS_MAP[c];
export const fromDamageClass = (c: DamageClass) => (Object.keys(CLASS_MAP) as (keyof typeof CLASS_MAP)[]).find((k) => CLASS_MAP[k] === c) ?? "NORMAL_WEAR";

export interface BreakdownInput {
  classification: keyof typeof CLASS_MAP;
  repairPlan: RepairPlan | null;
  quoteEur: number | null;
  ageYears: number | null;
  lifespanKey: string | null;
  itemCategory: string | null;
  customLifespanYears: number | null;
}

export interface Breakdown {
  lifespan: LifespanEntry | undefined;
  lifespanYears: number | null;
  ageYears: number | null;
  ageSource: "entered" | "property_setup" | null;
  estimate: CostEstimate | null;
  cost: ChosenCost | null;
  deduction: Deduction;
}

/** Single source of truth for card, settlement, claim API and PDF. */
export function breakdownFor(input: BreakdownInput, ctx: { rates: RateRow[]; lifespans: LifespanEntry[]; itemYears?: Record<string, number>; now?: Date }): Breakdown {
  const key = input.lifespanKey ?? (ctx.lifespans.some((l) => l.key === input.itemCategory) ? input.itemCategory : null);
  const lifespan = key ? ctx.lifespans.find((l) => l.key === key) : undefined;
  const lifespanYears = lifespanYearsFor(lifespan, input.customLifespanYears);
  const prefilled = key ? ageFromYear(ctx.itemYears?.[key], ctx.now) : null;
  const ageYears = input.ageYears ?? prefilled;
  const estimate = input.repairPlan ? estimateCost(input.repairPlan, ctx.rates) : null;
  const cost = chooseCost(input.quoteEur, estimate);
  const deduction = depositDeduction({ classification: toDamageClass(input.classification), cost, ageYears, lifespanYears });
  return { lifespan, lifespanYears, ageYears, ageSource: input.ageYears !== null ? "entered" : prefilled !== null ? "property_setup" : null, estimate, cost, deduction };
}

/** Settlement/claim line for a new damage whose deduction is fully computed; null otherwise. */
export function breakdownToLine(id: string, label: string, b: Breakdown): ZeitwertLine | null {
  if (b.deduction.classification !== "new_damage" || b.deduction.needs !== "nothing" || !b.cost || b.ageYears === null || b.lifespanYears === null) return null;
  const quote = b.cost.range[1];
  return {
    entryId: id,
    label,
    quoteEur: quote,
    ageYears: b.ageYears,
    lifespanYears: b.lifespanYears,
    ratioRemaining: Math.max(0, 1 - b.ageYears / b.lifespanYears),
    maxFairEur: b.deduction.fairMax,
    savedEur: round2(quote - b.deduction.fairMax),
    sourceName: b.lifespan?.sourceName ?? "User input",
    sourceUrl: b.lifespan?.sourceUrl ?? "",
    status: b.lifespan?.years == null ? "user_set" : b.lifespan.status,
  };
}

export { rangeText };
