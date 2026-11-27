import { z } from "zod";

export const classificationSchema = z.enum(["PRE_EXISTING", "NORMAL_WEAR", "NEW_DAMAGE"]);

export const interrogationResultSchema = z.object({
  ok: z.boolean(),
  issue: z.enum(["BLURRY", "DARK", "TOO_CLOSE", "NO_CONTEXT"]).nullable(),
  retakeInstruction: z.string(),
});

export const diffResultSchema = z.object({
  classification: classificationSchema,
  neutralDescription: z.string(),
  reasoning: z.string(),
  confidence: z.enum(["low", "medium", "high"]),
  additionalPhotoRequest: z.string().nullable().default(null),
});

export const auditResultSchema = z.object({
  findings: z.array(z.object({ room: z.string(), itemKey: z.string(), message: z.string() })),
});

export const letterResultSchema = z.object({
  de: z.object({ intro: z.string(), closing: z.string() }),
  en: z.object({ intro: z.string(), closing: z.string() }),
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
    classification: { type: "string", enum: ["PRE_EXISTING", "NORMAL_WEAR", "NEW_DAMAGE"] },
    neutralDescription: { type: "string" },
    reasoning: { type: "string" },
    confidence: { type: "string", enum: ["low", "medium", "high"] },
    additionalPhotoRequest: { type: ["string", "null"] },
  },
  required: ["classification", "neutralDescription", "reasoning", "confidence", "additionalPhotoRequest"],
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
export type AuditResult = z.infer<typeof auditResultSchema>;
export type LetterResult = z.infer<typeof letterResultSchema>;
