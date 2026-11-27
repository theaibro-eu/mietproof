import type { Classification } from "@/types/mietproof";

export const demoApartment = {
  label: "Demo flat Klagenfurt",
  address: "Demo-Gasse 1, 9020 Klagenfurt",
};

export interface DemoOutcome {
  room: string;
  itemKey: string;
  classification: Classification;
  description: string;
  note?: string;
  repairQuoteEur?: number;
  itemAgeYears?: number;
}

/** Move-Out findings. Every other Move-Out photo item is recorded as NORMAL_WEAR with no visible change. */
export const demoOutcomes: DemoOutcome[] = [
  { room: "living-room", itemKey: "walls", classification: "NORMAL_WEAR", description: "Several small drill holes from picture hooks.", note: "Drill holes from pictures" },
  { room: "bathroom", itemKey: "washbasin", classification: "NEW_DAMAGE", description: "Crack in the washbasin bowl, not visible at Move-In.", repairQuoteEur: 320, itemAgeYears: 10 },
  { room: "bedroom", itemKey: "door", classification: "NEW_DAMAGE", description: "Deep scratches on the lower door panel.", repairQuoteEur: 450, itemAgeYears: 24 },
  { room: "kitchen", itemKey: "worktop", classification: "PRE_EXISTING", description: "Stain on the worktop, already visible at Move-In." },
];

export const demoMeters = {
  move_in: { electricityKwh: 12450, gasM3: 3180, waterM3: 412, keysCount: 3 },
  move_out: { electricityKwh: 14920, gasM3: 3655, waterM3: 471, keysCount: 3 },
} as const;
