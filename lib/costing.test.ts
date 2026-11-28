import { describe, expect, it } from "vitest";
import { sourcedRates, type RateRow } from "@/data/atRates";
import { austrianLifespans } from "@/data/austrianLifespans";
import {
  ageFromYear, breakdownFor, chooseCost, depositDeduction, estimateCost, isValidLaborHours, lifespanYearsFor,
  remainingDeposit, totalDeduction, type RepairPlan,
} from "@/lib/costing";

const row: RateRow = {
  trade: "painter", hourly_rate_eur_min: 50, hourly_rate_eur_max: 70, callout_eur: 40,
  material_unit: "m2", material_cost_per_unit_min: 2, material_cost_per_unit_max: 4,
  source_name: "Test source", source_url: "https://example.org/rates", source_date: "2026-01-15",
};
const plan: RepairPlan = { whatIsRequired: ["Fill crack", "Repaint"], materialsNeeded: ["Filler", "Paint"], trade: "painter", estimatedLaborHours: 2, quantity: 5, unit: "m2" };

describe("rate table", () => {
  it("rejects rows without a real source", () => {
    expect(sourcedRates([row])).toHaveLength(1);
    expect(sourcedRates([{ ...row, source_url: "" }])).toHaveLength(0);
    expect(sourcedRates([{ ...row, source_name: " " }])).toHaveLength(0);
    expect(sourcedRates([{ ...row, source_date: "recently" }])).toHaveLength(0);
    expect(sourcedRates([{ ...row, hourly_rate_eur_max: 10 }])).toHaveLength(0);
  });
});

describe("estimateCost", () => {
  it("pro = callout + hours × rate + quantity × material; diy = materials", () => {
    const e = estimateCost(plan, [row]);
    expect(e?.diy).toEqual([10, 20]);
    expect(e?.pro).toEqual([40 + 100 + 10, 40 + 140 + 20]);
  });
  it("returns null when the trade has no sourced row", () => {
    expect(estimateCost({ ...plan, trade: "plumber" }, [row])).toBeNull();
    expect(estimateCost(plan, [{ ...row, source_url: "" }])).toBeNull();
  });
  it("rejects labor hours outside 0.25–40", () => {
    expect(isValidLaborHours(0.25)).toBe(true);
    expect(isValidLaborHours(40)).toBe(true);
    expect(isValidLaborHours(0.1)).toBe(false);
    expect(isValidLaborHours(41)).toBe(false);
    expect(estimateCost({ ...plan, estimatedLaborHours: 80 }, [row])).toBeNull();
  });
});

describe("chooseCost", () => {
  const estimate = estimateCost(plan, [row]);
  it("prefers the user's quote", () => {
    expect(chooseCost(200, estimate)).toEqual({ range: [200, 200], kind: "quote", label: "Quote", sourceUrl: null });
  });
  it("falls back to the cited estimate", () => {
    const c = chooseCost(null, estimate);
    expect(c?.kind).toBe("estimate");
    expect(c?.label).toBe("Estimate (Test source, 2026-01-15)");
  });
  it("returns null with neither", () => expect(chooseCost(null, null)).toBeNull());
});

describe("depositDeduction", () => {
  const quote = chooseCost(200, null);
  it("normal wear costs €0 with a reason", () => {
    const d = depositDeduction({ classification: "normal_wear", cost: quote, ageYears: 3, lifespanYears: 10 });
    expect(d.range).toEqual([0, 0]);
    expect(d.reason).toMatch(/gewöhnliche Abnützung/);
  });
  it("pre-existing costs €0", () => {
    expect(depositDeduction({ classification: "pre_existing", cost: quote, ageYears: 3, lifespanYears: 10 }).fairMax).toBe(0);
  });
  it("new damage uses Zeitwert: €200 × (1 − 3/10) = €140", () => {
    const d = depositDeduction({ classification: "new_damage", cost: quote, ageYears: 3, lifespanYears: 10 });
    expect(d.range).toEqual([140, 140]);
    expect(d.fairMax).toBe(140);
    expect(d.steps[0]).toBe("€200 × (1 − 3/10) = €140");
  });
  it("uses the upper bound of an estimate range as fair maximum", () => {
    const d = depositDeduction({ classification: "new_damage", cost: chooseCost(null, estimateCost(plan, [row])), ageYears: 5, lifespanYears: 10 });
    expect(d.range).toEqual([75, 100]);
    expect(d.fairMax).toBe(100);
  });
  it("never goes below €0 when the lifespan is exceeded", () => {
    expect(depositDeduction({ classification: "new_damage", cost: quote, ageYears: 12, lifespanYears: 10 }).range).toEqual([0, 0]);
  });
  it("asks for missing inputs instead of guessing", () => {
    expect(depositDeduction({ classification: "new_damage", cost: null, ageYears: 3, lifespanYears: 10 }).needs).toBe("cost");
    expect(depositDeduction({ classification: "new_damage", cost: quote, ageYears: null, lifespanYears: 10 }).needs).toBe("age");
    expect(depositDeduction({ classification: "new_damage", cost: quote, ageYears: 3, lifespanYears: null }).needs).toBe("lifespan");
  });
});

