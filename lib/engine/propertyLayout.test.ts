import { describe, expect, it } from "vitest";
import {
  addRoom,
  checklistFor,
  defaultDetails,
  generateRooms,
  questionsFor,
  removeRoom,
  renameRoom,
  roomStatus,
  uniqueSlug,
} from "@/lib/engine/propertyLayout";
import type { Entry } from "@/types/mietproof";

const names = (rooms: { name: string }[]) => rooms.map((r) => r.name);

describe("questionsFor", () => {
  it("asks an individual room only about the room itself", () => {
    expect(questionsFor("individual_room")).toEqual(["sizeSqm", "ownBathroom", "outdoor"]);
  });
  it("does not ask bedroom count when the type fixes it", () => {
    expect(questionsFor("two_bedroom")).not.toContain("bedrooms");
    expect(questionsFor("house")).toContain("bedrooms");
  });
});

describe("generateRooms", () => {
  it("builds the two-bedroom example", () => {
    expect(names(generateRooms("two_bedroom", defaultDetails("two_bedroom")))).toEqual([
      "Bedroom 1", "Bedroom 2", "Living room", "Kitchen", "Bathroom", "Hallway",
    ]);
  });

  it("builds a studio with an open-plan kitchen area by default", () => {
    expect(names(generateRooms("studio", defaultDetails("studio")))).toEqual(["Main room", "Kitchen area", "Bathroom", "Hallway"]);
  });

  it("builds an individual room with only what the user rents", () => {
    expect(names(generateRooms("individual_room", defaultDetails("individual_room")))).toEqual(["My room"]);
    const withBath = { ...defaultDetails("individual_room"), bathrooms: 1, outdoor: "balcony" as const };
    expect(names(generateRooms("individual_room", withBath))).toEqual(["My room", "My bathroom", "Balcony"]);
  });

  it("uses safe defaults when the user answers I don't know", () => {
    const rooms = generateRooms("four_plus_bedroom", { ...defaultDetails("four_plus_bedroom"), extras: [] });
    expect(rooms.filter((r) => r.type === "bedroom")).toHaveLength(4);
    expect(rooms.filter((r) => r.type === "bathroom")).toHaveLength(1);
  });

  it("starts a custom layout empty", () => {
    expect(generateRooms("custom", defaultDetails("custom"))).toEqual([]);
  });

  it("starts new rooms with General photos and only selected specific items", () => {
    const room = { slug: "bedroom", name: "Bedroom", type: "bedroom" as const, selectedItems: [{ key: "floor", label: "Floor", kind: "photo" as const }] };
    expect(checklistFor([room])[0].items.map((item) => item.label)).toEqual(["General photos", "Floor"]);
  });

  it("supports adding a common space room", () => {
    expect(addRoom([], "common_space")[0]).toMatchObject({ name: "Common space", type: "common_space" });
  });

  it("creates unique, non-reserved slugs", () => {
    const rooms = generateRooms("house", { ...defaultDetails("house"), bedrooms: 2, bathrooms: 2, outdoor: "both", extras: ["garage", "garden"] });
    const slugs = rooms.map((r) => r.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(slugs).toContain("bathroom-2");
    expect(uniqueSlug("Review", [])).not.toBe("review");
  });
});

describe("room editing", () => {
  it("adds, renames and removes rooms", () => {
    let rooms = generateRooms("studio", defaultDetails("studio"));
    rooms = addRoom(rooms, "bathroom");
    expect(rooms.at(-1)?.name).toBe("Bathroom 2");
    rooms = addRoom(rooms, "other", "Wine cellar");
    expect(rooms.at(-1)).toMatchObject({ name: "Wine cellar", slug: "wine-cellar" });
    rooms = renameRoom(rooms, "wine-cellar", "Weinkeller");
    expect(rooms.at(-1)).toMatchObject({ name: "Weinkeller", slug: "wine-cellar" });
    rooms = removeRoom(rooms, "wine-cellar");
    expect(rooms.find((r) => r.slug === "wine-cellar")).toBeUndefined();
  });
});

describe("roomStatus", () => {
  const [room] = checklistFor([{ slug: "my-room", name: "My room", type: "bedroom" }]);
  const entry = (itemKey: string, photo: boolean, checkOk: boolean | null) =>
    ({ room: "my-room", itemKey, photoUrl: null, photoUrls: photo ? ["u"] : [], checkOk }) as unknown as Entry;

  it("is empty until a general photo is present; specific items are optional", () => {
    expect(roomStatus(room, [])).toBe("empty");
    expect(roomStatus(room, [entry("overview", true, null)])).toBe("done");
    const all = room.items.map((i) => entry(i.key, i.kind !== "check", i.kind === "photo" ? null : true));
    expect(roomStatus(room, all)).toBe("done");
  });
});
