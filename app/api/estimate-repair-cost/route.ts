import { z } from "zod";
import { TRADES } from "@/lib/ai/schemas";
import { estimateRepairCost } from "@/lib/ai/costEstimate";
import { updateFinding } from "@/lib/db/findings";

export const maxDuration = 30;

const bodySchema = z.object({
  trade: z.enum(TRADES),
  itemCategory: z.string().trim().max(60).default("other"),
  laborHours: z.number().nullable().default(null),
  title: z.string().trim().max(160).default(""),
  estimatedSize: z.string().trim().max(80).default(""),
  materialsNeeded: z.array(z.string().trim().max(80)).max(12).default([]),
  findingId: z.string().uuid().optional(),
});

/** Repair cost: web search with cited sources, validated against Austrian benchmarks; benchmark fallback. Totals are computed in code. */
export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid estimate request." }, { status: 400 });
  const { findingId, ...request } = parsed.data;
  const { estimate, webError } = await estimateRepairCost(request);
  let stored = false;
  if (findingId && estimate) {
    try { await updateFinding(findingId, { costEstimate: estimate }); stored = true; } catch { stored = false; }
  }
  return Response.json({ estimate, stored, ...(webError ? { debugError: webError } : {}) });
}
