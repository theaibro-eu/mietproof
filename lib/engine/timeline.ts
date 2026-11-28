import type { Apartment, ClaimResponse, ClaimSnapshot } from "@/types/mietproof";

export interface TimelineEvent {
  label: string;
  at: string | null;
  hash: string | null;
  detail?: string;
}

/** Evidence chain in fixed order; missing steps are kept with at=null so gaps stay visible. */
export function buildTimeline(apartment: Pick<Apartment, "moveInLockedAt" | "moveInHash" | "tenantMoveOutSubmittedAt" | "tenantMoveOutHash" | "moveOutLockedAt" | "moveOutHash">, claims: ClaimSnapshot[], responses: ClaimResponse[]): TimelineEvent[] {
  const events: TimelineEvent[] = [
    { label: "Move-In locked", at: apartment.moveInLockedAt, hash: apartment.moveInHash },
    { label: "Move-Out submitted by the tenant", at: apartment.tenantMoveOutSubmittedAt, hash: apartment.tenantMoveOutHash },
    { label: "Landlord review (Move-Out signed)", at: apartment.moveOutLockedAt, hash: apartment.moveOutHash },
  ];
  const sorted = [...claims].sort((a, b) => a.version - b.version);
  if (sorted.length === 0) events.push({ label: "Claim sent", at: null, hash: null });
  for (const claim of sorted) {
    events.push({ label: `Claim v${claim.version} sent`, at: claim.sentAt, hash: claim.hash, detail: `${claim.lines.length} line(s)` });
    const own = responses.filter((r) => r.claimId === claim.id);
    if (own.length) {
      const last = own.reduce((a, b) => (Date.parse(a.respondedAt) > Date.parse(b.respondedAt) ? a : b));
      const disputed = own.filter((r) => r.response === "disputed").length;
      events.push({ label: `Tenant response to claim v${claim.version}`, at: last.respondedAt, hash: null, detail: `${own.length - disputed} accepted · ${disputed} disputed` });
    }
  }
  if (sorted.length > 0 && !responses.some((r) => r.claimId === sorted[sorted.length - 1].id)) {
    events.push({ label: `Tenant response to claim v${sorted[sorted.length - 1].version}`, at: null, hash: null });
  }
  return events;
}
