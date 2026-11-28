import type { Classification, FindingCategory, FindingSurface, RepairCostEstimate, RepairPlan, Severity } from "@/types/mietproof";

export interface PendingFinding {
  id: string;
  savedId?: string;
  category: FindingCategory;
  surface: FindingSurface;
  box: [number, number, number, number];
  aiClassification: Classification;
  classification: Classification;
  confirmed: boolean;
  rejected?: boolean;
  manual?: boolean;
  neutralDescription: string;
  reasoning: string;
  confidence: "low" | "medium" | "high";
  confidenceScore?: number | null;
  damageLabel?: string | null;
  locationDescription?: string | null;
  severity?: Severity | null;
  expertSuggestion?: string | null;
  itemCategory?: string | null;
  sourcePhotoUrl?: string | null;
  videoTimestamp?: number | null;
  cropUrl?: string | null;
  estimatedSize?: string | null;
  repairPlan?: RepairPlan | null;
  costEstimate?: RepairCostEstimate | null;
  quoteEur?: number | null;
  ageYears?: number | null;
  lifespanKey?: string | null;
  customLifespanYears?: number | null;
}

export interface PendingSuggestion {
  sameView: boolean;
  viewAdvice: string;
  findings: PendingFinding[];
  ignoredChanges: string[];
  aiOffline?: boolean;
  debugError?: string;
}

const key = (apartmentId: string) => `mietproof.findings.v3.${apartmentId}`;

export function getPendingSuggestions(apartmentId: string): Record<string, PendingSuggestion> {
  try {
    const raw = window.localStorage.getItem(key(apartmentId));
    return raw ? (JSON.parse(raw) as Record<string, PendingSuggestion>) : {};
  } catch {
    return {};
  }
}

export function setPendingSuggestion(apartmentId: string, entryKey: string, suggestion: PendingSuggestion | null): void {
  try {
    const all = getPendingSuggestions(apartmentId);
    if (suggestion) all[entryKey] = suggestion;
    else delete all[entryKey];
    window.localStorage.setItem(key(apartmentId), JSON.stringify(all));
  } catch {
    return;
  }
}
