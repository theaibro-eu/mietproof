import { describe, expect, it } from "vitest";
import { generateRooms } from "@/lib/engine/propertyLayout";
import { detailsFromWizard, propertyTypeFor, spacesFromDetails } from "@/lib/engine/wizard";
import { generateInviteCode, isValidInviteCode, normalizeInviteCode } from "@/lib/engine/roles";

const names = (rooms: { name: string }[]) => rooms.map((r) => r.name);

describe("5-step wizard", () => {
  it("builds a 2-bedroom apartment with defaults", () => {
    const details = detailsFromWizard("apartment", 2, 1, ["kitchen", "living_room", "hallway"]);
    expect(names(generateRooms(propertyTypeFor("apartment", 2), details))).toEqual(["Bedroom 1", "Bedroom 2", "Living room", "Kitchen", "Bathroom", "Hallway"]);
  });

  it("builds a studio with open kitchen, 2 washrooms, balcony and cellar", () => {
    const details = detailsFromWizard("studio", null, 2, ["kitchen", "balcony", "cellar"]);
    expect(names(generateRooms("studio", details))).toEqual(["Main room", "Kitchen area", "Bathroom 1", "Bathroom 2", "Cellar compartment", "Balcony"]);
  });

  it("builds a WG room with shared spaces", () => {
    const details = detailsFromWizard("single_room", null, 1, ["kitchen", "living_room"]);
    expect(names(generateRooms(propertyTypeFor("single_room", null), details))).toEqual(["My room", "Shared living room", "Shared kitchen", "Shared bathroom"]);
  });

  it("maps 4+ bedrooms and round-trips the chosen spaces", () => {
    expect(propertyTypeFor("apartment", 4)).toBe("four_plus_bedroom");
    const spaces = ["kitchen", "hallway", "balcony", "toilet"] as const;
    expect(spacesFromDetails(detailsFromWizard("apartment", 4, 3, [...spaces])).sort()).toEqual([...spaces].sort());
  });
});

describe("invite codes", () => {
  it("are 8 unambiguous characters", () => {
    for (let i = 0; i < 50; i += 1) expect(isValidInviteCode(generateInviteCode())).toBe(true);
  });
  it("normalize user input", () => {
    expect(normalizeInviteCode(" ab3k-7mx9 ")).toBe("AB3K7MX9");
  });
});

describe("detailsFromWizard keeps settlement inputs", () => {
  it("does not drop item years or the deposit when the layout changes", () => {
    const previous = { ...detailsFromWizard("studio", null, 1, ["kitchen"]), itemYears: { wall_paint: 2023 }, depositEur: 1500 };
    const next = detailsFromWizard("apartment", 2, 1, ["kitchen"], previous);
    expect(next.itemYears).toEqual({ wall_paint: 2023 });
    expect(next.depositEur).toBe(1500);
  });
});
