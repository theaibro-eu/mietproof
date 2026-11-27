import { z } from "zod";
import { auditMoveOut } from "@/lib/ai/audit";

export const maxDuration = 30;

const bodySchema = z.object({ apartmentId: z.string().uuid() });

export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid audit request." }, { status: 400 });
  return Response.json(await auditMoveOut(parsed.data.apartmentId));
}
