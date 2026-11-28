import { describe, expect, it } from "vitest";
import { AFTER_SUBMISSION_STAMP, stampsForPhotos } from "@/lib/engine/evidence";

const meta = {
  "https://x/before.jpg": { sha256: "a", uploadedAt: "2026-11-01T10:00:00.000Z" },
  "https://x/after.jpg": { sha256: "b", uploadedAt: "2026-11-03T10:00:00.000Z" },
};

describe("stampsForPhotos", () => {
  it("stamps only landlord photos uploaded after the tenant submitted", () => {
    const stamps = stampsForPhotos(meta, "landlord", "2026-11-02T10:00:00.000Z");
    expect(Object.keys(stamps)).toEqual(["https://x/after.jpg"]);
    expect(stamps["https://x/after.jpg"]).toContain(AFTER_SUBMISSION_STAMP);
  });
  it("never stamps tenant photos", () => {
    expect(stampsForPhotos(meta, "tenant", "2026-11-02T10:00:00.000Z")).toEqual({});
  });
  it("stamps nothing before the tenant submitted", () => {
    expect(stampsForPhotos(meta, "landlord", null)).toEqual({});
  });
});
