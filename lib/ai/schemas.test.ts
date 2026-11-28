import { describe, expect, it } from "vitest";
import { diffResultSchema } from "@/lib/ai/schemas";

const finding = {
  category: "CRACK",
  surface: "wall",
  box: [100, 120, 400, 500],
  classification: "NEW_DAMAGE",
  neutralDescription: "A narrow crack is visible above the door.",
  reasoning: "It is absent in all Move-In photos.",
  confidence: "high",
};

describe("diffResultSchema", () => {
  it("accepts a damage finding with normalized image coordinates", () => {
    expect(diffResultSchema.safeParse({ sameView: true, viewAdvice: "", findings: [finding], ignoredChanges: [] }).success).toBe(true);
  });

  it("rejects out-of-range and inverted boxes", () => {
    expect(diffResultSchema.safeParse({ sameView: true, viewAdvice: "", findings: [{ ...finding, box: [0, 0, 1001, 200] }], ignoredChanges: [] }).success).toBe(false);
    expect(diffResultSchema.safeParse({ sameView: true, viewAdvice: "", findings: [{ ...finding, box: [600, 0, 200, 200] }], ignoredChanges: [] }).success).toBe(false);
  });

  it("requires a retake instruction and no findings when views differ", () => {
    expect(diffResultSchema.safeParse({ sameView: false, viewAdvice: "Stand at the doorway.", findings: [], ignoredChanges: [] }).success).toBe(true);
    expect(diffResultSchema.safeParse({ sameView: false, viewAdvice: "", findings: [], ignoredChanges: [] }).success).toBe(false);
    expect(diffResultSchema.safeParse({ sameView: false, viewAdvice: "Retake this view.", findings: [finding], ignoredChanges: [] }).success).toBe(false);
  });
});