import type { Classification } from "@/types/mietproof";

export interface PendingSuggestion {
  classification: Classification;
  neutralDescription: string;
  reasoning: string;
  confidence: "low" | "medium" | "high";
  additionalPhotoRequest?: string | null;
  costMinEur?: number | null;
  costMaxEur?: number | null;
  itemCategory?: string | null;
}

const key = (apartmentId: string) => `mietproof.suggestions.${apartmentId}`;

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
