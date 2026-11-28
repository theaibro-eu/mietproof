import { z } from "zod";
import { diffPhotos } from "@/lib/ai/diff";

export const maxDuration = 60;

const bodySchema = z.object({
  apartmentId: z.string().uuid(),
  room: z.string().min(1).max(80),
  itemKey: z.string().min(1).max(80),
  note: z.string().max(2000).default(""),
  author: z.enum(["landlord", "tenant"]).default("landlord"),
});

export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid comparison request." }, { status: 400 });
  return Response.json(await diffPhotos(parsed.data));
}
