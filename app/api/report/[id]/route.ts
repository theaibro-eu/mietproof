import { z } from "zod";
import { austrianLifespans } from "@/data/austrianLifespans";
import { defaultChecklist } from "@/data/defaultChecklist";
import { getApartment } from "@/lib/db/apartments";
import { getEntries, getMetersKeys } from "@/lib/db/inspections";
import { computeLines, totals } from "@/lib/engine/zeitwert";
import type { ReportPayload } from "@/types/mietproof";

export const maxDuration = 30;

const idSchema = z.string().uuid();

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return Response.json({ error: "Invalid apartment id." }, { status: 400 });
  try {
    const [apartment, moveInEntries, moveOutEntries, moveInMetersKeys, moveOutMetersKeys] = await Promise.all([
      getApartment(parsed.data),
      getEntries(parsed.data, "move_in"),
      getEntries(parsed.data, "move_out"),
      getMetersKeys(parsed.data, "move_in"),
      getMetersKeys(parsed.data, "move_out"),
    ]);
    const labels: Record<string, string> = {};
    for (const room of defaultChecklist) for (const item of room.items) labels[item.key] = item.label;
    const lines = computeLines(moveOutEntries, austrianLifespans, labels).map((line) => {
      const entry = moveOutEntries.find((e) => e.id === line.entryId);
      const roomTitle = defaultChecklist.find((r) => r.slug === entry?.room)?.title;
      return roomTitle ? { ...line, label: `${roomTitle}: ${line.label}` } : line;
    });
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
