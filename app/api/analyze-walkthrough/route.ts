import type { Part } from "@google/genai";
import { z } from "zod";
import { generateJson } from "@/lib/ai/generateJson";
import { WALKTHROUGH_SCHEMA, walkthroughInstruction, walkthroughResultSchema, type WalkthroughResult } from "@/lib/ai/walkthrough";
import { getApartment } from "@/lib/db/apartments";
import { describeProperty, getRooms } from "@/lib/engine/propertyLayout";
import { roomTemplates } from "@/data/roomTemplates";

export const maxDuration = 60;

const JPEG_BASE64 = /^\/9j\/[A-Za-z0-9+/]+=*$/;

const bodySchema = z.object({
  apartmentId: z.string().uuid(),
  roomHint: z.string().max(80).nullable().default(null),
  frames: z.array(z.object({
    index: z.number().int().min(0).max(63),
    time: z.number().min(0).max(36000).nullable(),
    data: z.string().max(700_000).regex(JPEG_BASE64, "Frames must be JPEG."),
  })).min(1).max(16),
});

type Output = WalkthroughResult & { aiUsed: boolean };

export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid walkthrough request." }, { status: 400 });
  const { apartmentId, roomHint, frames } = parsed.data;

  let rooms;
  let context = "";
  try {
    const apartment = await getApartment(apartmentId);
    rooms = getRooms(apartment);
    context = describeProperty(apartment);
  } catch {
    return Response.json({ error: "Apartment not found." }, { status: 404 });
  }
  const slugs = new Set(rooms.map((r) => r.slug));
  if (roomHint && !slugs.has(roomHint)) return Response.json({ error: "Unknown room." }, { status: 400 });

  const fallback: Output = { aiUsed: false, frames: [], rooms: [] };
  try {
    const roomList = rooms.map((r) => `${r.slug}: ${r.name} (${roomTemplates[r.type].label})`).join("\n");
    const parts: Part[] = [];
    for (const f of frames) {
      parts.push({ text: `Frame ${f.index}${f.time !== null ? ` (t=${f.time}s)` : ""}:` }, { inlineData: { mimeType: "image/jpeg", data: f.data } });
    }
    const prompt = `Property: ${context}\nRooms:\n${roomList}\n${roomHint ? `All frames were taken in room "${roomHint}"; map them to that room unless clearly impossible.\n` : ""}Frames: ${frames.length}.`;
    const result = await generateJson(prompt, walkthroughInstruction, WALKTHROUGH_SCHEMA, walkthroughResultSchema, parts);
    const indexes = new Set(frames.map((f) => f.index));
    const output: Output = {
      aiUsed: true,
      frames: result.frames.filter((f) => indexes.has(f.index)).map((f) => ({ ...f, room: f.room && slugs.has(f.room) ? f.room : null })),
      rooms: result.rooms.filter((r) => slugs.has(r.room) && indexes.has(r.bestFrame)),
    };
    return Response.json(output);
  } catch {
    return Response.json(fallback);
  }
}
