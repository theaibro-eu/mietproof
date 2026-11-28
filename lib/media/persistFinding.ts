import { createFinding } from "@/lib/db/findings";
import { cropDamage, sha256OfUrl } from "@/lib/media/crop";
import { uploadMediaWithHash } from "@/lib/media/upload";
import type { PendingFinding } from "@/lib/session/pendingSuggestions";
import type { DamageFinding, Entry, Phase } from "@/types/mietproof";

/** Saves a user-confirmed damage with its deterministic crop and the hashes of crop and source photo. */
export async function persistConfirmedFinding(apartmentId: string, phase: Phase, entry: Entry, finding: PendingFinding): Promise<DamageFinding> {
  const source = finding.sourcePhotoUrl ?? entry.photoUrls.at(-1) ?? null;
  let cropUrl: string | null = null;
  let cropSha256: string | null = null;
  if (source && !finding.manual) {
    const crop = await cropDamage(source, finding.box);
    try {
      const stored = await uploadMediaWithHash(apartmentId, phase, entry.room, `${entry.itemKey}-crop`, crop.blob);
      cropUrl = stored.url;
      cropSha256 = stored.sha256;
    } finally {
      URL.revokeObjectURL(crop.objectUrl);
    }
  }
  const sourceSha256 = source ? entry.photoMeta[source]?.sha256 ?? await sha256OfUrl(source).catch(() => null) : null;
  return createFinding(entry.id, {
    category: finding.category, surface: finding.surface, box: finding.box,
    aiClassification: finding.aiClassification, classification: finding.classification, confirmed: true,
    neutralDescription: finding.neutralDescription, reasoning: finding.reasoning, confidence: finding.confidence,
    damageLabel: finding.damageLabel, locationDescription: finding.locationDescription, severity: finding.severity,
    expertSuggestion: finding.expertSuggestion, itemCategory: finding.itemCategory, confidenceScore: finding.confidenceScore ?? null,
    sourcePhotoUrl: source, sourceSha256, videoTimestamp: finding.videoTimestamp ?? null, cropUrl, cropSha256,
    estimatedSize: finding.estimatedSize ?? null, repairPlan: finding.repairPlan ?? null, costEstimate: finding.costEstimate ?? null,
    quoteEur: finding.quoteEur ?? null, ageYears: finding.ageYears ?? null,
    lifespanKey: finding.lifespanKey ?? null, customLifespanYears: finding.customLifespanYears ?? null,
  });
}

export type SettlementPatch = Partial<Pick<PendingFinding, "quoteEur" | "ageYears" | "lifespanKey" | "customLifespanYears" | "costEstimate">>;

/** Maps a card edit to a DB patch; a typed quote marks the cost source as "quote". */
export function toFindingPatch(patch: SettlementPatch) {
  return { ...patch, ...(patch.quoteEur !== undefined ? { costSource: patch.quoteEur === null ? null : "quote" as const } : {}) };
}
