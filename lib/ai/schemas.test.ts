import { describe, expect, it } from "vitest";
import { diffResultSchema } from "@/lib/ai/schemas";
import { diffInstruction } from "@/lib/ai/prompts";

const damage = {
  source_photo_id: "OUT1",
  video_timestamp: null,
  box_2d: [100, 120, 400, 500],
  title: "Hairline crack",
  location: "wardrobe side panel, left",
  estimated_size: "about 20 cm long",
  classification: "normal_wear",
  move_in_reference_photo_id: "IN1",
  confidence: 72,
  severity: "minor",
  classification_reason: "Thin paint crack typical of normal use.",
  repair_plan: { what_is_required: ["Fill", "Sand", "Repaint"], materials_needed: ["Filler", "Paint"], trade: "painter", estimated_labor_hours: 1, quantity: 0.5, unit: "m2" },
  item_category: "other",
  category: "CRACK",
  surface: "furniture_inventory",
};

const result = (d: Record<string, unknown>) => ({ sameView: true, viewAdvice: "", damages: [d], ignoredChanges: [] });

describe("diffResultSchema", () => {
  it("accepts a damage with repair plan, photo id and box_2d", () => {
    expect(diffResultSchema.safeParse(result(damage)).success).toBe(true);
  });

  it("rejects unknown classifications, trades and missing ids", () => {
    expect(diffResultSchema.safeParse(result({ ...damage, classification: "NEW_DAMAGE" })).success).toBe(false);
    expect(diffResultSchema.safeParse(result({ ...damage, repair_plan: { ...damage.repair_plan, trade: "roofer" } })).success).toBe(false);
    const { source_photo_id: _omit, ...withoutId } = damage;
    void _omit;
    expect(diffResultSchema.safeParse(result(withoutId)).success).toBe(false);
  });

  it("strips any money fields the model might add", () => {
    const parsed = diffResultSchema.parse(result({ ...damage, estimated_cost_eur_min: 10 }));
    expect(parsed.damages[0]).not.toHaveProperty("estimated_cost_eur_min");
  });

  it("prompt forbids prices", () => {
    expect(diffInstruction).toContain("Do not output any prices or euro amounts.");
  });
});
