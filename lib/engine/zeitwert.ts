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