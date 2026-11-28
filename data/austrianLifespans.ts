import type { LifespanEntry } from "@/types/mietproof";

const akWienUrl =
  "https://wien.arbeiterkammer.at/beratung/Wohnen/einzug-und-auszug/geldzurueck/Wenn_der_Vermieter_die_Kaution_zurueckhaelt.html";
const comparisUrl =
  "https://www.comparis.ch/immobilien/umzug/tipps/lebensdauertabelle-mieterschaeden";

const AK_VERIFIED = "2026-11-28";

export const austrianLifespans: LifespanEntry[] = [
  { key: "washbasin", label: "Washbasin / sink", years: 30, status: "verified_at", sourceName: "Arbeiterkammer Wien", sourceUrl: akWienUrl, sourceDate: AK_VERIFIED, note: "Austrian source (AK Wien)" },
  { key: "interior_door", label: "Interior door", years: 30, status: "verified_at", sourceName: "Arbeiterkammer Wien", sourceUrl: akWienUrl, sourceDate: AK_VERIFIED, note: "Austrian source (AK Wien)" },
  { key: "wall_paint", label: "Wall paint", years: 8, status: "fallback_ch", sourceName: "HEV/MV Schweiz Lebensdauertabelle", sourceUrl: comparisUrl, sourceDate: null, note: "Swiss reference table" },
  { key: "laminate", label: "Laminate floor", years: 15, status: "fallback_ch", sourceName: "HEV/MV Schweiz Lebensdauertabelle", sourceUrl: comparisUrl, sourceDate: null, note: "Swiss reference table" },
  { key: "parquet_solid", label: "Solid parquet (glued)", years: 40, status: "fallback_ch", sourceName: "HEV/MV Schweiz Lebensdauertabelle", sourceUrl: comparisUrl, sourceDate: null, note: "Swiss reference table" },
  { key: "stove_oven", label: "Stove / oven", years: 15, status: "fallback_ch", sourceName: "HEV/MV Schweiz Lebensdauertabelle", sourceUrl: comparisUrl, sourceDate: null, note: "Swiss reference table" },
  { key: "fridge", label: "Fridge (freestanding)", years: 15, status: "fallback_ch", sourceName: "HEV/MV Schweiz Lebensdauertabelle", sourceUrl: comparisUrl, sourceDate: null, note: "Swiss reference table" },
  { key: "dishwasher", label: "Dishwasher", years: 15, status: "fallback_ch", sourceName: "HEV/MV Schweiz Lebensdauertabelle", sourceUrl: comparisUrl, sourceDate: null, note: "Swiss reference table" },
  { key: "floor_user", label: "Floor (vinyl or other)", years: null, status: "user_set", sourceName: "User input", sourceUrl: "", sourceDate: null, note: "Entered by you" },
  { key: "custom", label: "Other item (lifespan entered by you)", years: null, status: "user_set", sourceName: "User input", sourceUrl: "", sourceDate: null, note: "Entered by you" },
];

export function getLifespan(key: string): LifespanEntry | undefined {
  return austrianLifespans.find((entry) => entry.key === key);
}