import { describe, expect, it } from "vitest";
import { diffResultSchema } from "@/lib/ai/schemas";

const damage = {
  room: "Bedroom",
  source_photo_id: "OUT1",
  video_timestamp: null,
  damage_label: "Hairline crack",
  location_description: "wall above the bedside table",
  severity: "minor",
  box_2d: [100, 120, 400, 500],
  expert_suggestion: "Fill the crack and repaint the wall section.",
  item_category: "wall",
  confidence: 0.82,
  category: "CRACK",
  surface: "wall",
  classification: "NEW_DAMAGE",
  reasoning: "It is absent in all Move-In photos.",
};

describe("diffResultSchema", () => {
  it("accepts a damage with source photo id and box_2d", () => {
    expect(diffResultSchema.safeParse({ sameView: true, viewAdvice: "", damages: [damage], ignoredChanges: [] }).success).toBe(true);
  });

  it("rejects unknown severities and missing ids", () => {
    expect(diffResultSchema.safeParse({ sameView: true, viewAdvice: "", damages: [{ ...damage, severity: "huge" }], ignoredChanges: [] }).success).toBe(false);
    const { source_photo_id: _omit, ...withoutId } = damage;
    expect(diffResultSchema.safeParse({ sameView: true, viewAdvice: "", damages: [withoutId], ignoredChanges: [] }).success).toBe(false);
  });

  it("has no money fields", () => {
    const parsed = diffResultSchema.parse({ sameView: true, viewAdvice: "", damages: [{ ...damage, estimated_cost_eur_min: 10 }], ignoredChanges: [] });
    expect(parsed.damages[0]).not.toHaveProperty("estimated_cost_eur_min");
  });
});