describe("totals", () => {
  const d = (n: number) => ({ classification: "new_damage" as const, range: [n, n] as [number, number], fairMax: n, reason: "", steps: [], needs: "nothing" as const });
  it("sums confirmed damages only", () => {
    expect(totalDeduction([{ confirmed: true, deduction: d(140) }, { confirmed: false, deduction: d(500) }, { confirmed: true, deduction: d(10) }])).toEqual([150, 150]);
  });
  it("remaining deposit is deposit minus deduction, never negative", () => {
    expect(remainingDeposit(1000, [100, 150])).toEqual([850, 900]);
    expect(remainingDeposit(100, [150, 150])).toEqual([0, 0]);
    expect(remainingDeposit(null, [1, 1])).toBeNull();
  });
});

describe("helpers", () => {
  it("lifespan from table, or the user's value for user-set rows", () => {
    expect(lifespanYearsFor(austrianLifespans.find((l) => l.key === "wall_paint"), null)).toBe(8);
    expect(lifespanYearsFor(austrianLifespans.find((l) => l.key === "floor_user"), 10)).toBe(10);
    expect(lifespanYearsFor(austrianLifespans.find((l) => l.key === "floor_user"), null)).toBeNull();
  });
  it("age from install/paint year", () => {
    expect(ageFromYear(2023, new Date("2026-06-01"))).toBe(3);
    expect(ageFromYear(2030, new Date("2026-06-01"))).toBeNull();
    expect(ageFromYear(null)).toBeNull();
  });
});

describe("breakdownFor (wardrobe crack scenario)", () => {
  const base = { classification: "NORMAL_WEAR" as const, repairPlan: plan, quoteEur: null, ageYears: null, lifespanKey: "floor_user", itemCategory: "other", customLifespanYears: 10 };
  const ctx = { rates: [row], lifespans: austrianLifespans };

  it("normal wear → €0 even when a cost exists", () => {
    expect(breakdownFor(base, ctx).deduction.range).toEqual([0, 0]);
  });
  it("change to new damage, age 3, lifespan 10 → Zeitwert from the estimate range", () => {
    const b = breakdownFor({ ...base, classification: "NEW_DAMAGE", ageYears: 3 }, ctx);
    expect(b.cost?.kind).toBe("estimate");
    expect(b.deduction.range).toEqual([105, 140]);
    expect(b.deduction.steps[0]).toBe("€150–€200 × (1 − 3/10) = €105–€140");
  });
  it("a quote replaces the estimate", () => {
    const b = breakdownFor({ ...base, classification: "NEW_DAMAGE", ageYears: 3, quoteEur: 200 }, ctx);
    expect(b.cost?.label).toBe("Quote");
    expect(b.deduction.steps[0]).toBe("€200 × (1 − 3/10) = €140");
  });
  it("without a sourced rate the user is asked for a quote", () => {
    expect(breakdownFor({ ...base, classification: "NEW_DAMAGE", ageYears: 3 }, { ...ctx, rates: [] }).deduction.needs).toBe("cost");
  });
  it("pre-fills the age from Property setup and lets the user override it", () => {
    const withYears = { ...ctx, itemYears: { wall_paint: 2023 }, now: new Date("2026-06-01") };
    const prefilled = breakdownFor({ ...base, classification: "NEW_DAMAGE", lifespanKey: "wall_paint", quoteEur: 160 }, withYears);
    expect(prefilled.ageYears).toBe(3);
    expect(prefilled.ageSource).toBe("property_setup");
    expect(prefilled.deduction.range).toEqual([100, 100]);
    expect(breakdownFor({ ...base, classification: "NEW_DAMAGE", lifespanKey: "wall_paint", quoteEur: 160, ageYears: 4 }, withYears).ageSource).toBe("entered");
  });
});
