import { roomTemplates, extraSpaceLabels, propertyTypes } from "@/data/roomTemplates";
import type {
  Apartment,
  ChecklistRoom,
  Entry,
  ExtraSpace,
  PropertyDetails,
  PropertyRoom,
  PropertyType,
  RoomType,
} from "@/types/mietproof";

export type QuestionKey =
  | "sizeSqm"
  | "bedrooms"
  | "bathrooms"
  | "ownBathroom"
  | "livingRooms"
  | "kitchen"
  | "separateToilet"
  | "outdoor"
  | "extras";

const RESERVED_SLUGS = new Set(["review", "meters-keys", "setup", "settlement", "report", "shared"]);
const APARTMENT_TYPES: PropertyType[] = ["one_bedroom", "two_bedroom", "three_bedroom"];
const FIXED_BEDROOMS: Partial<Record<PropertyType, number>> = { one_bedroom: 1, two_bedroom: 2, three_bedroom: 3 };
const EXTRA_ORDER: ExtraSpace[] = ["hallway", "storage", "cellar", "office", "laundry", "garage", "garden"];

export const LEGACY_ROOMS: PropertyRoom[] = [
  { slug: "kitchen", name: "Kitchen", type: "kitchen", selectedItems: [] },
  { slug: "bathroom", name: "Bathroom", type: "bathroom", selectedItems: [] },
  { slug: "bedroom", name: "Bedroom", type: "bedroom", selectedItems: [] },
  { slug: "living-room", name: "Living room", type: "living_room", selectedItems: [] },
];

export function emptyDetails(): PropertyDetails {
  return { sizeSqm: null, bedrooms: null, bathrooms: null, livingRooms: null, kitchen: null, separateToilet: null, outdoor: null, extras: [], roomsCustomized: false };
}

export function defaultDetails(type: PropertyType): PropertyDetails {
  const details = emptyDetails();
  if (type !== "individual_room" && type !== "custom") details.extras = ["hallway"];
  return details;
}

export function questionsFor(type: PropertyType): QuestionKey[] {
  switch (type) {
    case "individual_room": return ["sizeSqm", "ownBathroom", "outdoor"];
    case "studio": return ["sizeSqm", "kitchen", "separateToilet", "outdoor", "extras"];
    case "one_bedroom":
    case "two_bedroom":
    case "three_bedroom": return ["sizeSqm", "bathrooms", "separateToilet", "livingRooms", "kitchen", "outdoor", "extras"];
    case "four_plus_bedroom":
    case "house": return ["sizeSqm", "bedrooms", "bathrooms", "separateToilet", "livingRooms", "kitchen", "outdoor", "extras"];
    case "shared_apartment": return ["sizeSqm", "bathrooms", "livingRooms", "kitchen", "outdoor", "extras"];
    case "custom": return ["sizeSqm"];
  }
}

export function extrasFor(type: PropertyType): ExtraSpace[] {
  if (type === "studio") return ["hallway", "storage", "cellar"];
  if (type === "shared_apartment") return ["hallway", "storage", "cellar", "laundry"];
  if (type === "house") return ["hallway", "storage", "cellar", "office", "laundry", "garage", "garden"];
  if (APARTMENT_TYPES.includes(type) || type === "four_plus_bedroom") return ["hallway", "storage", "cellar", "office", "laundry"];
  return [];
}

export function bedroomOptions(type: PropertyType): number[] {
  return type === "house" ? [1, 2, 3, 4, 5, 6] : [4, 5, 6, 7, 8];
}

/** Turns answers (with "I don't know" = null) into a concrete starting room list. */
export function generateRooms(type: PropertyType, details: PropertyDetails): PropertyRoom[] {
  if (type === "custom") return [];
  const plan: { type: RoomType; name: string }[] = [];
  const add = (roomType: RoomType, name: string, count = 1) => {
    for (let i = 1; i <= count; i += 1) plan.push({ type: roomType, name: count > 1 ? `${name} ${i}` : name });
  };

  const bedrooms = FIXED_BEDROOMS[type] ?? details.bedrooms ?? (type === "house" ? 3 : 4);
  const bathrooms = details.bathrooms ?? (type === "individual_room" ? 0 : 1);
  const livingRooms = details.livingRooms ?? (type === "studio" ? 0 : 1);
  const kitchen = details.kitchen ?? (type === "studio" ? "open" : type === "individual_room" ? "none" : "separate");
  const outdoor = details.outdoor ?? "none";
  const shared = type === "shared_apartment";

  if (type === "individual_room") {
    add("bedroom", "My room");
    if (bathrooms > 0) add("bathroom", "My bathroom");
  } else if (type === "studio") {
    add("living_room", "Main room");
  } else if (shared) {
    add("bedroom", "My room");
  } else {
    add("bedroom", "Bedroom", bedrooms);
  }

  if (type !== "individual_room" && type !== "studio") add("living_room", shared ? "Shared living room" : "Living room", livingRooms);
  if (type !== "individual_room") {
    if (kitchen === "separate") add("kitchen", shared ? "Shared kitchen" : "Kitchen");
    if (kitchen === "open") add("kitchen_area", shared ? "Shared kitchen area" : "Kitchen area");
    add("bathroom", shared ? "Shared bathroom" : "Bathroom", bathrooms);
    if (details.separateToilet) add("toilet", "Toilet");
  }
  for (const extra of EXTRA_ORDER) {
    if (details.extras.includes(extra) && extrasFor(type).includes(extra)) add(extra, extraSpaceLabels[extra]);
  }
  if (outdoor === "balcony" || outdoor === "both") add("balcony", "Balcony");
  if (outdoor === "terrace" || outdoor === "both") add("terrace", "Terrace");

  const rooms: PropertyRoom[] = [];
  for (const item of plan) rooms.push({ slug: uniqueSlug(item.name, rooms), name: item.name, type: item.type, selectedItems: [] });
  return rooms;
}

