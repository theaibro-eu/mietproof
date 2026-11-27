import { generateJson } from "@/lib/ai/generateJson";
import { auditInstruction } from "@/lib/ai/prompts";
import { AUDIT_SCHEMA, auditResultSchema, type AuditResult } from "@/lib/ai/schemas";
import { getApartment } from "@/lib/db/apartments";
import { getEntries } from "@/lib/db/inspections";
import { describeProperty, getRooms, itemLabel } from "@/lib/engine/propertyLayout";

export async function auditMoveOut(apartmentId: string): Promise<AuditResult> {
  try {
    const [apartment, entries] = await Promise.all([getApartment(apartmentId), getEntries(apartmentId, "move_out")]);
    const rooms = getRooms(apartment);
    const lines = entries.map((e) => ({
      room: e.room,
      itemKey: e.itemKey,
      item: itemLabel(rooms, e.room, e.itemKey),
      classification: e.classification,
      description: e.aiDescription,
      note: e.note,
      checkOk: e.checkOk,
      photos: e.photoUrls.length,
    }));
    return await generateJson(
      `Property: ${describeProperty(apartment)}\nMove-Out entries:\n${JSON.stringify(lines)}`,
      auditInstruction,
      AUDIT_SCHEMA,
      auditResultSchema,
    );
  } catch {
    return { findings: [] };
  }
}
