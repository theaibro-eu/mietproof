import { defaultDetails } from "@/lib/engine/propertyLayout";
import type { ExtraSpace, PropertyDetails, PropertyType } from "@/types/mietproof";

export type WizardKind = "studio" | "apartment" | "single_room";
export type IncludedSpace = "kitchen" | "living_room" | "hallway" | "balcony" | "cellar" | "toilet" | "storage" | "office";

export const SPACE_LABELS: Record<IncludedSpace, string> = {
  kitchen: "Kitchen",
  living_room: "Living Room",
  hallway: "Hallway",
  balcony: "Balcony",
  cellar: "Cellar",
  toilet: "Separate toilet",
  storage: "Storage room",
  office: "Home office",
};

export const FURNITURE_ITEMS = ["Bed", "Wardrobe", "Sofa", "Table & chairs", "Desk", "Fridge", "Stove / oven", "Dishwasher", "Washing machine", "Kitchen cabinets"];

export function propertyTypeFor(kind: WizardKind, bedrooms: number | null): PropertyType {
  if (kind === "studio") return "studio";
  if (kind === "single_room") return "shared_apartment";
  if (bedrooms === 1) return "one_bedroom";
  if (bedrooms === 2) return "two_bedroom";
  if (bedrooms === 3) return "three_bedroom";
  return "four_plus_bedroom";
}

export function kindFor(type: PropertyType | null): WizardKind | null {
  if (!type) return null;
  if (type === "studio") return "studio";
  if (type === "shared_apartment" || type === "individual_room") return "single_room";
  return "apartment";
}

export function bedroomsFor(type: PropertyType | null, details: PropertyDetails): number | null {
  if (type === "one_bedroom") return 1;
  if (type === "two_bedroom") return 2;
  if (type === "three_bedroom") return 3;
  if (type === "four_plus_bedroom" || type === "house") return details.bedrooms ?? 4;
  return null;
}

export function defaultSpaces(kind: WizardKind): IncludedSpace[] {
  if (kind === "apartment") return ["kitchen", "living_room", "hallway"];
  if (kind === "studio") return ["kitchen", "hallway"];
  return ["kitchen"];
}

export function spacesFromDetails(details: PropertyDetails): IncludedSpace[] {
  const spaces: IncludedSpace[] = [];
  if (details.kitchen === "separate" || details.kitchen === "open") spaces.push("kitchen");
  if ((details.livingRooms ?? 0) > 0) spaces.push("living_room");
  if (details.extras.includes("hallway")) spaces.push("hallway");
  if (details.outdoor === "balcony" || details.outdoor === "both") spaces.push("balcony");
  if (details.extras.includes("cellar")) spaces.push("cellar");
  if (details.separateToilet) spaces.push("toilet");
  if (details.extras.includes("storage")) spaces.push("storage");
  if (details.extras.includes("office")) spaces.push("office");
  return spaces;
}

/** Converts the 5-step wizard answers into the detail model used by the room generator. */
export function detailsFromWizard(
  kind: WizardKind,
  bedrooms: number | null,
  washrooms: number,
  spaces: IncludedSpace[],
  previous?: PropertyDetails,
): PropertyDetails {
  const type = propertyTypeFor(kind, bedrooms);
  const extras: ExtraSpace[] = (["hallway", "cellar", "storage", "office"] as const).filter((s) => spaces.includes(s));
  return {
    ...defaultDetails(type),
    sizeSqm: previous?.sizeSqm ?? null,
    bedrooms: kind === "apartment" ? bedrooms ?? 1 : null,
    bathrooms: Math.max(1, washrooms),
    livingRooms: spaces.includes("living_room") ? 1 : 0,
    kitchen: spaces.includes("kitchen") ? (kind === "studio" ? "open" : "separate") : "none",
    separateToilet: spaces.includes("toilet"),
    outdoor: spaces.includes("balcony") ? "balcony" : "none",
    extras,
    roomsCustomized: false,
    ...(previous?.itemYears ? { itemYears: previous.itemYears } : {}),
    ...(previous?.depositEur !== undefined ? { depositEur: previous.depositEur } : {}),
  };
}
