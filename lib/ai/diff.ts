import type { Part } from "@google/genai";
import { belongsToApartment, itemEntry, loadItemContext } from "@/lib/ai/context";
import { generateJson } from "@/lib/ai/generateJson";
import { urlToInlinePart } from "@/lib/ai/image";
import { diffInstruction } from "@/lib/ai/prompts";
import { logAiError } from "@/lib/ai/client";
import { DIFF_SCHEMA, diffResultSchema, ITEM_CATEGORIES, type MoveOutDamage } from "@/lib/ai/schemas";
import { enforceMoveInBaseline } from "@/lib/engine/baseline";
import { stripPhotoIds, validateDamages, type PhotoRef } from "@/lib/engine/damage";
import { normalizeItemCategory, normalizeRepairPlan } from "@/lib/engine/repairPlan";
import type { Author, Classification, Damage, FindingCategory, FindingSurface, RepairPlan } from "@/types/mietproof";

const MAX_PER_PHASE = 3;
const CLASS: Record<MoveOutDamage["classification"], Classification> = { normal_wear: "NORMAL_WEAR", pre_existing: "PRE_EXISTING", new_damage: "NEW_DAMAGE", no_move_in_baseline: "NO_MOVE_IN_BASELINE" };

export interface SuggestedDamage extends Damage {
  category: FindingCategory;
  surface: FindingSurface;
  classification: Classification;
  reasoning: string;
  estimatedSize: string;
  repairPlan: RepairPlan | null;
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

    const moveInIds = inUrls.map((_, i) => `IN${i + 1}`);
    const damages: SuggestedDamage[] = result.damages.flatMap((raw: MoveOutDamage) => {
      const [d] = validateDamages([{
        room: context.roomName, source_photo_id: raw.source_photo_id, video_timestamp: raw.video_timestamp, box_2d: raw.box_2d,
        damage_label: raw.title, location_description: raw.location, severity: raw.severity, expert_suggestion: "",
        item_category: normalizeItemCategory(raw.item_category, ITEM_CATEGORIES), confidence: raw.confidence / 100,
      }], outPhotos, context.roomName);
      return d ? [{
        ...d, category: raw.category, surface: raw.surface, classification: CLASS[enforceMoveInBaseline(raw.classification, raw.move_in_reference_photo_id, moveInIds)],
        reasoning: stripPhotoIds(raw.classification_reason), estimatedSize: stripPhotoIds(raw.estimated_size).slice(0, 80),
        repairPlan: normalizeRepairPlan(raw.repair_plan),
      }] : [];
    });
    return { sameView: true, viewAdvice: "", damages, ignoredChanges: result.ignoredChanges.map(stripPhotoIds) };
  } catch (error) {
    return fallback("AI offline – add damage manually if you see any.", logAiError("Photo comparison", error), true);
  }
}
