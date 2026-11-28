import { describe, expect, it } from "vitest";
import { buildTimeline } from "@/lib/engine/timeline";
import type { ClaimResponse, ClaimSnapshot } from "@/types/mietproof";

const apt = {
  moveInLockedAt: "2026-01-01T10:00:00.000Z", moveInHash: "h-in",
  tenantMoveOutSubmittedAt: "2026-10-01T10:00:00.000Z", tenantMoveOutHash: "h-tenant",
  moveOutLockedAt: "2026-10-02T10:00:00.000Z", moveOutHash: "h-out",
};
const claim = (version: number, id: string): ClaimSnapshot => ({ id, tenancyId: "t", version, lines: [], totals: { demandEur: 0, maxFairEur: 0, savedEur: 0 }, sentAt: `2026-10-0${2 + version}T10:00:00.000Z`, hash: `h-claim-${version}` });
const response = (claimId: string, r: "accepted" | "disputed", at: string): ClaimResponse => ({ id: `${claimId}-${at}`, claimId, lineKey: "l", response: r, comment: null, counterAmountEur: null, respondedAt: at });

describe("buildTimeline", () => {
  it("lists the evidence chain in order with hashes", () => {
    const events = buildTimeline(apt, [claim(1, "c1")], [response("c1", "disputed", "2026-10-05T10:00:00.000Z")]);
    expect(events.map((e) => e.label)).toEqual([
      "Move-In locked", "Move-Out submitted by the tenant", "Landlord review (Move-Out signed)", "Claim v1 sent", "Tenant response to claim v1",
    ]);
    expect(events[1].hash).toBe("h-tenant");
    expect(events[3].hash).toBe("h-claim-1");
    expect(events[4].detail).toBe("0 accepted · 1 disputed");
  });
  it("keeps missing steps visible", () => {
    const events = buildTimeline({ ...apt, tenantMoveOutSubmittedAt: null, tenantMoveOutHash: null }, [], []);
    expect(events[1].at).toBeNull();
    expect(events.at(-1)).toEqual({ label: "Claim sent", at: null, hash: null });
  });
  it("shows a pending response for the latest claim version", () => {
    const events = buildTimeline(apt, [claim(1, "c1"), claim(2, "c2")], [response("c1", "accepted", "2026-10-04T10:00:00.000Z")]);
    expect(events.at(-1)).toEqual({ label: "Tenant response to claim v2", at: null, hash: null });
  });
});
