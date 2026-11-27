import { z } from "zod";
import { interrogatePhoto } from "@/lib/ai/interrogate";

export const maxDuration = 30;

const bodySchema = z.object({
  apartmentId: z.string().uuid(),
  room: z.string().min(1).max(80),
  itemKey: z.string().min(1).max(80),
  imageUrl: z.string().url().max(1000),
});

export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid photo check request." }, { status: 400 });
  return Response.json(await interrogatePhoto(parsed.data));
}
