import { anfahrtBenchmark, benchmarkFor, withinTolerance } from "@/lib/austrianBenchmarks";
import type { CostSourceLink, LifespanEntry, RepairCostEstimate, RepairPlan, Trade, ZeitwertLine } from "@/types/mietproof";

export type DamageClass = "normal_wear" | "pre_existing" | "new_damage" | "no_move_in_baseline";

export const NO_BASELINE_TEXT = "Not valid as evidence: this area/item was not documented in the Move-In report, so it cannot support a deposit deduction.";
export type Range = [number, number];
export type { RepairPlan };

export interface CostEstimate {
  pro: Range;
  diy: Range;
  callout: number;
  hours: number;
  hourly: Range;
  materials: number;
  materialsList: string[];
  origin: "web" | "benchmark";
  verified: boolean;
  sources: CostSourceLink[];
  note: string;
}

export interface ChosenCost {
  range: Range;
  kind: "quote" | "estimate";
  origin: "quote" | "web" | "benchmark";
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

/** pro = callout + hours × hourly(min/max) + materials; DIY = materials only. */
export function costTotals(e: RepairCostEstimate): CostEstimate | null {
  if (!isValidLaborHours(e.laborHours) || !(e.materialsEur >= 0) || !(e.calloutEur >= 0) || !(e.hourlyEur[0] >= 0) || e.hourlyEur[1] < e.hourlyEur[0]) return null;
  const materials = round2(e.materialsEur);
  const pro: Range = [round2(e.calloutEur + e.laborHours * e.hourlyEur[0] + materials), round2(e.calloutEur + e.laborHours * e.hourlyEur[1] + materials)];
  return {
    pro, diy: [materials, materials], callout: e.calloutEur, hours: e.laborHours, hourly: e.hourlyEur, materials, materialsList: e.materialsList,
    origin: e.origin, verified: e.verified, sources: e.sources, note: e.note,
  };
}

/** Fallback from lib/austrianBenchmarks.ts: hourly min–max for the trade plus the Anfahrt median. Null when the trade has no benchmark. */
export function benchmarkEstimate(trade: Trade, laborHours: number, reason = "", now = new Date()): RepairCostEstimate | null {
  const b = benchmarkFor(trade);
  if (!b?.hourly || !isValidLaborHours(laborHours)) return null;
  return {
    origin: "benchmark", trade, laborHours, hourlyEur: [b.hourly.min, b.hourly.max], calloutEur: anfahrtBenchmark.median,
    materialsEur: 0, materialsList: [], sources: [], verified: false,
    note: `Unverified benchmark: ${b.label} €${b.hourly.min}–€${b.hourly.max}/h (median €${b.hourly.median}), Anfahrt €${anfahrtBenchmark.median}. Materials not included.${reason ? ` ${reason}` : ""}`,
    createdAt: now.toISOString(),
  };
}

export interface WebCostValues {
  trade: string;
  labor_hours: number;
  hourly_rate_eur: number;
  callout_fee_eur: number;
  materials_cost_eur: number;
  materials_list: string[];
  diy_cost_eur: number;
}

const isWebUrl = (uri: string) => /^https?:\/\/\S+$/.test(uri);

/** Web values count only with at least one source link and hourly/call-out inside the benchmark range ±25%. Returns a reason when rejected. */
export function webValuesRejection(trade: Trade, web: WebCostValues | null, sources: CostSourceLink[]): string | null {
  if (!web) return "No web estimate was available.";
  if (!sources.some((s) => isWebUrl(s.uri))) return "The web estimate had no source link.";
  const b = benchmarkFor(trade);
  if (!b?.hourly) return "No benchmark exists to check the web estimate against.";
  if (!withinTolerance(web.hourly_rate_eur, b.hourly)) return `The web hourly rate (€${web.hourly_rate_eur}) was outside the plausible range.`;
  if (!withinTolerance(web.callout_fee_eur, anfahrtBenchmark)) return `The web call-out fee (€${web.callout_fee_eur}) was outside the plausible range.`;
  if (!(web.materials_cost_eur >= 0) || !Number.isFinite(web.materials_cost_eur)) return "The web materials cost was invalid.";
  return null;
}

/** Chooses web values when they pass validation, otherwise the benchmark. Hours come from the AI repair plan when valid. */
export function resolveEstimate(input: { trade: Trade; laborHours: number | null; web: WebCostValues | null; sources: CostSourceLink[]; now?: Date }): RepairCostEstimate | null {
  const now = input.now ?? new Date();
  const hours = input.laborHours !== null && isValidLaborHours(input.laborHours) ? input.laborHours
    : input.web && isValidLaborHours(input.web.labor_hours) ? input.web.labor_hours : null;
  if (hours === null) return null;
  const rejection = webValuesRejection(input.trade, input.web, input.sources);
  if (!rejection && input.web) {
    const web = input.web;
    return {
      origin: "web", trade: input.trade, laborHours: hours, hourlyEur: [round2(web.hourly_rate_eur), round2(web.hourly_rate_eur)],
      calloutEur: round2(web.callout_fee_eur), materialsEur: round2(web.materials_cost_eur), materialsList: web.materials_list.slice(0, 12),
      sources: input.sources.filter((s) => isWebUrl(s.uri)).slice(0, 6), verified: true,
      note: "Web estimate from cited pages, checked against the Austrian benchmark range.", createdAt: now.toISOString(),
    };
  }
  return benchmarkEstimate(input.trade, hours, rejection ?? "", now);
}

/** A user quote always wins over the estimate. */
export function chooseCost(quoteEur: number | null, estimate: CostEstimate | null): ChosenCost | null {
  if (quoteEur !== null && Number.isFinite(quoteEur) && quoteEur >= 0) {
    return { range: [round2(quoteEur), round2(quoteEur)], kind: "quote", origin: "quote", label: "Quote", sourceUrl: null };
  }
  if (estimate) {
    return estimate.origin === "web"
      ? { range: estimate.pro, kind: "estimate", origin: "web", label: "Web estimate", sourceUrl: estimate.sources[0]?.uri ?? null }
      : { range: estimate.pro, kind: "estimate", origin: "benchmark", label: "Unverified benchmark", sourceUrl: null };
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
  if (classification === "no_move_in_baseline") return zero(NO_BASELINE_TEXT);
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

const CLASS_MAP = { NORMAL_WEAR: "normal_wear", PRE_EXISTING: "pre_existing", NEW_DAMAGE: "new_damage", NO_MOVE_IN_BASELINE: "no_move_in_baseline" } as const;
export const toDamageClass = (c: keyof typeof CLASS_MAP): DamageClass => CLASS_MAP[c];
export const fromDamageClass = (c: DamageClass) => (Object.keys(CLASS_MAP) as (keyof typeof CLASS_MAP)[]).find((k) => CLASS_MAP[k] === c) ?? "NORMAL_WEAR";

export interface BreakdownInput {
  classification: keyof typeof CLASS_MAP;
  repairPlan: RepairPlan | null;
  costEstimate?: RepairCostEstimate | null;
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
export function breakdownFor(input: BreakdownInput, ctx: { lifespans: LifespanEntry[]; itemYears?: Record<string, number>; now?: Date }): Breakdown {
  const key = input.lifespanKey ?? (ctx.lifespans.some((l) => l.key === input.itemCategory) ? input.itemCategory : null);
  const lifespan = key ? ctx.lifespans.find((l) => l.key === key) : undefined;
  const lifespanYears = lifespanYearsFor(lifespan, input.customLifespanYears);
  const prefilled = key ? ageFromYear(ctx.itemYears?.[key], ctx.now) : null;
  const ageYears = input.ageYears ?? prefilled;
  const stored = input.costEstimate ?? (input.repairPlan ? benchmarkEstimate(input.repairPlan.trade, input.repairPlan.estimatedLaborHours, "", ctx.now) : null);
  const estimate = stored ? costTotals(stored) : null;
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
