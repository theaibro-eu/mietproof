import { describe, expect, it } from "vitest";
import { austrianLifespans } from "@/data/austrianLifespans";
import { anfahrtBenchmark, austrianBenchmarks, benchmarkFor } from "@/lib/austrianBenchmarks";
import {
  ageFromYear, benchmarkEstimate, breakdownFor, chooseCost, costTotals, depositDeduction, isValidLaborHours, lifespanYearsFor,
  remainingDeposit, resolveEstimate, totalDeduction, webValuesRejection, type RepairPlan, type WebCostValues,
} from "@/lib/costing";

const plan: RepairPlan = { whatIsRequired: ["Fill crack", "Repaint"], materialsNeeded: ["Filler", "Paint"], trade: "painter", estimatedLaborHours: 2, quantity: 5, unit: "m2" };
const web: WebCostValues = { trade: "painter", labor_hours: 2, hourly_rate_eur: 60, callout_fee_eur: 50, materials_cost_eur: 30, materials_list: ["Filler", "Paint"], diy_cost_eur: 30 };
const link = [{ uri: "https://example.at/maler-preise", title: "Maler Preise" }];
const now = new Date("2026-06-01T00:00:00Z");

describe("Austrian benchmarks", () => {
  it("maps trades to the given unverified values", () => {
    expect(benchmarkFor("painter")?.hourly).toEqual({ min: 45, max: 85, median: 62 });
    expect(benchmarkFor("carpenter")?.hourly).toEqual({ min: 55, max: 105, median: 78 });
    expect(benchmarkFor("plumber")?.hourly).toEqual({ min: 58, max: 138, median: 90 });
    expect(benchmarkFor("electrician")?.hourly).toEqual({ min: 93, max: 158, median: 125 });
    expect(benchmarkFor("flooring")?.hourly).toBeNull();
    expect(benchmarkFor("cleaning")?.hourly).toBeNull();
    expect(benchmarkFor("other")).toBeNull();
    expect([anfahrtBenchmark.min, anfahrtBenchmark.max]).toEqual([35, 115]);
    expect(Object.values(austrianBenchmarks).every((b) => b.verified === false)).toBe(true);
  });
});

describe("cost totals", () => {
  it("pro = callout + hours × hourly(min/max) + materials; DIY = materials only", () => {
    const e = costTotals(resolveEstimate({ trade: "painter", laborHours: 2, web, sources: link, now })!);
    expect(e?.pro).toEqual([200, 200]);
    expect(e?.diy).toEqual([30, 30]);
    const b = costTotals(benchmarkEstimate("painter", 2, "", now)!);
    expect(b?.pro).toEqual([75 + 90, 75 + 170]);
    expect(b?.diy).toEqual([0, 0]);
  });
  it("rejects labor hours outside 0.25–40", () => {
    expect(isValidLaborHours(0.25)).toBe(true);
    expect(isValidLaborHours(40)).toBe(true);
    expect(isValidLaborHours(0.1)).toBe(false);
    expect(isValidLaborHours(41)).toBe(false);
    expect(benchmarkEstimate("painter", 80)).toBeNull();
  });
});

