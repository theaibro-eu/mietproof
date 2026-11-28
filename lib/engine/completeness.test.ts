import { describe, expect, it } from "vitest";
import { defaultChecklist } from "@/data/defaultChecklist";
import { checkCompleteness } from "@/lib/engine/completeness";
import type { Entry, MetersKeys } from "@/types/mietproof";

const baseMeters: MetersKeys = {
  apartmentId: "apt-1",
  phase: "move_in",
  keysCount: 2,
  keysConfirmed: true,
};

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
    const issues = checkCompleteness("move_in", defaultChecklist.slice(0, 1), [], baseMeters);
    expect(issues.some((issue) => issue.room === "kitchen" && issue.itemKey === "overview")).toBe(true);
  });

  it("blocks locking while the key count is empty or 0", () => {
    expect(checkCompleteness("move_in", [], [], { ...baseMeters, keysCount: null }).map((i) => i.itemKey)).toEqual(["keys"]);
    expect(checkCompleteness("move_in", [], [], { ...baseMeters, keysCount: 0 }).map((i) => i.itemKey)).toEqual(["keys"]);
    expect(checkCompleteness("move_in", [], [], { ...baseMeters, keysCount: 1 })).toEqual([]);
  });

  it("only requires keys confirmation in addition to general room photos", () => {
    const issues = checkCompleteness("move_in", [], [], { ...baseMeters, keysConfirmed: false });
    expect(issues.map((issue) => issue.itemKey)).toEqual(["keys"]);
  });

  it("returns no issues when every required field is present", () => {
    const kitchen = defaultChecklist[0];
    const entries = kitchen.items.map((item) => entry(
      kitchen.slug,
      item.key,
      item.kind === "check" ? null : "https://example.test/photo.jpg",
      item.kind === "photo" ? null : true,
    ));
    expect(checkCompleteness("move_in", [kitchen], entries, baseMeters)).toEqual([]);
  });

  it("does not block Move-Out on an AI classification", () => {
    const moveOutEntry = { ...entry("kitchen", "overview", "https://example.test/photo.jpg", null), phase: "move_out" as const };
    const issues = checkCompleteness("move_out", [], [moveOutEntry], { ...baseMeters, phase: "move_out" });
    expect(issues).toEqual([]);
  });
});