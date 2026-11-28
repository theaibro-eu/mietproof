import type { Damage, MergeCounts, MergedItem, MergeStatus } from "@/types/mietproof";

export interface PresenceInfo {
  landlordDocumented: boolean;
  tenantDocumented: boolean;
}

/** Final status is decided here, never by the model: presence first, then one-sided damage or conflicting views. */
export function resolveStatus(item: Pick<MergedItem, "status" | "discrepancyDetected" | "damages">, presence: PresenceInfo): MergeStatus {
  if (presence.landlordDocumented && !presence.tenantDocumented) return "landlord_only";
  if (presence.tenantDocumented && !presence.landlordDocumented) return "tenant_only";
  const oneSided = item.damages.some((d: Damage) => d.visibleIn !== "both");
  if (oneSided || item.discrepancyDetected || item.status === "different") return "different";
  return "agreed";
}

export function finalizeItems(items: MergedItem[], presenceOf: (item: MergedItem) => PresenceInfo, suggestFor: (item: MergedItem) => string): MergedItem[] {
  return items.map((item) => {
    const status = resolveStatus(item, presenceOf(item));
    const discrepancyDetected = status === "different";
    const needsAdvice = status === "different" || item.damages.length > 0;
    const userActionSuggestion = needsAdvice ? item.userActionSuggestion.trim() || suggestFor({ ...item, status }) : item.userActionSuggestion.trim();
    return { ...item, status, discrepancyDetected, userActionSuggestion };
  });
}

export function countStatuses(items: MergedItem[]): MergeCounts {
  return {
    agreed: items.filter((i) => i.status === "agreed").length,
    different: items.filter((i) => i.status === "different").length,
    landlordOnly: items.filter((i) => i.status === "landlord_only").length,
    tenantOnly: items.filter((i) => i.status === "tenant_only").length,
  };
}

export function formatCounts(c: MergeCounts): string {
  return `${c.agreed} agreed · ${c.different} different · ${c.landlordOnly} landlord only · ${c.tenantOnly} tenant only`;
}

/** Built from the final items, so the summary can never contradict the cards. */
export function buildSummary(items: MergedItem[], labelOf: (item: MergedItem) => string): string {
  const counts = countStatuses(items);
  const damages = items.flatMap((i) => i.damages.map((d) => `${d.damageLabel} (${labelOf(i)})`));
  const head = counts.different === 0
    ? "Both reports agree on every documented item."
    : `${counts.different} item${counts.different === 1 ? "" : "s"} differ between the reports and need a look.`;
  const damageText = damages.length ? ` Damage noted: ${damages.slice(0, 5).join("; ")}${damages.length > 5 ? "; …" : ""}.` : "";
  return `${head}${damageText} ${formatCounts(counts)}.`;
}

export function defaultSuggestion(item: MergedItem, role: "landlord" | "tenant" | "both" = "both"): string {
  if (item.status === "different") {
    const advice = "Compare both photos, then add a close-up with a scale reference and a short note describing the condition.";
    return role === "tenant" ? `Tenant: ${advice}` : role === "landlord" ? `Landlord: ${advice}` : advice;
  }
  if (item.damages.length) return "Confirm the documented damage in both reports so it is recorded as pre-existing.";
  return "";
}

/** Old saved reports used "discrepancy" and had no counters; normalise them for display. */
export function normalizeStoredReport<T extends { items: MergedItem[]; counts?: MergeCounts }>(report: T | null): T | null {
  if (!report) return null;
  const items = report.items.map((i) => ({
    ...i,
    status: (i.status as string) === "discrepancy" ? "different" as const : i.status,
    damages: i.damages ?? [],
    discrepancyDetected: i.discrepancyDetected ?? (i.status as string) === "discrepancy",
    userActionSuggestion: i.userActionSuggestion ?? "",
  }));
  return { ...report, items, counts: countStatuses(items) };
}
