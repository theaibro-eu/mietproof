import type { Part } from "@google/genai";
import { z } from "zod";
import { belongsToApartment } from "@/lib/ai/context";
import { generateJson } from "@/lib/ai/generateJson";
import { logAiError } from "@/lib/ai/client";
import { urlToInlinePart } from "@/lib/ai/image";
import { handoverSystemInstruction } from "@/lib/ai/prompts";
import { DAMAGE_JSON_SCHEMA } from "@/lib/ai/schemas";
import { getApartment, saveMergedReport } from "@/lib/db/apartments";
import { getEntries } from "@/lib/db/inspections";
import { stripPhotoIds, validateDamages, type PhotoRef } from "@/lib/engine/damage";
import { handoverSignature, isDocumented as documented } from "@/lib/engine/handoverSignature";
import { buildSummary, countStatuses, defaultSuggestion, finalizeItems } from "@/lib/engine/mergeRules";
import { describeProperty, getRooms, itemLabel } from "@/lib/engine/propertyLayout";
import type { Entry, MergedItem, MergedReport } from "@/types/mietproof";

const MAX_IMAGES = 12;

const mergeItemSchema = z.object({
  item_id: z.string(),
  status: z.enum(["agreed", "different", "landlord_only", "tenant_only"]),
  discrepancy_detected: z.boolean(),
  damages: z.array(z.object({
    room: z.string(), source_photo_id: z.string(), video_timestamp: z.number().nullable(), damage_label: z.string(),
    location_description: z.string(), severity: z.enum(["minor", "moderate", "severe"]), box_2d: z.array(z.number()),
    expert_suggestion: z.string(), item_category: z.string(), confidence: z.number(), also_visible_in_other_report: z.boolean(),
  }).passthrough()),
  user_action_suggestion: z.string(),
  landlordView: z.string(),
  tenantView: z.string(),
  note: z.string(),
});
const mergeSchema = z.object({ items: z.array(mergeItemSchema) });

const MERGE_DAMAGE_SCHEMA = {
  ...DAMAGE_JSON_SCHEMA,
  properties: {
    room: DAMAGE_JSON_SCHEMA.properties.room,
    source_photo_id: { type: "string", description: "Id of the photo the box is drawn on, exactly as given (L… or T…)." },
    video_timestamp: DAMAGE_JSON_SCHEMA.properties.video_timestamp,
    damage_label: DAMAGE_JSON_SCHEMA.properties.damage_label,
    location_description: DAMAGE_JSON_SCHEMA.properties.location_description,
    severity: DAMAGE_JSON_SCHEMA.properties.severity,
    box_2d: DAMAGE_JSON_SCHEMA.properties.box_2d,
    expert_suggestion: DAMAGE_JSON_SCHEMA.properties.expert_suggestion,
    item_category: DAMAGE_JSON_SCHEMA.properties.item_category,
    confidence: DAMAGE_JSON_SCHEMA.properties.confidence,
    also_visible_in_other_report: { type: "boolean" },
  },
  required: ["room", "source_photo_id", "video_timestamp", "damage_label", "location_description", "severity", "box_2d", "expert_suggestion", "item_category", "confidence", "also_visible_in_other_report"],
};

const MERGE_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          item_id: { type: "string", description: "The item id exactly as given, e.g. I1." },
          status: { type: "string", enum: ["agreed", "different", "landlord_only", "tenant_only"] },
          discrepancy_detected: { type: "boolean" },
          damages: { type: "array", items: MERGE_DAMAGE_SCHEMA },
          user_action_suggestion: { type: "string" },
          landlordView: { type: "string" },
          tenantView: { type: "string" },
          note: { type: "string" },
        },
        required: ["item_id", "status", "discrepancy_detected", "damages", "user_action_suggestion", "landlordView", "tenantView", "note"],
      },
    },
  },
  required: ["items"],
};

const instruction = `${handoverSystemInstruction}
You compare two Move-In reports of the same property. Report 1 is the landlord's (photo ids start with L), Report 2 is the tenant's (photo ids start with T). Every item has an id like I1; return exactly one entry per item id, copying item_id exactly:
- status "agreed": both show the same condition. "different": one report shows a defect or condition the other does not, or the descriptions conflict. "landlord_only"/"tenant_only": only one party documented the item.
- discrepancy_detected: true whenever status is "different".
- damages: every visible defect on permanent parts of the flat. source_photo_id is the id of the photo where you draw box_2d ([ymin, xmin, ymax, xmax] normalized to 0-1000). also_visible_in_other_report is true only if the same defect is clearly visible in the other party's photo too.
- user_action_suggestion: required when status is "different" or damages is not empty. One short sentence each for the tenant and the landlord, e.g. "Tenant: add a close-up with a coin for scale. Landlord: confirm or comment on the crack."
- landlordView / tenantView: one neutral sentence each. note: what differs.
Never invent defects. Never mention money.`;

function summarize(e: Entry | undefined): string {
  if (!e) return "Not documented";
  const parts = [`${e.photoUrls.length} photo(s)`];
  if (e.checkOk !== null) parts.push(e.checkOk ? "works" : "does not work");
  if (e.aiDescription) parts.push(e.aiDescription);
  if (e.note) parts.push(`note: ${e.note}`);
  return parts.join("; ");
}

