import { z } from "zod";

export const LIFESPAN_KEYS = ["washbasin", "interior_door", "wall_paint", "laminate", "parquet_solid", "stove_oven", "fridge", "dishwasher", "floor_user"] as const;

export const classificationSchema = z.enum(["PRE_EXISTING", "NORMAL_WEAR", "NEW_DAMAGE"]);
export const findingCategorySchema = z.enum(["CRACK", "HOLE", "SCRATCH", "STAIN", "BURN", "WATER_DAMAGE", "BROKEN_FIXTURE", "MISSING_FIXTURE", "PAINT_DAMAGE", "OTHER"]);
export const findingSurfaceSchema = z.enum(["wall", "ceiling", "floor", "door", "window", "cabinet", "furniture_inventory", "sanitary", "appliance", "other"]);

export const interrogationResultSchema = z.object({
  ok: z.boolean(),
  issue: z.enum(["BLURRY", "DARK", "TOO_CLOSE", "NO_CONTEXT"]).nullable(),
  retakeInstruction: z.string(),
});

export const diffDamageSchema = z.object({
  room: z.string(),
  source_photo_id: z.string(),
  video_timestamp: z.number().nullable(),
  damage_label: z.string(),
  location_description: z.string(),
  severity: z.enum(["minor", "moderate", "severe"]),
  box_2d: z.array(z.number()),
  expert_suggestion: z.string(),
  item_category: z.string(),
  confidence: z.number(),
  category: findingCategorySchema,
  surface: findingSurfaceSchema,
  classification: classificationSchema,
  reasoning: z.string(),
});

/** Shape only; photo ids and boxes are checked deterministically in lib/engine/damage.ts. */
export const diffResultSchema = z.object({
  sameView: z.boolean(),
  viewAdvice: z.string(),
  damages: z.array(diffDamageSchema),
  ignoredChanges: z.array(z.string()),
  debugError: z.string().optional(),
});

export const auditResultSchema = z.object({
  findings: z.array(z.object({ room: z.string(), itemKey: z.string(), message: z.string() })),
  debugError: z.string().optional(),
});

export const letterResultSchema = z.object({
  de: z.object({ intro: z.string(), closing: z.string() }),
  en: z.object({ intro: z.string(), closing: z.string() }),
  debugError: z.string().optional(),
});

export const INTERROGATION_SCHEMA = {
  type: "object",
  properties: {
    ok: { type: "boolean" },
    issue: { type: ["string", "null"], enum: ["BLURRY", "DARK", "TOO_CLOSE", "NO_CONTEXT", null] },
    retakeInstruction: { type: "string" },
  },
  required: ["ok", "issue", "retakeInstruction"],
};

const DAMAGE_JSON_SCHEMA = {
  type: "object",
  properties: {
    room: { type: "string" },
    source_photo_id: { type: "string", description: "Id of the Move-Out photo the box is drawn on, exactly as given." },
    video_timestamp: { type: ["number", "null"] },
    damage_label: { type: "string" },
    location_description: { type: "string" },
    severity: { type: "string", enum: ["minor", "moderate", "severe"] },
    box_2d: { type: "array", items: { type: "integer" }, minItems: 4, maxItems: 4, description: "[ymin, xmin, ymax, xmax] normalized to 0-1000." },
    expert_suggestion: { type: "string" },
    item_category: { type: "string" },
    confidence: { type: "number", minimum: 0, maximum: 1 },
    category: { type: "string", enum: ["CRACK", "HOLE", "SCRATCH", "STAIN", "BURN", "WATER_DAMAGE", "BROKEN_FIXTURE", "MISSING_FIXTURE", "PAINT_DAMAGE", "OTHER"] },
    surface: { type: "string", enum: ["wall", "ceiling", "floor", "door", "window", "cabinet", "furniture_inventory", "sanitary", "appliance", "other"] },
    classification: { type: "string", enum: ["PRE_EXISTING", "NORMAL_WEAR", "NEW_DAMAGE"] },
    reasoning: { type: "string" },
  },
  required: ["room", "source_photo_id", "video_timestamp", "damage_label", "location_description", "severity", "box_2d", "expert_suggestion", "item_category", "confidence", "category", "surface", "classification", "reasoning"],
};

export const DIFF_SCHEMA = {
  type: "object",
  properties: {
    sameView: { type: "boolean" },
    viewAdvice: { type: "string" },
    damages: { type: "array", items: DAMAGE_JSON_SCHEMA },
    ignoredChanges: { type: "array", items: { type: "string" } },
  },
  required: ["sameView", "viewAdvice", "damages", "ignoredChanges"],
};

export { DAMAGE_JSON_SCHEMA };

export const AUDIT_SCHEMA = {
  type: "object",
  properties: {
    findings: {
      type: "array",
      items: {
        type: "object",
        properties: { room: { type: "string" }, itemKey: { type: "string" }, message: { type: "string" } },
        required: ["room", "itemKey", "message"],
      },
    },
  },
  required: ["findings"],
};

export const LETTER_SCHEMA = {
  type: "object",
  properties: {
    de: { type: "object", properties: { intro: { type: "string" }, closing: { type: "string" } }, required: ["intro", "closing"] },
    en: { type: "object", properties: { intro: { type: "string" }, closing: { type: "string" } }, required: ["intro", "closing"] },
  },
  required: ["de", "en"],
};

export type InterrogationResult = z.infer<typeof interrogationResultSchema>;
export type DiffResult = z.infer<typeof diffResultSchema>;
export type DiffDamage = z.infer<typeof diffDamageSchema>;
export type AuditResult = z.infer<typeof auditResultSchema>;
export type LetterResult = z.infer<typeof letterResultSchema>;