describe("web value validation and fallback", () => {
  it("accepts web values with a source and in-range hourly and call-out", () => {
    expect(webValuesRejection("painter", web, link)).toBeNull();
    const e = resolveEstimate({ trade: "painter", laborHours: 2, web, sources: link, now });
    expect(e?.origin).toBe("web");
    expect(e?.sources).toEqual(link);
  });
  it("falls back to the benchmark without a source link", () => {
    expect(webValuesRejection("painter", web, [])).toMatch(/source/);
    expect(resolveEstimate({ trade: "painter", laborHours: 2, web, sources: [{ uri: "not a url", title: "x" }], now })?.origin).toBe("benchmark");
  });
  it("allows ±25% around the benchmark range, no more", () => {
    expect(webValuesRejection("painter", { ...web, hourly_rate_eur: 45 * 0.75 }, link)).toBeNull();
    expect(webValuesRejection("painter", { ...web, hourly_rate_eur: 85 * 1.25 }, link)).toBeNull();
    expect(webValuesRejection("painter", { ...web, hourly_rate_eur: 85 * 1.26 }, link)).toMatch(/hourly/);
    expect(webValuesRejection("painter", { ...web, hourly_rate_eur: 0 }, link)).toMatch(/hourly/);
    expect(webValuesRejection("painter", { ...web, callout_fee_eur: 200 }, link)).toMatch(/call-out/);
  });
  it("uses the benchmark when the web step failed, and nothing for trades without a benchmark", () => {
    const e = resolveEstimate({ trade: "electrician", laborHours: 1, web: null, sources: [], now });
    expect(e?.origin).toBe("benchmark");
    expect(e?.hourlyEur).toEqual([93, 158]);
    expect(e?.calloutEur).toBe(anfahrtBenchmark.median);
    expect(resolveEstimate({ trade: "flooring", laborHours: 2, web, sources: link, now })).toBeNull();
  });
});

describe("chooseCost", () => {
  const estimate = costTotals(benchmarkEstimate("painter", 2, "", now)!);
  it("prefers the user's quote", () => {
    expect(chooseCost(200, estimate)).toEqual({ range: [200, 200], kind: "quote", origin: "quote", label: "Quote", sourceUrl: null });
  });
  it("labels benchmark and web origins", () => {
    expect(chooseCost(null, estimate)?.label).toBe("Unverified benchmark");
    const w = chooseCost(null, costTotals(resolveEstimate({ trade: "painter", laborHours: 2, web, sources: link, now })!));
    expect(w?.origin).toBe("web");
    expect(w?.sourceUrl).toBe(link[0].uri);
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
    const d = depositDeduction({ classification: "new_damage", cost: chooseCost(null, costTotals(benchmarkEstimate("painter", 2, "", now)!)), ageYears: 5, lifespanYears: 10 });
    expect(d.range).toEqual([82.5, 122.5]);
    expect(d.fairMax).toBe(122.5);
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
  const ctx = { lifespans: austrianLifespans, now };

  it("normal wear → €0 even when a cost exists", () => {
    expect(breakdownFor(base, ctx).deduction.range).toEqual([0, 0]);
  });
  it("change to new damage, age 3, lifespan 10 → Zeitwert from the benchmark range", () => {
    const b = breakdownFor({ ...base, classification: "NEW_DAMAGE", ageYears: 3 }, ctx);
    expect(b.cost?.origin).toBe("benchmark");
    expect(b.deduction.range).toEqual([115.5, 171.5]);
    expect(b.deduction.steps[0]).toBe("€165–€245 × (1 − 3/10) = €115.50–€171.50");
  });
  it("a stored web estimate is used when present", () => {
    const costEstimate = resolveEstimate({ trade: "painter", laborHours: 2, web, sources: link, now });
    const b = breakdownFor({ ...base, classification: "NEW_DAMAGE", ageYears: 3, costEstimate }, ctx);
    expect(b.cost?.origin).toBe("web");
    expect(b.deduction.range).toEqual([140, 140]);
  });
  it("a quote replaces the estimate", () => {
    const b = breakdownFor({ ...base, classification: "NEW_DAMAGE", ageYears: 3, quoteEur: 200 }, ctx);
    expect(b.cost?.label).toBe("Quote");
    expect(b.deduction.steps[0]).toBe("€200 × (1 − 3/10) = €140");
  });
  it("without a benchmark for the trade the user is asked for a quote", () => {
    expect(breakdownFor({ ...base, classification: "NEW_DAMAGE", ageYears: 3, repairPlan: { ...plan, trade: "flooring" } }, ctx).deduction.needs).toBe("cost");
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
