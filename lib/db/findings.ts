import { getSupabaseClient } from "@/lib/db/supabase";
import type { Classification, DamageFinding, FindingCategory, FindingSurface, RepairCostEstimate, RepairPlan, Severity } from "@/types/mietproof";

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
  damageLabel?: string | null;
  locationDescription?: string | null;
  severity?: Severity | null;
  expertSuggestion?: string | null;
  itemCategory?: string | null;
  confidenceScore?: number | null;
  sourcePhotoUrl?: string | null;
  sourceSha256?: string | null;
  videoTimestamp?: number | null;
  cropUrl?: string | null;
  cropSha256?: string | null;
  estimatedSize?: string | null;
  repairPlan?: RepairPlan | null;
  costEstimate?: RepairCostEstimate | null;
  quoteEur?: number | null;
  ageYears?: number | null;
  lifespanKey?: string | null;
  customLifespanYears?: number | null;
}

export type FindingPatch = Partial<Pick<DamageFinding, "classification" | "confirmed" | "rejected" | "quoteEur" | "ageYears" | "lifespanKey" | "customLifespanYears" | "costSource" | "costReferenceKey" | "cropUrl" | "cropSha256" | "costEstimate">>;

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
  damage_label?: string | null;
  location_description?: string | null;
  severity?: Severity | null;
  expert_suggestion?: string | null;
  item_category?: string | null;
  confidence_score?: number | null;
  source_photo_url?: string | null;
  source_sha256?: string | null;
  video_timestamp?: number | null;
  crop_url?: string | null;
  crop_sha256?: string | null;
  rejected?: boolean | null;
  quote_eur?: number | null;
  age_years?: number | null;
  lifespan_key?: string | null;
  custom_lifespan_years?: number | null;
  cost_source?: "quote" | "estimate" | null;
  cost_reference_key?: string | null;
  estimated_size?: string | null;
  repair_plan?: RepairPlan | null;
  cost_estimate?: RepairCostEstimate | null;
  created_at: string;
}

const PATCH_COLUMNS: Record<keyof FindingPatch, string> = {
  classification: "classification",
  confirmed: "confirmed",
  rejected: "rejected",
  quoteEur: "quote_eur",
  ageYears: "age_years",
  lifespanKey: "lifespan_key",
  customLifespanYears: "custom_lifespan_years",
  costSource: "cost_source",
  costReferenceKey: "cost_reference_key",
  cropUrl: "crop_url",
  cropSha256: "crop_sha256",
  costEstimate: "cost_estimate",
};

const LEGACY_COLUMNS = new Set(["entry_id", "category", "surface", "box", "ai_classification", "classification", "confirmed", "neutral_description", "reasoning", "confidence"]);

const missingColumn = (error: { code?: string; message?: string }) => error.code === "PGRST204" || /column/i.test(error.message ?? "");

export class EvidenceMigrationNeededError extends Error {
  constructor() {
    super("Database update needed: run the pending files in supabase/migrations (008, 009, 010) in the Supabase SQL editor.");
    this.name = "EvidenceMigrationNeededError";
  }
}

export async function getFindings(entryId: string): Promise<DamageFinding[]> {
  return getFindingsForEntries([entryId]);
}

export async function getFindingsForEntries(entryIds: string[]): Promise<DamageFinding[]> {
  if (entryIds.length === 0) return [];
  const { data, error } = await getSupabaseClient().from("findings").select("*").in("entry_id", entryIds).order("created_at");
  if (error) throw error;
  return (data as FindingRow[]).map(mapFinding);
}

