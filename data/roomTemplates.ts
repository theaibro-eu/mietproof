import type { ChecklistItem, ExtraSpace, PropertyType, RoomType } from "@/types/mietproof";

interface RoomTemplate {
  label: string;
  emoji: string;
  items: ChecklistItem[];
  tips: string[];
}

const overview: ChecklistItem = { key: "overview", label: "Room overview", kind: "photo" };
const walls: ChecklistItem = { key: "walls", label: "Walls", kind: "photo", lifespanKey: "wall_paint" };
const floor: ChecklistItem = { key: "floor", label: "Floor", kind: "photo", lifespanKey: "floor_user" };
const windowCheck: ChecklistItem = { key: "window", label: "Window opens", kind: "check" };
const door: ChecklistItem = { key: "door", label: "Door", kind: "photo+check", lifespanKey: "interior_door" };

const roomTips = [
  "Stand in the doorway and photograph the whole room first.",
  "Then take each wall straight on, from about 2 metres away.",
  "For marks or damage, add a close-up with a coin or your hand for size.",
];

/** Lifespan keys only reference entries in data/austrianLifespans.ts. */
export const roomTemplates: Record<RoomType, RoomTemplate> = {
  bedroom: { label: "Bedroom", emoji: "🛏️", items: [overview, walls, floor, windowCheck, door], tips: roomTips },
  living_room: { label: "Living room", emoji: "🛋️", items: [overview, walls, floor, windowCheck, door], tips: roomTips },
  kitchen: {
    label: "Kitchen",
    emoji: "🍳",
    items: [
      overview,
      { key: "stove", label: "Stove works", kind: "check" },
      { key: "sink", label: "Sink and faucet", kind: "photo+check", lifespanKey: "washbasin" },
      { key: "worktop", label: "Worktop", kind: "photo" },
      floor,
    ],
    tips: ["Photograph the whole kitchen from the door.", "Open the oven and fridge and photograph inside.", "Take the worktop and sink from above, in good light."],
  },
  kitchen_area: {
    label: "Kitchen area (open-plan)",
    emoji: "🍽️",
    items: [
      overview,
      { key: "stove", label: "Stove works", kind: "check" },
      { key: "sink", label: "Sink and faucet", kind: "photo+check", lifespanKey: "washbasin" },
      { key: "worktop", label: "Worktop", kind: "photo" },
    ],
    tips: ["Show the kitchen corner together with part of the room around it.", "Take the worktop and sink from above, in good light."],
  },
  bathroom: {
    label: "Bathroom",
    emoji: "🛁",
    items: [
      overview,
      { key: "washbasin", label: "Washbasin", kind: "photo+check", lifespanKey: "washbasin" },
      { key: "toilet", label: "Toilet flushes", kind: "check" },
      { key: "shower", label: "Shower or bath", kind: "photo" },
      { key: "tiles", label: "Tiles", kind: "photo" },
      windowCheck,
    ],
    tips: ["Turn on the light. Bathrooms are often too dark.", "Photograph the washbasin and the shower or bath separately.", "Show cracked tiles or joints close up."],
  },
  toilet: {
    label: "Toilet (separate)",
    emoji: "🚽",
    items: [overview, { key: "toilet", label: "Toilet flushes", kind: "check" }, walls, floor],
    tips: ["Turn on the light and photograph from the door."],
  },
  hallway: {
    label: "Hallway",
    emoji: "🚪",
    items: [overview, walls, floor, { key: "entrance_door", label: "Entrance door locks", kind: "photo+check" }],
    tips: ["Photograph the hallway from both ends.", "Show the entrance door from inside, closed."],
  },
  balcony: {
    label: "Balcony",
    emoji: "🌤️",
    items: [overview, { key: "floor", label: "Balcony floor", kind: "photo" }, { key: "railing", label: "Railing", kind: "photo" }],
    tips: ["Photograph the balcony from the door, then the floor and railing."],
  },
  terrace: {
    label: "Terrace",
    emoji: "☀️",
    items: [overview, { key: "floor", label: "Terrace floor", kind: "photo" }, { key: "railing", label: "Railing or edge", kind: "photo" }],
    tips: ["Photograph the terrace from the door, then the floor and edges."],
  },
  storage: { label: "Storage room", emoji: "📦", items: [overview, walls, floor, door], tips: ["Empty the room if possible, then photograph from the door."] },
  cellar: { label: "Cellar compartment", emoji: "🗝️", items: [overview, { key: "door", label: "Door and lock", kind: "photo+check" }], tips: ["Photograph the compartment with its number visible."] },
  office: { label: "Home office", emoji: "💻", items: [overview, walls, floor, windowCheck, door], tips: roomTips },
  laundry: { label: "Laundry room", emoji: "🧺", items: [overview, walls, floor], tips: ["Photograph from the door, then any machines that belong to the flat."] },
  common_space: { label: "Common space", emoji: "🏢", items: [overview], tips: ["Stand at the entrance and photograph the full shared space."] },
  garage: { label: "Garage", emoji: "🚗", items: [overview, floor, { key: "gate", label: "Garage door works", kind: "photo+check" }], tips: ["Photograph the whole garage and the door from inside."] },
  garden: { label: "Garden", emoji: "🌳", items: [overview, { key: "lawn", label: "Lawn and plants", kind: "photo" }, { key: "fence", label: "Fence", kind: "photo" }], tips: ["Walk to a corner and photograph the whole garden."] },
  other: { label: "Other space", emoji: "➕", items: [overview, walls, floor], tips: roomTips },
};

