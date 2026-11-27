import type { Part } from "@google/genai";
import { belongsToApartment, itemEntry, loadItemContext } from "@/lib/ai/context";
import { generateJson } from "@/lib/ai/generateJson";
import { urlToInlinePart } from "@/lib/ai/image";
import { diffInstruction } from "@/lib/ai/prompts";
import { primaryAuthor } from "@/lib/engine/roles";
import { DIFF_SCHEMA, diffResultSchema, type DiffResult } from "@/lib/ai/schemas";

const MAX_PER_PHASE = 3;

export async function diffPhotos(input: { apartmentId: string; room: string; itemKey: string; note: string }): Promise<DiffResult> {
  const fallback = (reasoning: string): DiffResult => ({ classification: "NORMAL_WEAR", confidence: "low", neutralDescription: input.note, reasoning, additionalPhotoRequest: null, costMinEur: null, costMaxEur: null, itemCategory: null });
  try {
    const context = await loadItemContext(input.apartmentId, input.room, input.itemKey);
    const by = primaryAuthor(context.apartment);
    const other = by === "landlord" ? "tenant" : "landlord";
    const [before, beforeOther, after] = await Promise.all([
      itemEntry(input.apartmentId, "move_in", input.room, input.itemKey, by),
      itemEntry(input.apartmentId, "move_in", input.room, input.itemKey, other),
      itemEntry(input.apartmentId, "move_out", input.room, input.itemKey, by),
    ]);
    const own = (urls: string[] | undefined) => (urls ?? []).filter((u) => belongsToApartment(u, input.apartmentId));
    const inUrls = [...own(before?.photoUrls), ...own(beforeOther?.photoUrls)].slice(0, MAX_PER_PHASE);
    const outUrls = own(after?.photoUrls).slice(-MAX_PER_PHASE);
    if (outUrls.length === 0) return fallback("No Move-Out photo yet – please add one");
    if (inUrls.length === 0) return fallback("No Move-In photo to compare – please decide");

    const parts: Part[] = [];
    for (const [i, url] of inUrls.entries()) parts.push({ text: `Move-In photo ${i + 1}:` }, await urlToInlinePart(url));
    for (const [i, url] of outUrls.entries()) parts.push({ text: `Move-Out photo ${i + 1}:` }, await urlToInlinePart(url));

    return await generateJson(
      `${context.text}\nUser note: ${input.note || "None"}\nMove-In photos: ${inUrls.length}. Move-Out photos: ${outUrls.length}.`,
      diffInstruction,
      DIFF_SCHEMA,
      diffResultSchema,
      parts,
    );
  } catch {
    return fallback("AI unavailable – please decide");
  }
}
