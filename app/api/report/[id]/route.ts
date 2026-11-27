import { z } from "zod";
import { austrianLifespans } from "@/data/austrianLifespans";
import { getApartment } from "@/lib/db/apartments";
import { getEntries, getMetersKeys } from "@/lib/db/inspections";
import { getRooms, itemLabel } from "@/lib/engine/propertyLayout";
import { primaryAuthor } from "@/lib/engine/roles";
import { computeLines, totals } from "@/lib/engine/zeitwert";
import type { ReportPayload } from "@/types/mietproof";

export const maxDuration = 30;

const idSchema = z.string().uuid();

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return Response.json({ error: "Invalid apartment id." }, { status: 400 });
  try {
    const apartment = await getApartment(parsed.data);
    const by = primaryAuthor(apartment);
    const [moveInEntries, moveOutEntries, moveInMetersKeys, moveOutMetersKeys] = await Promise.all([
      getEntries(parsed.data, "move_in", by),
      getEntries(parsed.data, "move_out", by),
      getMetersKeys(parsed.data, "move_in"),
      getMetersKeys(parsed.data, "move_out"),
    ]);
    const rooms = getRooms(apartment);
    const lines = moveOutEntries.flatMap((entry) =>
      computeLines([entry], austrianLifespans, { [entry.itemKey]: itemLabel(rooms, entry.room, entry.itemKey) }));
    const payload: ReportPayload = {
      apartment,
      moveInEntries,
      moveOutEntries,
      moveInMetersKeys,
      moveOutMetersKeys,
      lines,
      totals: totals(lines),
      generatedAt: new Date().toISOString(),
    };
    return Response.json(payload);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not build the report.";
    return Response.json({ error: message }, { status: message === "Apartment not found." ? 404 : 500 });
  }
}
