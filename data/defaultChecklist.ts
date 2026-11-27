import type { ChecklistRoom } from "@/types/mietproof";

export const defaultChecklist: ChecklistRoom[] = [
  {
    slug: "kitchen",
    title: "Kitchen",
    items: [
      { key: "overview", label: "Room overview", kind: "photo" },
      { key: "stove", label: "Stove works", kind: "check" },
      { key: "sink", label: "Sink and faucet", kind: "photo+check", lifespanKey: "washbasin" },
      { key: "worktop", label: "Worktop", kind: "photo" },
      { key: "floor", label: "Floor", kind: "photo", lifespanKey: "floor_user" },
    ],
  },
  {
    slug: "bathroom",
    title: "Bathroom",
    items: [
      { key: "overview", label: "Room overview", kind: "photo" },
      { key: "washbasin", label: "Washbasin", kind: "photo+check", lifespanKey: "washbasin" },
      { key: "toilet", label: "Toilet flushes", kind: "check" },
      { key: "shower", label: "Shower or bath", kind: "photo" },
      { key: "tiles", label: "Tiles", kind: "photo" },
      { key: "window", label: "Window opens", kind: "check" },
    ],
  },
  {
    slug: "bedroom",
    title: "Bedroom",
    items: [
      { key: "overview", label: "Room overview", kind: "photo" },
      { key: "walls", label: "Walls", kind: "photo", lifespanKey: "wall_paint" },
      { key: "floor", label: "Floor", kind: "photo", lifespanKey: "floor_user" },
      { key: "window", label: "Window opens", kind: "check" },
      { key: "door", label: "Door", kind: "photo+check", lifespanKey: "interior_door" },
    ],
  },
  {
    slug: "living-room",
    title: "Living room",
    items: [
      { key: "overview", label: "Room overview", kind: "photo" },
      { key: "walls", label: "Walls", kind: "photo", lifespanKey: "wall_paint" },
      { key: "floor", label: "Floor", kind: "photo", lifespanKey: "floor_user" },
      { key: "window", label: "Window opens", kind: "check" },
      { key: "door", label: "Door", kind: "photo+check", lifespanKey: "interior_door" },
    ],
  },
];