export function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base || "room";
}

export function uniqueSlug(name: string, existing: PropertyRoom[]): string {
  const taken = new Set(existing.map((room) => room.slug));
  const base = slugify(name);
  let slug = RESERVED_SLUGS.has(base) ? `${base}-room` : base;
  for (let n = 2; taken.has(slug); n += 1) slug = `${slugify(name)}-${n}`;
  return slug;
}

export function addRoom(rooms: PropertyRoom[], type: RoomType, customName?: string): PropertyRoom[] {
  const label = customName?.trim() || roomTemplates[type].label;
  let name = label;
  if (!customName?.trim()) {
    const sameType = rooms.filter((room) => room.type === type).length;
    if (sameType > 0) name = `${label} ${sameType + 1}`;
  }
  const names = new Set(rooms.map((room) => room.name.toLowerCase()));
  for (let n = 2; names.has(name.toLowerCase()); n += 1) name = `${label} ${n}`;
  return [...rooms, { slug: uniqueSlug(name, rooms), name, type, selectedItems: [] }];
}

export function renameRoom(rooms: PropertyRoom[], slug: string, name: string): PropertyRoom[] {
  const trimmed = name.trim().slice(0, 60);
  if (!trimmed) return rooms;
  return rooms.map((room) => (room.slug === slug ? { ...room, name: trimmed } : room));
}

export function removeRoom(rooms: PropertyRoom[], slug: string): PropertyRoom[] {
  return rooms.filter((room) => room.slug !== slug);
}

export function moveRoom(rooms: PropertyRoom[], slug: string, direction: -1 | 1): PropertyRoom[] {
  const index = rooms.findIndex((room) => room.slug === slug);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= rooms.length) return rooms;
  const copy = [...rooms];
  [copy[index], copy[target]] = [copy[target], copy[index]];
  return copy;
}

export function getRooms(apartment: Pick<Apartment, "rooms">): PropertyRoom[] {
  return apartment.rooms.length > 0 ? apartment.rooms : LEGACY_ROOMS;
}

export function isSetupDone(apartment: Pick<Apartment, "propertyType" | "rooms" | "moveInLockedAt">): boolean {
  return apartment.propertyType !== null || apartment.rooms.length > 0 || apartment.moveInLockedAt !== null;
}

export function checklistFor(rooms: PropertyRoom[]): ChecklistRoom[] {
  return rooms.map((room) => {
    const template = roomTemplates[room.type];
    const general = template.items.find((item) => item.key === "overview") ?? { key: "overview", label: "General photos", kind: "photo" as const };
    const selected = room.selectedItems ?? template.items.filter((item) => item.key !== "overview");
    return { slug: room.slug, title: room.name, type: room.type, tips: template.tips, items: [{ ...general, label: "General photos" }, ...selected] };
  });
}

export function itemLabel(rooms: PropertyRoom[], roomSlug: string, itemKey: string): string {
  const room = rooms.find((r) => r.slug === roomSlug);
  const item = room ? room.selectedItems?.find((i) => i.key === itemKey) ?? roomTemplates[room.type].items.find((i) => i.key === itemKey) : undefined;
  return `${room?.name ?? roomSlug}: ${item?.label ?? itemKey}`;
}

export function hasPhoto(entry: Pick<Entry, "photoUrl" | "photoUrls"> | undefined): boolean {
  return Boolean(entry && (entry.photoUrls.length > 0 || entry.photoUrl));
}

export type RoomStatus = "done" | "partial" | "empty";

export function roomStatus(room: ChecklistRoom, entries: Entry[]): RoomStatus {
  const general = room.items.find((item) => item.key === "overview");
  if (!general) return "empty";
  return hasPhoto(entries.find((entry) => entry.room === room.slug && entry.itemKey === general.key)) ? "done" : "empty";
}

export function propertyTypeLabel(type: PropertyType | null): string {
  return propertyTypes.find((p) => p.type === type)?.label ?? "Apartment";
}

/** Plain-language summary, also given to the AI as context. */
export function describeProperty(apartment: Pick<Apartment, "propertyType" | "propertyDetails" | "rooms">): string {
  const d = apartment.propertyDetails;
  const parts = [propertyTypeLabel(apartment.propertyType)];
  if (d.sizeSqm) parts.push(`${d.sizeSqm} m²`);
  if (d.kitchen === "open") parts.push("open-plan kitchen");
  if (d.kitchen === "separate") parts.push("separate kitchen");
  const rooms = getRooms(apartment);
  parts.push(`${rooms.length} rooms/spaces: ${rooms.map((r) => r.name).join(", ")}`);
  return parts.join(" · ");
}
