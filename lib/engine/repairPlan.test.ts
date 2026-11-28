import { describe, expect, it } from "vitest";
import { normalizeItemCategory, normalizeRepairPlan } from "@/lib/engine/repairPlan";

const raw = { what_is_required: ["Fill the crack", "Sand", "Repaint the panel"], materials_needed: ["Filler", "Paint"], trade: "painter", estimated_labor_hours: 1.5, quantity: 0.5, unit: "m2" };

describe("normalizeRepairPlan", () => {
  it("maps a valid plan", () => {
    expect(normalizeRepairPlan(raw)).toEqual({ whatIsRequired: raw.what_is_required, materialsNeeded: raw.materials_needed, trade: "painter", estimatedLaborHours: 1.5, quantity: 0.5, unit: "m2" });
  });
  it("rejects labor hours outside 0.25–40", () => {
    expect(normalizeRepairPlan({ ...raw, estimated_labor_hours: 0.1 })).toBeNull();
    expect(normalizeRepairPlan({ ...raw, estimated_labor_hours: 45 })).toBeNull();
  });
  it("rejects unknown trades, units and empty steps", () => {
    expect(normalizeRepairPlan({ ...raw, trade: "roofer" })).toBeNull();
    expect(normalizeRepairPlan({ ...raw, trade: "electrician" })?.trade).toBe("electrician");
    expect(normalizeRepairPlan({ ...raw, unit: "kg" })).toBeNull();
    expect(normalizeRepairPlan({ ...raw, what_is_required: [] })).toBeNull();
  });
});

describe("normalizeItemCategory", () => {
  it("keeps table keys and maps everything else to other", () => {
    expect(normalizeItemCategory("wall_paint", ["wall_paint", "other"])).toBe("wall_paint");
    expect(normalizeItemCategory("wardrobe", ["wall_paint", "other"])).toBe("other");
  });
});
