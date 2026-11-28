import type { Trade } from "@/types/mietproof";

export interface BenchmarkRange {
  min: number;
  max: number;
  median: number;
}

export interface TradeBenchmark {
  key: "Maler" | "Tischler" | "Installateur" | "Elektriker" | "Bodenleger" | "Reinigung";
  label: string;
  /** Gross hourly rate in EUR; null when no benchmark value is available. */
  hourly: BenchmarkRange | null;
  verified: false;
}

/**
 * Austrian trade rates used as a fallback when no validated web value exists.
 * NOT verified against a primary source: always shown as "unverified benchmark".
 */
export const austrianBenchmarks: Record<TradeBenchmark["key"], TradeBenchmark> = {
  Maler: { key: "Maler", label: "Maler (painter)", hourly: { min: 45, max: 85, median: 62 }, verified: false },
  Tischler: { key: "Tischler", label: "Tischler (carpenter)", hourly: { min: 55, max: 105, median: 78 }, verified: false },
  Installateur: { key: "Installateur", label: "Installateur (plumber)", hourly: { min: 58, max: 138, median: 90 }, verified: false },
  Elektriker: { key: "Elektriker", label: "Elektriker (electrician)", hourly: { min: 93, max: 158, median: 125 }, verified: false },
  Bodenleger: { key: "Bodenleger", label: "Bodenleger (flooring)", hourly: null, verified: false },
  Reinigung: { key: "Reinigung", label: "Reinigung (cleaning)", hourly: null, verified: false },
};

/** Anfahrt (call-out fee). No median was given, so the midpoint of the range is used. */
export const anfahrtBenchmark: BenchmarkRange = { min: 35, max: 115, median: 75 };

export const TRADE_TO_BENCHMARK: Record<Trade, TradeBenchmark["key"] | null> = {
  painter: "Maler",
  carpenter: "Tischler",
  plumber: "Installateur",
  electrician: "Elektriker",
  flooring: "Bodenleger",
  cleaning: "Reinigung",
  other: null,
};

export function benchmarkFor(trade: Trade): TradeBenchmark | null {
  const key = TRADE_TO_BENCHMARK[trade];
  return key ? austrianBenchmarks[key] : null;
}

/** Web values are accepted only within the benchmark range widened by ±25%. */
export const WEB_TOLERANCE = 0.25;

export function withinTolerance(value: number, range: Pick<BenchmarkRange, "min" | "max">, tolerance = WEB_TOLERANCE): boolean {
  return Number.isFinite(value) && value >= range.min * (1 - tolerance) && value <= range.max * (1 + tolerance);
}
