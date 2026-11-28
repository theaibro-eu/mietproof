import { z } from "zod";

export const LIFESPAN_KEYS = ["washbasin", "interior_door", "wall_paint", "laminate", "parquet_solid", "stove_oven", "fridge", "dishwasher", "floor_user"] as const;

export const classificationSchema = z.enum(["PRE_EXISTING", "NORMAL_WEAR", "NEW_DAMAGE"]);
export const findingCategorySchema = z.enum(["CRACK", "HOLE", "SCRATCH", "STAIN", "BURN", "WATER_DAMAGE", "BROKEN_FIXTURE", "MISSING_FIXTURE", "PAINT_DAMAGE", "OTHER"]);
export const findingSurfaceSchema = z.enum(["wall", "ceiling", "floor", "door", "window", "cabinet", "furniture_inventory", "sanitary", "appliance", "other"]);
const normalizedBoxSchema = z.tuple([
  z.number().int().min(0).max(1000), z.number().int().min(0).max(1000),
  z.number().int().min(0).max(1000), z.number().int().min(0).max(1000),
]).refine(([ymin, xmin, ymax, xmax]) => ymin <= ymax && xmin <= xmax);

export const interrogationResultSchema = z.object({
  ok: z.boolean(),
  issue: z.enum(["BLURRY", "DARK", "TOO_CLOSE", "NO_CONTEXT"]).nullable(),
  retakeInstruction: z.string(),
});

export const diffFindingSchema = z.object({
  category: findingCategorySchema,
  surface: findingSurfaceSchema,
  box: normalizedBoxSchema,
  classification: classificationSchema,
  neutralDescription: z.string(),
  reasoning: z.string(),
  confidence: z.enum(["low", "medium", "high"]),
});

export const diffResultSchema = z.object({
  sameView: z.boolean(),
  viewAdvice: z.string(),
  findings: z.array(diffFindingSchema),
  ignoredChanges: z.array(z.string()),
  debugError: z.string().optional(),
}).superRefine((result, context) => {
  if (!result.sameView && result.findings.length > 0) {
    context.addIssue({ code: "custom", path: ["findings"], message: "A mismatched view cannot contain findings." });
  }
  if (result.sameView && result.viewAdvice.trim()) {
    context.addIssue({ code: "custom", path: ["viewAdvice"], message: "View advice is only valid when views do not match." });
  }
  if (!result.sameView && !result.viewAdvice.trim()) {
    context.addIssue({ code: "custom", path: ["viewAdvice"], message: "A mismatched view requires a retake instruction." });
  }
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

export const DIFF_SCHEMA = {
  type: "object",
  properties: {
    sameView: { type: "boolean" },
    viewAdvice: { type: "string" },
    findings: {
      type: "array",
      items: {
        type: "object",
        properties: {
          category: { type: "string", enum: ["CRACK", "HOLE", "SCRATCH", "STAIN", "BURN", "WATER_DAMAGE", "BROKEN_FIXTURE", "MISSING_FIXTURE", "PAINT_DAMAGE", "OTHER"] },
          surface: { type: "string", enum: ["wall", "ceiling", "floor", "door", "window", "cabinet", "furniture_inventory", "sanitary", "appliance", "other"] },
          box: { type: "array", items: { type: "integer", minimum: 0, maximum: 1000 }, minItems: 4, maxItems: 4 },
          classification: { type: "string", enum: ["PRE_EXISTING", "NORMAL_WEAR", "NEW_DAMAGE"] },
          neutralDescription: { type: "string" },
          reasoning: { type: "string" },
          confidence: { type: "string", enum: ["low", "medium", "high"] },
        },
        required: ["category", "surface", "box", "classification", "neutralDescription", "reasoning", "confidence"],
      },
    },
    ignoredChanges: { type: "array", items: { type: "string" } },
  },
  required: ["sameView", "viewAdvice", "findings", "ignoredChanges"],
};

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
export type DiffFinding = z.infer<typeof diffFindingSchema>;
export type AuditResult = z.infer<typeof auditResultSchema>;
export type LetterResult = z.infer<typeof letterResultSchema>;
