import { describe, expect, it } from "vitest";
import { canonicalJson } from "@/lib/engine/canonicalJson";
import { phaseHash, sha256Hex } from "@/lib/engine/hash";
import type { Entry } from "@/types/mietproof";

describe("canonicalJson", () => {
  it("sorts nested object keys without changing array order", () => {
    expect(canonicalJson({ z: 1, a: { y: 2, x: 3 }, list: [{ b: 2, a: 1 }] })).toBe(
      '{"a":{"x":3,"y":2},"list":[{"a":1,"b":2}],"z":1}',
    );
  });
});

describe("sha256Hex", () => {
  it("returns a SHA-256 hex digest", async () => {
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("phaseHash", () => {
  it("is stable across object key order and excludes updatedAt", async () => {
    const first = { id: "e1", apartmentId: "apt-1", phase: "move_in", room: "kitchen", itemKey: "overview", updatedAt: "old", photoUrl: null } as Entry;
    const second = { photoUrl: null, itemKey: "overview", room: "kitchen", phase: "move_in", apartmentId: "apt-1", id: "e1", updatedAt: "new" } as Entry;
    const meters = { apartmentId: "apt-1", phase: "move_in" as const, electricityKwh: 1, gasM3: null, waterM3: null, keysCount: 2, keysConfirmed: true };
    expect(await phaseHash("apt-1", "move_in", [first], meters, "2026-01-01T00:00:00.000Z")).toBe(
      await phaseHash("apt-1", "move_in", [second], meters, "2026-01-01T00:00:00.000Z"),
    );
  });
});