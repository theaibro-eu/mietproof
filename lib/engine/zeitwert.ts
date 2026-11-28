import type { Entry, LifespanEntry, ZeitwertLine } from "@/types/mietproof";

export function maxFairDeduction(
  quoteEur: number,
  ageYears: number,
  lifespanYears: number,
): number {
  if (quoteEur < 0 || ageYears < 0 || lifespanYears <= 0) {
    throw new RangeError("Quote and age must be non-negative and lifespan must be positive.");
  }

  return round2(quoteEur * Math.max(0, (lifespanYears - ageYears) / lifespanYears));
}

export function computeLines(
  entries: Entry[],
  lifespans: LifespanEntry[],
  labels: Record<string, string> = {},
): ZeitwertLine[] {
  return entries.flatMap((entry) => {
    if (
      !entry.confirmed ||
      entry.classification !== "NEW_DAMAGE" ||
      entry.repairQuoteEur === null ||
      entry.itemAgeYears === null ||
      !entry.lifespanKey
    ) {
      return [];
    }

    const lifespan = lifespans.find((item) => item.key === entry.lifespanKey);
    if (!lifespan || lifespan.years === null || lifespan.years <= 0) return [];

    const maxFairEur = maxFairDeduction(
      entry.repairQuoteEur,
      entry.itemAgeYears,
      lifespan.years,
    );

    return [{
      entryId: entry.id,
      label: labels[entry.itemKey] ?? entry.itemKey,
      quoteEur: round2(entry.repairQuoteEur),
      ageYears: entry.itemAgeYears,
      lifespanYears: lifespan.years,
      ratioRemaining: Math.max(0, (lifespan.years - entry.itemAgeYears) / lifespan.years),
      maxFairEur,
      savedEur: round2(entry.repairQuoteEur - maxFairEur),
      sourceName: lifespan.sourceName,
      sourceUrl: lifespan.sourceUrl,
      status: lifespan.status,
    }];
  });
}

export interface DamageCostInput {
  id: string;
  label: string;
  confirmed: boolean;
  rejected: boolean;
  classification: string;
  quoteEur: number | null;
  ageYears: number | null;
  lifespanKey: string | null;
  customLifespanYears: number | null;
}

/** One settlement line per confirmed, non-rejected NEW_DAMAGE finding; null until quote, age and lifespan are known. */
export function damageLine(damage: DamageCostInput, lifespans: LifespanEntry[]): ZeitwertLine | null {
  if (!damage.confirmed || damage.rejected || damage.classification !== "NEW_DAMAGE") return null;
  if (damage.quoteEur === null || damage.ageYears === null || !damage.lifespanKey) return null;
  const lifespan = lifespans.find((item) => item.key === damage.lifespanKey);
  if (!lifespan) return null;
  const years = lifespan.years ?? damage.customLifespanYears;
  if (!years || years <= 0) return null;
  const maxFairEur = maxFairDeduction(damage.quoteEur, damage.ageYears, years);
  return {
    entryId: damage.id,
    label: damage.label,
    quoteEur: round2(damage.quoteEur),
    ageYears: damage.ageYears,
    lifespanYears: years,
    ratioRemaining: Math.max(0, (years - damage.ageYears) / years),
    maxFairEur,
    savedEur: round2(damage.quoteEur - maxFairEur),
    sourceName: lifespan.sourceName,
    sourceUrl: lifespan.sourceUrl,
    status: lifespan.years === null ? "user_set" : lifespan.status,
  };
}

export function totals(lines: ZeitwertLine[]): {
  demandEur: number;
  maxFairEur: number;
  savedEur: number;
} {
  return {
    demandEur: round2(lines.reduce((sum, line) => sum + line.quoteEur, 0)),
    maxFairEur: round2(lines.reduce((sum, line) => sum + line.maxFairEur, 0)),
    savedEur: round2(lines.reduce((sum, line) => sum + line.savedEur, 0)),
  };
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}