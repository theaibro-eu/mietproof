import { z } from "zod";
import { auditMoveOut } from "@/lib/ai/audit";

export const maxDuration = 30;

const bodySchema = z.object({
  entries: z.array(z.object({
    room: z.string().max(80),
    itemKey: z.string().max(80),
    classification: z.string().max(40).nullable(),
    description: z.string().max(2000).nullable(),
    note: z.string().max(2000).nullable(),
    checkOk: z.boolean().nullable(),
  })).max(100),
});

export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid audit request." }, { status: 400 });
  return Response.json(await auditMoveOut(parsed.data.entries));
}
