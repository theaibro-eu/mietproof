import { generateJson } from "@/lib/ai/generateJson";
import { auditInstruction } from "@/lib/ai/prompts";
import { AUDIT_SCHEMA, auditResultSchema, type AuditResult } from "@/lib/ai/schemas";

export interface AuditEntryInput {
  room: string;
  itemKey: string;
  classification: string | null;
  description: string | null;
  note: string | null;
  checkOk: boolean | null;
}

export async function auditMoveOut(entries: AuditEntryInput[]): Promise<AuditResult> {
  try {
    return await generateJson(`Move-Out entries:\n${JSON.stringify(entries)}`, auditInstruction, AUDIT_SCHEMA, auditResultSchema);
  } catch {
    return { findings: [] };
  }
}
