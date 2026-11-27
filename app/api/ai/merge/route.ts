import { z } from "zod";
import { mergeReports } from "@/lib/ai/merge";

export const maxDuration = 60;

const bodySchema = z.object({ apartmentId: z.string().uuid() });

export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid merge request." }, { status: 400 });
  try {
    return Response.json(await mergeReports(parsed.data.apartmentId));
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Could not merge the reports." }, { status: 500 });
  }
}
