import { z } from "zod";
import { mergeReports } from "@/lib/ai/merge";
import { getApartment } from "@/lib/db/apartments";

export const maxDuration = 60;

const bodySchema = z.object({ apartmentId: z.string().uuid() });

export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid merge request." }, { status: 400 });
  try {
    const apartment = await getApartment(parsed.data.apartmentId);
    if (apartment.tenantConfirmedAt) return Response.json({ error: "The tenant approved the landlord’s Move-In report, so it is final and no combined report is needed." }, { status: 409 });
    return Response.json(await mergeReports(parsed.data.apartmentId));
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Could not merge the reports." }, { status: 500 });
  }
}