export async function createFinding(entryId: string, finding: FindingInput): Promise<DamageFinding> {
  const row: Record<string, unknown> = {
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
    damage_label: finding.damageLabel ?? null,
    location_description: finding.locationDescription ?? null,
    severity: finding.severity ?? null,
    expert_suggestion: finding.expertSuggestion ?? null,
    item_category: finding.itemCategory ?? null,
    confidence_score: finding.confidenceScore ?? null,
    source_photo_url: finding.sourcePhotoUrl ?? null,
    source_sha256: finding.sourceSha256 ?? null,
    video_timestamp: finding.videoTimestamp ?? null,
    crop_url: finding.cropUrl ?? null,
    crop_sha256: finding.cropSha256 ?? null,
    estimated_size: finding.estimatedSize ?? null,
    repair_plan: finding.repairPlan ?? null,
    ...(finding.costEstimate ? { cost_estimate: finding.costEstimate } : {}),
    quote_eur: finding.quoteEur ?? null,
    age_years: finding.ageYears ?? null,
    lifespan_key: finding.lifespanKey ?? null,
    custom_lifespan_years: finding.customLifespanYears ?? null,
    ...(finding.quoteEur != null ? { cost_source: "quote" } : {}),
  };
  const supabase = getSupabaseClient();
  let result = await supabase.from("findings").insert(row).select("*").single();
  // Step down one migration at a time (010 → 009 → 008 → base) so a missing column never loses the finding.
  if (result.error && missingColumn(result.error) && "cost_estimate" in row) {
    delete row.cost_estimate;
    result = await supabase.from("findings").insert(row).select("*").single();
  }
  if (result.error && missingColumn(result.error)) {
    const without009 = Object.fromEntries(Object.entries(row).filter(([k]) => k !== "estimated_size" && k !== "repair_plan"));
    result = await supabase.from("findings").insert(without009).select("*").single();
  }
  if (result.error && missingColumn(result.error)) {
    result = await supabase.from("findings").insert(Object.fromEntries(Object.entries(row).filter(([k]) => LEGACY_COLUMNS.has(k)))).select("*").single();
  }
  if (result.error) throw result.error;
  return mapFinding(result.data as FindingRow);
}

export async function updateFinding(findingId: string, patch: FindingPatch): Promise<void> {
  const payload: Record<string, unknown> = {};
  for (const [key, column] of Object.entries(PATCH_COLUMNS) as [keyof FindingPatch, string][]) {
    if (patch[key] !== undefined) payload[column] = patch[key];
  }
  const { error } = await getSupabaseClient().from("findings").update(payload).eq("id", findingId);
  if (error) {
    // The stored estimate is a cache; before migration 010 it simply is not persisted.
    if (missingColumn(error) && Object.keys(payload).every((k) => k === "cost_estimate")) return;
    if (missingColumn(error)) throw new EvidenceMigrationNeededError();
    throw error;
  }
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
    damageLabel: row.damage_label ?? null,
    locationDescription: row.location_description ?? null,
    severity: row.severity ?? null,
    expertSuggestion: row.expert_suggestion ?? null,
    itemCategory: row.item_category ?? null,
    confidenceScore: row.confidence_score == null ? null : Number(row.confidence_score),
    sourcePhotoUrl: row.source_photo_url ?? null,
    sourceSha256: row.source_sha256 ?? null,
    videoTimestamp: row.video_timestamp == null ? null : Number(row.video_timestamp),
    cropUrl: row.crop_url ?? null,
    cropSha256: row.crop_sha256 ?? null,
    rejected: row.rejected ?? false,
    quoteEur: row.quote_eur == null ? null : Number(row.quote_eur),
    ageYears: row.age_years == null ? null : Number(row.age_years),
    lifespanKey: row.lifespan_key ?? null,
    customLifespanYears: row.custom_lifespan_years == null ? null : Number(row.custom_lifespan_years),
    costSource: row.cost_source ?? null,
    costReferenceKey: row.cost_reference_key ?? null,
    estimatedSize: row.estimated_size ?? null,
    repairPlan: row.repair_plan && typeof row.repair_plan === "object" ? row.repair_plan : null,
    costEstimate: row.cost_estimate && typeof row.cost_estimate === "object" ? row.cost_estimate : null,
    createdAt: row.created_at,
  };
}
