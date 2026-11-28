import { describe, expect, it } from "vitest";
import { defaultChecklist } from "@/data/defaultChecklist";
import { checkCompleteness } from "@/lib/engine/completeness";
import type { Entry } from "@/types/mietproof";

function entry(room: string, itemKey: string, photoUrl: string | null, checkOk: boolean | null): Entry {
  return {
    id: `${room}-${itemKey}`,
    apartmentId: "apt-1",
    phase: "move_in",
    room,
    itemKey,
    photoUrl,
    photoUrls: photoUrl ? [photoUrl] : [],
    videoUrl: null,
    videoThumbUrl: null,
    checkOk,
    note: null,
    aiClassification: null,
    aiDescription: null,
    aiReasoning: null,
    classification: null,
    confirmed: false,
    lifespanKey: null,
    repairQuoteEur: null,
    itemAgeYears: null,
    submittedBy: "landlord",
    aiCostMin: null,
    aiCostMax: null,
    fileSha256: null,
    photoMeta: {},
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

describe("checkCompleteness", () => {
  it("reports a missing photo", () => {
    const issues = checkCompleteness("move_in", defaultChecklist.slice(0, 1), []);
    expect(issues.some((issue) => issue.room === "kitchen" && issue.itemKey === "overview")).toBe(true);
  });

  it("does not require keys to lock Move-In", () => {
    expect(checkCompleteness("move_in", [], [])).toEqual([]);
  });

  it("returns no issues when every required field is present", () => {
    const kitchen = defaultChecklist[0];
    const entries = kitchen.items.map((item) => entry(
      kitchen.slug,
      item.key,
      item.kind === "check" ? null : "https://example.test/photo.jpg",
      item.kind === "photo" ? null : true,
    ));
    expect(checkCompleteness("move_in", [kitchen], entries)).toEqual([]);
  });

  it("does not block Move-Out on an AI classification", () => {
    const moveOutEntry = { ...entry("kitchen", "overview", "https://example.test/photo.jpg", null), phase: "move_out" as const };
    const issues = checkCompleteness("move_out", [], [moveOutEntry]);
    expect(issues).toEqual([]);
  });
});