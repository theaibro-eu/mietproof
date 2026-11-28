import { describe, expect, it } from "vitest";
import { depositDeduction, NO_BASELINE_TEXT, totalDeduction } from "@/lib/costing";
import { applyVisibilityCheck, enforceMoveInBaseline } from "./baseline";

const ids = ["IN1", "IN2"];

describe("no Move-In baseline guardrail", () => {
  it("keeps new damage with a valid Move-In reference", () => {
    expect(enforceMoveInBaseline("new_damage", "IN2", ids)).toBe("new_damage");
    expect(enforceMoveInBaseline("new_damage", " in1 ", ids)).toBe("new_damage");
  });

  it("converts new damage without a valid Move-In reference", () => {
    expect(enforceMoveInBaseline("new_damage", null, ids)).toBe("no_move_in_baseline");
    expect(enforceMoveInBaseline("new_damage", "", ids)).toBe("no_move_in_baseline");
    expect(enforceMoveInBaseline("new_damage", "IN3", ids)).toBe("no_move_in_baseline");
    expect(enforceMoveInBaseline("new_damage", "OUT1", ids)).toBe("no_move_in_baseline");
  });

  it("leaves other classifications alone", () => {
    expect(enforceMoveInBaseline("normal_wear", null, ids)).toBe("normal_wear");
    expect(enforceMoveInBaseline("pre_existing", "IN1", ids)).toBe("pre_existing");
    expect(enforceMoveInBaseline("no_move_in_baseline", "IN1", ids)).toBe("no_move_in_baseline");
  });

  it("downgrades new damage when the Move-In-only check cannot see the area", () => {
    expect(applyVisibilityCheck("new_damage", false)).toBe("no_move_in_baseline");
    expect(applyVisibilityCheck("new_damage", true)).toBe("new_damage");
    expect(applyVisibilityCheck("new_damage", undefined)).toBe("new_damage");
    expect(applyVisibilityCheck("normal_wear", false)).toBe("normal_wear");
  });

  it("never charges a no-baseline damage and keeps it out of the total", () => {
    const quote = { range: [500, 500] as [number, number], kind: "quote" as const, origin: "quote" as const, label: "Quote", sourceUrl: null };
    const d = depositDeduction({ classification: "no_move_in_baseline", cost: quote, ageYears: 1, lifespanYears: 10 });
    expect(d.range).toEqual([0, 0]);
    expect(d.reason).toBe(NO_BASELINE_TEXT);
    expect(totalDeduction([{ confirmed: true, deduction: d }])).toEqual([0, 0]);
  });
});
