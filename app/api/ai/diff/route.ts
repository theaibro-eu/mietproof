import { z } from "zod";
import { diffPhotos } from "@/lib/ai/diff";

export const maxDuration = 30;

const bodySchema = z.object({
  moveInUrl: z.string().url(),
  moveOutUrl: z.string().url(),
  itemLabel: z.string().min(1).max(160),
  note: z.string().max(2000).default(""),
});

export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid comparison request." }, { status: 400 });
  return Response.json(await diffPhotos(parsed.data));
}
