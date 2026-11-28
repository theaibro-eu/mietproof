import { describe, expect, it } from "vitest";
import { austrianLifespans } from "@/data/austrianLifespans";
import { boxToPixelRect, confidenceBucket, isValidBox, stripPhotoIds, validateDamages, type PhotoRef } from "@/lib/engine/damage";
import { buildSummary, countStatuses, finalizeItems, formatCounts, resolveStatus } from "@/lib/engine/mergeRules";
import { damageLine } from "@/lib/engine/zeitwert";
import type { Damage, MergedItem } from "@/types/mietproof";

const photos: PhotoRef[] = [
  { id: "L1", url: "https://x/l1.jpg", owner: "landlord" },
  { id: "T1", url: "https://x/t1.jpg", owner: "tenant" },
];

const raw = (patch: Record<string, unknown> = {}) => ({
  room: "bedroom", source_photo_id: "T1", video_timestamp: null, damage_label: "Hairline crack",
  location_description: "above bedside table", severity: "minor", box_2d: [100, 200, 300, 400],
  expert_suggestion: "Fill and repaint", item_category: "wall", confidence: 0.8, ...patch,
});

describe("isValidBox", () => {
  it("accepts ordered 0–1000 boxes", () => expect(isValidBox([0, 0, 1000, 1000])).toBe(true));
  it("rejects out-of-range values", () => expect(isValidBox([0, 0, 1001, 10])).toBe(false));
  it("rejects min >= max", () => {
    expect(isValidBox([300, 0, 300, 10])).toBe(false);
    expect(isValidBox([0, 500, 10, 400])).toBe(false);
  });
  it("rejects wrong shape", () => expect(isValidBox([1, 2, 3])).toBe(false));
});

describe("validateDamages", () => {
  it("keeps a damage on a known photo and maps it", () => {
    const [d] = validateDamages([raw()], photos, "bedroom");
    expect(d.sourcePhotoUrl).toBe("https://x/t1.jpg");
    expect(d.visibleIn).toBe("tenant");
    expect(d.box2d).toEqual([100, 200, 300, 400]);
  });
  it("rejects unknown photo ids and invalid boxes", () => {
    expect(validateDamages([raw({ source_photo_id: "X9" })], photos, "bedroom")).toHaveLength(0);
    expect(validateDamages([raw({ box_2d: [500, 0, 400, 10] })], photos, "bedroom")).toHaveLength(0);
    expect(validateDamages([raw({ box_2d: [0, 0, 10, 2000] })], photos, "bedroom")).toHaveLength(0);
  });
  it("clamps confidence and defaults severity", () => {
    const [d] = validateDamages([raw({ confidence: 4, severity: "catastrophic" })], photos, "bedroom");
    expect(d.confidence).toBe(1);
    expect(d.severity).toBe("minor");
  });
  it("buckets confidence", () => {
    expect(confidenceBucket(0.9)).toBe("high");
    expect(confidenceBucket(0.5)).toBe("medium");
    expect(confidenceBucket(0.1)).toBe("low");
  });
});

describe("stripPhotoIds", () => {
  it("replaces internal photo ids with plain words", () => {
    expect(stripPhotoIds("A crack is present in OUT1 that was not present in IN1.")).toBe("A crack is present in the Move-Out photo that was not present in the Move-In photo.");
    expect(stripPhotoIds("Visible in [T2] only")).toBe("Visible in the tenant's photo only");
  });
  it("leaves normal words alone", () => expect(stripPhotoIds("OUTLET near TV, T-shaped crack")).toBe("OUTLET near TV, T-shaped crack"));
});

describe("boxToPixelRect", () => {
  it("converts and pads by 15%", () => {
    expect(boxToPixelRect([100, 100, 200, 200], 1000, 1000)).toEqual({ x: 85, y: 85, width: 130, height: 130 });
  });
  it("clamps to the image edges", () => {
    const r = boxToPixelRect([0, 0, 1000, 1000], 800, 600);
    expect(r).toEqual({ x: 0, y: 0, width: 800, height: 600 });
  });
  it("scales to non-square images", () => {
    expect(boxToPixelRect([500, 500, 1000, 1000], 400, 200, 0)).toEqual({ x: 200, y: 100, width: 200, height: 100 });
  });
});

