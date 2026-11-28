import type { Part } from "@google/genai";
import { belongsToApartment, itemEntry, loadItemContext } from "@/lib/ai/context";
import { generateJson } from "@/lib/ai/generateJson";
import { urlToInlinePart } from "@/lib/ai/image";
import { diffInstruction } from "@/lib/ai/prompts";
import { logAiError } from "@/lib/ai/client";
import { DIFF_SCHEMA, diffResultSchema, type DiffDamage } from "@/lib/ai/schemas";
import { stripPhotoIds, validateDamages, type PhotoRef } from "@/lib/engine/damage";
import type { Author, Classification, Damage, FindingCategory, FindingSurface } from "@/types/mietproof";

const MAX_PER_PHASE = 3;

export interface SuggestedDamage extends Damage {
  category: FindingCategory;
  surface: FindingSurface;
  classification: Classification;
  reasoning: string;
}

export interface DiffApiResult {
  sameView: boolean;
  viewAdvice: string;
  damages: SuggestedDamage[];
  ignoredChanges: string[];
  aiOffline?: boolean;
  debugError?: string;
}

export async function diffPhotos(input: { apartmentId: string; room: string; itemKey: string; note: string; author: Author }): Promise<DiffApiResult> {
  const fallback = (reason: string, debugError?: string, aiOffline = false): DiffApiResult => ({
    sameView: false,
    viewAdvice: reason,
    damages: [],
    ignoredChanges: [],
    ...(aiOffline ? { aiOffline } : {}),
    ...(process.env.NODE_ENV !== "production" && debugError ? { debugError } : {}),
  });
  try {
    const context = await loadItemContext(input.apartmentId, input.room, input.itemKey);
    const [inLandlord, inTenant, after, generalLandlord, generalTenant] = await Promise.all([
      itemEntry(input.apartmentId, "move_in", input.room, input.itemKey, "landlord"),
      itemEntry(input.apartmentId, "move_in", input.room, input.itemKey, "tenant"),
      itemEntry(input.apartmentId, "move_out", input.room, input.itemKey, input.author),
      itemEntry(input.apartmentId, "move_in", input.room, "overview", "landlord"),
      itemEntry(input.apartmentId, "move_in", input.room, "overview", "tenant"),
    ]);
    const own = (urls: string[] | undefined) => (urls ?? []).filter((u) => belongsToApartment(u, input.apartmentId));
    let inUrls = [...own(inLandlord?.photoUrls), ...own(inTenant?.photoUrls)];
    // Items without their own Move-In photo are compared with the room's general photos.
    if (inUrls.length === 0) inUrls = [...own(generalLandlord?.photoUrls), ...own(generalTenant?.photoUrls)];
    inUrls = inUrls.slice(0, MAX_PER_PHASE);
    const outUrls = own(after?.photoUrls).slice(-MAX_PER_PHASE);
    if (outUrls.length === 0) return fallback("No Move-Out photo yet – please add one");
    if (inUrls.length === 0) return fallback("No Move-In photo to compare – please decide");

    const outPhotos: PhotoRef[] = outUrls.map((url, i) => ({ id: `OUT${i + 1}`, url, owner: input.author }));
    const parts: Part[] = [];
    for (const [i, url] of inUrls.entries()) parts.push({ text: `[IN${i + 1}] Move-In photo:` }, await urlToInlinePart(url));
    for (const photo of outPhotos) parts.push({ text: `[${photo.id}] Move-Out photo:` }, await urlToInlinePart(photo.url));

    const result = await generateJson(
      `${context.text}\nUser note: ${input.note || "None"}\nMove-In photo ids: ${inUrls.map((_, i) => `IN${i + 1}`).join(", ")}. Move-Out photo ids: ${outPhotos.map((p) => p.id).join(", ")}.`,
      diffInstruction,
      DIFF_SCHEMA,
      diffResultSchema,
      parts,
    );
    if (!result.sameView) return { sameView: false, viewAdvice: result.viewAdvice || "Retake the Move-Out photo from the Move-In angle.", damages: [], ignoredChanges: result.ignoredChanges };

    const damages: SuggestedDamage[] = result.damages.flatMap((raw: DiffDamage) => {
      const [d] = validateDamages([raw], outPhotos, context.roomName);
      return d ? [{ ...d, category: raw.category, surface: raw.surface, classification: raw.classification, reasoning: stripPhotoIds(raw.reasoning) }] : [];
    });
    return { sameView: true, viewAdvice: "", damages, ignoredChanges: result.ignoredChanges.map(stripPhotoIds) };
  } catch (error) {
    return fallback("AI offline – add damage manually if you see any.", logAiError("Photo comparison", error), true);
  }
}