export const specificItemOptions: ChecklistItem[] = [
  { key: "floor", label: "Floor", kind: "photo", lifespanKey: "floor_user" },
  { key: "walls", label: "Walls", kind: "photo", lifespanKey: "wall_paint" },
  { key: "ceiling", label: "Ceiling", kind: "photo" },
  { key: "window", label: "Window", kind: "photo" },
  { key: "door", label: "Door", kind: "photo", lifespanKey: "interior_door" },
  { key: "sink", label: "Sink", kind: "photo", lifespanKey: "washbasin" },
  { key: "faucet", label: "Faucet", kind: "photo" },
  { key: "worktop", label: "Worktop", kind: "photo" },
  { key: "stove", label: "Stove", kind: "photo" },
  { key: "cabinets_handles", label: "Cabinets & handles", kind: "photo" },
  { key: "shower_bath", label: "Shower/Bath", kind: "photo" },
  { key: "toilet", label: "Toilet", kind: "photo" },
  { key: "tiles", label: "Tiles", kind: "photo" },
  { key: "radiator", label: "Radiator", kind: "photo" },
  { key: "light_fixtures", label: "Light fixtures", kind: "photo" },
  { key: "other", label: "Other", kind: "photo" },
];

export const addableRoomTypes: RoomType[] = [
  "bedroom", "living_room", "kitchen", "kitchen_area", "bathroom", "toilet", "hallway",
  "balcony", "terrace", "storage", "cellar", "office", "laundry", "common_space", "garage", "garden", "other",
];

export const propertyTypes: { type: PropertyType; label: string; hint: string; emoji: string }[] = [
  { type: "individual_room", label: "Individual room", hint: "One room you rent, e.g. a WG room", emoji: "🛏️" },
  { type: "studio", label: "Studio apartment", hint: "One main room with kitchen and bathroom", emoji: "🏠" },
  { type: "one_bedroom", label: "One-bedroom apartment", hint: "Bedroom + living room", emoji: "🏢" },
  { type: "two_bedroom", label: "Two-bedroom apartment", hint: "2 bedrooms + living room", emoji: "🏢" },
  { type: "three_bedroom", label: "Three-bedroom apartment", hint: "3 bedrooms + living room", emoji: "🏢" },
  { type: "four_plus_bedroom", label: "Four or more bedrooms", hint: "Large apartment", emoji: "🏬" },
  { type: "shared_apartment", label: "Single room (WG)", hint: "Your room plus shared spaces", emoji: "👥" },
  { type: "house", label: "House", hint: "Detached or terraced house", emoji: "🏡" },
  { type: "custom", label: "Custom layout", hint: "Build the room list yourself", emoji: "✏️" },
];

export const extraSpaceLabels: Record<ExtraSpace, string> = {
  hallway: "Hallway",
  storage: "Storage room",
  cellar: "Cellar compartment",
  office: "Home office",
  laundry: "Laundry room",
  garage: "Garage",
  garden: "Garden",
};