const damage = (visibleIn: Damage["visibleIn"]): Damage => ({
  room: "bedroom", sourcePhotoId: "T1", sourcePhotoUrl: "u", videoTimestamp: null, damageLabel: "Wall crack",
  locationDescription: "", severity: "minor", box2d: [1, 1, 2, 2], expertSuggestion: "", itemCategory: "wall", confidence: 0.8, visibleIn,
});
const item = (patch: Partial<MergedItem> = {}): MergedItem => ({
  room: "bedroom", itemKey: "general", status: "agreed", discrepancyDetected: false, damages: [],
  userActionSuggestion: "", landlordView: "", tenantView: "", note: "", ...patch,
});
const both = { landlordDocumented: true, tenantDocumented: true };

describe("merge rules", () => {
  it("forces different when damage is visible to one party only", () => {
    expect(resolveStatus(item({ damages: [damage("tenant")] }), both)).toBe("different");
  });
  it("keeps agreed when damage is visible to both", () => {
    expect(resolveStatus(item({ damages: [damage("both")] }), both)).toBe("agreed");
  });
  it("uses presence for one-sided documentation", () => {
    expect(resolveStatus(item(), { landlordDocumented: true, tenantDocumented: false })).toBe("landlord_only");
    expect(resolveStatus(item(), { landlordDocumented: false, tenantDocumented: true })).toBe("tenant_only");
  });
  it("counters and summary agree with the final items", () => {
    const final = finalizeItems(
      [item({ damages: [damage("tenant")] }), item({ itemKey: "floor" })],
      () => both,
      () => "check it",
    );
    expect(final[0].status).toBe("different");
    expect(final[0].userActionSuggestion).toBe("check it");
    const counts = countStatuses(final);
    expect(counts).toEqual({ agreed: 1, different: 1, landlordOnly: 0, tenantOnly: 0 });
    const summary = buildSummary(final, (i) => i.itemKey);
    expect(summary).toContain("1 item differ");
    expect(summary).toContain("Wall crack");
    expect(summary).toContain(formatCounts(counts));
  });
  it("never reports all agreed while a one-sided crack exists", () => {
    const final = finalizeItems([item({ status: "agreed", damages: [damage("tenant")] })], () => both, () => "x");
    expect(buildSummary(final, () => "Bedroom")).not.toContain("agree on every");
  });
});

describe("damageLine", () => {
  const base = { id: "f1", label: "Bedroom wall: hairline crack", confirmed: true, rejected: false, classification: "NEW_DAMAGE", quoteEur: 200, ageYears: 4, lifespanKey: "wall_paint", customLifespanYears: null };
  it("computes depreciation for a confirmed damage", () => {
    const line = damageLine(base, austrianLifespans);
    expect(line?.maxFairEur).toBe(100);
    expect(line?.label).toBe("Bedroom wall: hairline crack");
  });
  it("skips rejected, unconfirmed or non-damage findings", () => {
    expect(damageLine({ ...base, rejected: true }, austrianLifespans)).toBeNull();
    expect(damageLine({ ...base, confirmed: false }, austrianLifespans)).toBeNull();
    expect(damageLine({ ...base, classification: "NORMAL_WEAR" }, austrianLifespans)).toBeNull();
  });
  it("uses the custom lifespan for user-set entries", () => {
    expect(damageLine({ ...base, lifespanKey: "floor_user", customLifespanYears: 10, ageYears: 5 }, austrianLifespans)?.maxFairEur).toBe(100);
    expect(damageLine({ ...base, lifespanKey: "floor_user" }, austrianLifespans)).toBeNull();
  });
});
