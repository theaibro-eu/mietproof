import { getSupabaseClient } from "@/lib/db/supabase";
import type { Classification, DamageFinding, FindingCategory, FindingSurface } from "@/types/mietproof";

export interface FindingInput {
  category: FindingCategory;
  surface: FindingSurface;
  box: [number, number, number, number];
  aiClassification: Classification;
  classification: Classification;
  confirmed: boolean;
  neutralDescription: string;
  reasoning: string;
  confidence: "low" | "medium" | "high";
}

interface FindingRow {
  id: string;
  entry_id: string;
  category: FindingCategory;
  surface: FindingSurface;
  box: [number, number, number, number];
  ai_classification: Classification;
  classification: Classification;
  confirmed: boolean;
  neutral_description: string;
  reasoning: string;
  confidence: "low" | "medium" | "high";
  created_at: string;
}

export async function getFindings(entryId: string): Promise<DamageFinding[]> {
  const { data, error } = await getSupabaseClient().from("findings").select("*").eq("entry_id", entryId).order("created_at");
  if (error) throw error;
  return (data as FindingRow[]).map(mapFinding);
}

export async function createFinding(entryId: string, finding: FindingInput): Promise<DamageFinding> {
  const { data, error } = await getSupabaseClient().from("findings").insert({
    entry_id: entryId,
    category: finding.category,
    surface: finding.surface,
    box: finding.box,
    ai_classification: finding.aiClassification,
    classification: finding.classification,
    confirmed: finding.confirmed,
    neutral_description: finding.neutralDescription,
    reasoning: finding.reasoning,
    confidence: finding.confidence,
  }).select("*").single();
  if (error) throw error;
  return mapFinding(data as FindingRow);
}

export async function updateFinding(findingId: string, classification: Classification, confirmed: boolean): Promise<void> {
  const { error } = await getSupabaseClient().from("findings").update({ classification, confirmed }).eq("id", findingId);
  if (error) throw error;
}

function mapFinding(row: FindingRow): DamageFinding {
  return {
    id: row.id,
    entryId: row.entry_id,
    category: row.category,
    surface: row.surface,
    box: row.box,
    aiClassification: row.ai_classification,
    classification: row.classification,
    confirmed: row.confirmed,
    neutralDescription: row.neutral_description,
    reasoning: row.reasoning,
    confidence: row.confidence,
    createdAt: row.created_at,
  };
}