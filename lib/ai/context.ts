import { getApartment } from "@/lib/db/apartments";
import { getEntries } from "@/lib/db/inspections";
import { describeProperty, getRooms } from "@/lib/engine/propertyLayout";
import { roomTemplates } from "@/data/roomTemplates";
import type { Apartment, Author, Entry, Phase } from "@/types/mietproof";

export interface ItemContext {
  apartment: Apartment;
  roomName: string;
  roomType: string;
  itemLabel: string;
  text: string;
}

export async function loadItemContext(apartmentId: string, roomSlug: string, itemKey: string): Promise<ItemContext> {
  const apartment = await getApartment(apartmentId);
  const room = getRooms(apartment).find((r) => r.slug === roomSlug);
  if (!room) throw new Error("Unknown room.");
  const item = roomTemplates[room.type].items.find((i) => i.key === itemKey);
  if (!item) throw new Error("Unknown item.");
  const roomType = roomTemplates[room.type].label;
  const text = [
    `Property: ${describeProperty(apartment)}.`,
    `Room: "${room.name}" (type: ${roomType}).`,
    `Item being documented: ${item.label}.`,
  ].join("\n");
  return { apartment, roomName: room.name, roomType, itemLabel: item.label, text };
}

export async function itemEntry(apartmentId: string, phase: Phase, room: string, itemKey: string, by: Author): Promise<Entry | undefined> {
  return (await getEntries(apartmentId, phase, by)).find((e) => e.room === room && e.itemKey === itemKey);
}

/** Only photos stored under this apartment's own media folder may be sent to the AI. */
export function belongsToApartment(url: string, apartmentId: string): boolean {
  try {
    return new URL(url).pathname.includes(`/storage/v1/object/public/media/${apartmentId}/`);
  } catch {
    return false;
  }
}
