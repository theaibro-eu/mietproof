import type { RateUnit, Trade } from "@/types/mietproof";

export type { RateUnit, Trade };

/** Gross rates incl. 20% VAT. A row is only usable with a real public source, link and date. */
export interface RateRow {
  trade: Trade;
  hourly_rate_eur_min: number;
  hourly_rate_eur_max: number;
  callout_eur: number;
  material_unit: RateUnit;
  material_cost_per_unit_min: number;
  material_cost_per_unit_max: number;
  source_name: string;
  source_url: string;
  source_date: string;
}

/** Empty on purpose: no sourced Austrian trade rates have been verified yet. Without a row the UI asks for a quote. */
export const atRates: RateRow[] = [];

const isIsoDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

/** Drops any row without a real source; invalid numbers are rejected too. */
export function sourcedRates(rows: RateRow[]): RateRow[] {
  return rows.filter((r) =>
    r.source_name.trim().length > 0
    && /^https:\/\/\S+$/.test(r.source_url)
    && isIsoDate(r.source_date)
    && r.hourly_rate_eur_min >= 0 && r.hourly_rate_eur_max >= r.hourly_rate_eur_min
    && r.material_cost_per_unit_min >= 0 && r.material_cost_per_unit_max >= r.material_cost_per_unit_min
    && r.callout_eur >= 0);
}
