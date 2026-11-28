import type { Part } from "@google/genai";
import { z } from "zod";
import { belongsToApartment } from "@/lib/ai/context";
import { generateJson } from "@/lib/ai/generateJson";
import { logAiError } from "@/lib/ai/client";
import { urlToInlinePart } from "@/lib/ai/image";
import { handoverSystemInstruction } from "@/lib/ai/prompts";
import { getApartment, saveMergedReport } from "@/lib/db/apartments";
import { getEntries } from "@/lib/db/inspections";
import { describeProperty, getRooms, itemLabel } from "@/lib/engine/propertyLayout";
import type { Entry, MergedReport, MergeStatus } from "@/types/mietproof";

const MAX_IMAGES = 12;

const mergeSchema = z.object({
  summary: z.string(),
  debugError: z.string().optional(),
  items: z.array(z.object({
    room: z.string(),
    itemKey: z.string(),
    status: z.enum(["agreed", "discrepancy", "landlord_only", "tenant_only"]),
    landlordView: z.string(),
    tenantView: z.string(),
    note: z.string(),
  })),
});

const MERGE_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          room: { type: "string" },
          itemKey: { type: "string" },
          status: { type: "string", enum: ["agreed", "discrepancy", "landlord_only", "tenant_only"] },
          landlordView: { type: "string" },
          tenantView: { type: "string" },
          note: { type: "string" },
        },
        required: ["room", "itemKey", "status", "landlordView", "tenantView", "note"],
      },
    },
  },
  required: ["summary", "items"],
};

const instruction = `${handoverSystemInstruction}
You merge two Move-In reports of the same property into one Combined Move-In Baseline Report.
Report 1 is the landlord's, Report 2 is the tenant's counter-report. For every item listed:
- agreed: both show the same condition (or the tenant added nothing that contradicts it).
- discrepancy: the tenant's photos or notes show a defect or condition the landlord's report does not mention.
- landlord_only / tenant_only: only one party documented the item.
Describe each party's view neutrally in one sentence, and in note say what differs. Never invent defects that are not visible or written.`;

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
  const key = (e: Pick<Entry, "room" | "itemKey">) => `${e.room}/${e.itemKey}`;
  const keys = [...new Set([...landlord, ...tenant].filter((e) => e.photoUrls.length > 0 || e.note || e.checkOk !== null).map(key))];
  const find = (list: Entry[], k: string) => list.find((e) => key(e) === k);

  const fallbackItems = keys.map((k) => {
    const [room, itemKey] = k.split("/");
    const l = find(landlord, k);
    const t = find(tenant, k);
    const status: MergeStatus = l && t ? (t.note || (t.checkOk === false && l.checkOk !== false) ? "discrepancy" : "agreed") : l ? "landlord_only" : "tenant_only";
    return { room, itemKey, status, landlordView: summarize(l), tenantView: summarize(t), note: status === "discrepancy" ? "The tenant added a note or a failed check." : "" };
  });

  let report: MergedReport;
  try {
    const parts: Part[] = [];
    let images = 0;
    for (const k of keys) {
      const t = find(tenant, k);
      if (!t?.photoUrls.length || images >= MAX_IMAGES) continue;
      const l = find(landlord, k);
      const lUrl = l?.photoUrls.find((u) => belongsToApartment(u, apartmentId));
      const tUrl = t.photoUrls.find((u) => belongsToApartment(u, apartmentId));
      if (lUrl) { parts.push({ text: `${k} – Report 1 (landlord):` }, await urlToInlinePart(lUrl)); images += 1; }
      if (tUrl) { parts.push({ text: `${k} – Report 2 (tenant):` }, await urlToInlinePart(tUrl)); images += 1; }
    }
    const listing = keys.map((k) => `${k} (${itemLabel(rooms, k.split("/")[0], k.split("/")[1])})\n  Report 1: ${summarize(find(landlord, k))}\n  Report 2: ${summarize(find(tenant, k))}`).join("\n");
    const result = await generateJson(`Property: ${describeProperty(apartment)}\nItems:\n${listing}`, instruction, MERGE_SCHEMA, mergeSchema, parts);
    const valid = new Set(keys);
    const items = result.items.filter((i) => valid.has(`${i.room}/${i.itemKey}`));
    const covered = new Set(items.map((i) => `${i.room}/${i.itemKey}`));
    report = { generatedAt: new Date().toISOString(), summary: result.summary, aiUsed: true, items: [...items, ...fallbackItems.filter((i) => !covered.has(`${i.room}/${i.itemKey}`))] };
  } catch (error) {
    const debugError = logAiError("Move-In report merge", error);
    const disputed = fallbackItems.filter((i) => i.status === "discrepancy").length;
    report = { generatedAt: new Date().toISOString(), summary: `AI unavailable – automatic comparison: ${disputed} item(s) need a look.`, aiUsed: false, items: fallbackItems,
      ...(process.env.NODE_ENV !== "production" ? { debugError } : {}) };
  }
  await saveMergedReport(apartmentId, report);
  return report;
}
