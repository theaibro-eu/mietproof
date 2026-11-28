import type { Classification, FindingCategory, FindingSurface } from "@/types/mietproof";

export interface PendingFinding {
  id: string;
  savedId?: string;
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

export interface PendingSuggestion {
  sameView: boolean;
  viewAdvice: string;
  findings: PendingFinding[];
  ignoredChanges: string[];
  debugError?: string;
}

const key = (apartmentId: string) => `mietproof.findings.v2.${apartmentId}`;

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
