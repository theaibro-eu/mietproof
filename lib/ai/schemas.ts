import { z } from "zod";

export const LIFESPAN_KEYS = ["washbasin", "interior_door", "wall_paint", "laminate", "parquet_solid", "stove_oven", "fridge", "dishwasher", "floor_user"] as const;

export const classificationSchema = z.enum(["PRE_EXISTING", "NORMAL_WEAR", "NEW_DAMAGE", "NO_MOVE_IN_BASELINE"]);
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

export const ITEM_CATEGORIES = [...LIFESPAN_KEYS, "other"] as const;
export const TRADES = ["painter", "plumber", "carpenter", "electrician", "flooring", "cleaning", "other"] as const;

export const repairPlanSchema = z.object({
  what_is_required: z.array(z.string()),
  materials_needed: z.array(z.string()),
  trade: z.enum(TRADES),
  estimated_labor_hours: z.number(),
  quantity: z.number(),
  unit: z.enum(["m2", "m", "piece", "hour"]),
});

/** Move-Out damage: describes the repair, never prices it. Labor hours are range-checked in lib/ai/diff.ts. */
export const moveOutDamageSchema = z.object({
  source_photo_id: z.string(),
  video_timestamp: z.number().nullable(),
  box_2d: z.array(z.number()),
  title: z.string(),
  location: z.string(),
  estimated_size: z.string(),
  classification: z.enum(["normal_wear", "pre_existing", "new_damage", "no_move_in_baseline"]),
  move_in_reference_photo_id: z.string().nullish(),
  confidence: z.number(),
  severity: z.enum(["minor", "moderate", "severe"]),
  classification_reason: z.string(),
  repair_plan: repairPlanSchema,
  item_category: z.string(),
  category: findingCategorySchema,
  surface: findingSurfaceSchema,
});

export const diffResultSchema = z.object({
  sameView: z.boolean(),
  viewAdvice: z.string(),
  damages: z.array(moveOutDamageSchema),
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

const MOVE_OUT_DAMAGE_JSON_SCHEMA = {
  type: "object",
  properties: {
    source_photo_id: { type: "string", description: "Id of the Move-Out photo the box is drawn on, exactly as given." },
    video_timestamp: { type: ["number", "null"] },
    box_2d: { type: "array", items: { type: "integer" }, minItems: 4, maxItems: 4, description: "[ymin, xmin, ymax, xmax] normalized to 0-1000." },
    title: { type: "string" },
    location: { type: "string" },
    estimated_size: { type: "string", description: "e.g. '25 cm long', 'about 0.5 m2'" },
    classification: { type: "string", enum: ["normal_wear", "pre_existing", "new_damage", "no_move_in_baseline"] },
    move_in_reference_photo_id: { type: ["string", "null"], description: "Id of the Move-In photo (IN1, IN2, ...) that shows this same area. null if no Move-In photo shows it." },
    confidence: { type: "number", minimum: 0, maximum: 100 },
    severity: { type: "string", enum: ["minor", "moderate", "severe"] },
    classification_reason: { type: "string", description: "One sentence." },
    repair_plan: {
      type: "object",
      properties: {
        what_is_required: { type: "array", items: { type: "string" }, description: "Ordered repair steps." },
        materials_needed: { type: "array", items: { type: "string" } },
        trade: { type: "string", enum: [...TRADES] },
        estimated_labor_hours: { type: "number", minimum: 0.25, maximum: 40 },
        quantity: { type: "number", minimum: 0 },
        unit: { type: "string", enum: ["m2", "m", "piece", "hour"] },
      },
      required: ["what_is_required", "materials_needed", "trade", "estimated_labor_hours", "quantity", "unit"],
    },
    item_category: { type: "string", enum: [...ITEM_CATEGORIES] },
    category: { type: "string", enum: ["CRACK", "HOLE", "SCRATCH", "STAIN", "BURN", "WATER_DAMAGE", "BROKEN_FIXTURE", "MISSING_FIXTURE", "PAINT_DAMAGE", "OTHER"] },
    surface: { type: "string", enum: ["wall", "ceiling", "floor", "door", "window", "cabinet", "furniture_inventory", "sanitary", "appliance", "other"] },
  },
  required: ["source_photo_id", "video_timestamp", "box_2d", "title", "location", "estimated_size", "classification", "move_in_reference_photo_id", "confidence", "severity", "classification_reason", "repair_plan", "item_category", "category", "surface"],
};

export const baselineCheckSchema = z.object({
  items: z.array(z.object({ index: z.number().int(), visible: z.boolean() })),
});

export const BASELINE_CHECK_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: { index: { type: "integer" }, visible: { type: "boolean" } },
        required: ["index", "visible"],
      },
    },
  },
  required: ["items"],
};

export const DIFF_SCHEMA = {
  type: "object",
  properties: {
    sameView: { type: "boolean" },
    viewAdvice: { type: "string" },
    damages: { type: "array", items: MOVE_OUT_DAMAGE_JSON_SCHEMA },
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
export type MoveOutDamage = z.infer<typeof moveOutDamageSchema>;
export type AuditResult = z.infer<typeof auditResultSchema>;
export type LetterResult = z.infer<typeof letterResultSchema>;