export async function mergeReports(apartmentId: string): Promise<MergedReport> {
  const apartment = await getApartment(apartmentId);
  const rooms = getRooms(apartment);
  const [landlord, tenant] = await Promise.all([getEntries(apartmentId, "move_in", "landlord"), getEntries(apartmentId, "move_in", "tenant")]);
  const sourceSignature = await handoverSignature(landlord, tenant);
  const key = (e: Pick<Entry, "room" | "itemKey">) => `${e.room}/${e.itemKey}`;
  const keys = [...new Set([...landlord, ...tenant].filter(documented).map(key))];
  const find = (list: Entry[], k: string) => list.find((e) => key(e) === k);
  const presenceOf = (item: Pick<MergedItem, "room" | "itemKey">) => {
    const k = `${item.room}/${item.itemKey}`;
    return { landlordDocumented: documented(find(landlord, k)), tenantDocumented: documented(find(tenant, k)) };
  };
  const labelOf = (item: Pick<MergedItem, "room" | "itemKey">) => itemLabel(rooms, item.room, item.itemKey);

  const baseItems: MergedItem[] = keys.map((k) => {
    const [room, itemKey] = k.split("/");
    const l = find(landlord, k);
    const t = find(tenant, k);
    const conflict = Boolean(l && t && (t.note || (t.checkOk === false && l.checkOk !== false)));
    return {
      room, itemKey, status: conflict ? "different" : "agreed", discrepancyDetected: conflict, damages: [],
      userActionSuggestion: "", landlordView: summarize(l), tenantView: summarize(t),
      note: conflict ? "The tenant added a note or a failed check." : "",
    };
  });

  const finish = (items: MergedItem[], extra: Partial<MergedReport>): MergedReport => {
    const final = finalizeItems(items, presenceOf, (i) => defaultSuggestion(i));
    return {
      generatedAt: new Date().toISOString(),
      summary: buildSummary(final, labelOf),
      aiUsed: false,
      sourceSignature,
      counts: countStatuses(final),
      items: final,
      ...extra,
    };
  };

  let report: MergedReport;
  try {
    const photos: PhotoRef[] = [];
    const parts: Part[] = [];
    let li = 0;
    let ti = 0;
    const itemIds = new Map(keys.map((k, i) => [k, `I${i + 1}`]));
    for (const k of keys) {
      if (photos.length >= MAX_IMAGES) break;
      const lUrl = find(landlord, k)?.photoUrls.find((u) => belongsToApartment(u, apartmentId));
      const tUrl = find(tenant, k)?.photoUrls.find((u) => belongsToApartment(u, apartmentId));
      if (lUrl) { const id = `L${++li}`; photos.push({ id, url: lUrl, owner: "landlord" }); parts.push({ text: `[${id}] item ${itemIds.get(k)} – Report 1 (landlord):` }, await urlToInlinePart(lUrl)); }
      if (tUrl) { const id = `T${++ti}`; photos.push({ id, url: tUrl, owner: "tenant" }); parts.push({ text: `[${id}] item ${itemIds.get(k)} – Report 2 (tenant):` }, await urlToInlinePart(tUrl)); }
    }
    const listing = keys.map((k) => `${itemIds.get(k)}: ${itemLabel(rooms, k.split("/")[0], k.split("/")[1])} in ${rooms.find((r) => r.slug === k.split("/")[0])?.name ?? k.split("/")[0]}\n  Report 1: ${summarize(find(landlord, k))}\n  Report 2: ${summarize(find(tenant, k))}`).join("\n");
    const result = await generateJson(`Property: ${describeProperty(apartment)}\nItems:\n${listing}`, instruction, MERGE_SCHEMA, mergeSchema, parts);

    const byId = new Map(result.items.map((i) => [i.item_id.trim(), i]));
    const rawCount = result.items.reduce((n, i) => n + i.damages.length, 0);
    const items = baseItems.map((base): MergedItem => {
      const ai = byId.get(itemIds.get(`${base.room}/${base.itemKey}`) ?? "");
      if (!ai) return base;
      const damages = ai.damages.flatMap((raw) => validateDamages([raw], photos, labelOf(base))
        .map((d) => ({ ...d, visibleIn: raw.also_visible_in_other_report ? "both" as const : d.visibleIn })));
      return {
        ...base,
        status: ai.status,
        discrepancyDetected: ai.discrepancy_detected || base.discrepancyDetected,
        damages,
        userActionSuggestion: stripPhotoIds(ai.user_action_suggestion),
        landlordView: stripPhotoIds(ai.landlordView) || base.landlordView,
        tenantView: stripPhotoIds(ai.tenantView) || base.tenantView,
        note: stripPhotoIds(ai.note) || base.note,
      };
    });
    report = finish(items, { aiUsed: true });
    const keptCount = items.reduce((n, i) => n + i.damages.length, 0);
    if (keptCount < rawCount) console.warn(`Merge: dropped ${rawCount - keptCount} AI damage(s) with unknown photo id or invalid box_2d.`);
  } catch (error) {
    const debugError = logAiError("Move-In report merge", error);
    const fallback = finish(baseItems, { needsManualReview: true });
    report = { ...fallback, summary: `Needs manual review – AI comparison unavailable. ${fallback.summary}`, ...(process.env.NODE_ENV !== "production" ? { debugError } : {}) };
  }
  await saveMergedReport(apartmentId, report);
  return report;
}
