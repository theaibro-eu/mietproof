import { z } from "zod";
import { writeLetterProse } from "@/lib/ai/letter";

export const maxDuration = 30;

const bodySchema = z.object({ role: z.enum(["tenant", "landlord"]), apartmentLabel: z.string().min(1).max(160) });

export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid letter request." }, { status: 400 });
  return Response.json(await writeLetterProse(parsed.data));
}
