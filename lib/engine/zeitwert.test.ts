import { describe, expect, it } from "vitest";
import { maxFairDeduction } from "@/lib/engine/zeitwert";

describe("maxFairDeduction", () => {
  it.each([
    [100, 10, 30, 66.67],
    [100, 30, 30, 0],
    [100, 40, 30, 0],
    [250, 0, 15, 250],
    [320, 10, 30, 213.33],
    [450, 24, 30, 90],
  ])("calculates (%s, %s, %s) as %s", (quote, age, lifespan, expected) => {
    expect(maxFairDeduction(quote, age, lifespan)).toBe(expected);
  });

  it.each([
    [-1, 0, 10],
    [1, -1, 10],
    [1, 0, 0],
  ])("rejects invalid input %s, %s, %s", (quote, age, lifespan) => {
    expect(() => maxFairDeduction(quote, age, lifespan)).toThrow(RangeError);
  });
});