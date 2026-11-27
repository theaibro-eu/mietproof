import { existsSync } from "node:fs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const BASE = "http://localhost:3000";
const ok = (cond: boolean, msg: string) => { console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`); if (!cond) process.exitCode = 1; };

async function main() {
  const { getSupabaseClient } = await import("../lib/db/supabase");
  const { createApartment, getApartment, updatePropertySetup } = await import("../lib/db/apartments");
  const { upsertEntry, getEntries } = await import("../lib/db/inspections");
  const L = await import("../lib/engine/propertyLayout");
  const { checkCompleteness } = await import("../lib/engine/completeness");
  const sb = getSupabaseClient();
  const created: string[] = [];

  async function setup(type: Parameters<typeof L.generateRooms>[0], patch: Partial<ReturnType<typeof L.defaultDetails>> = {}) {
    const apt = await createApartment();
    created.push(apt.id);
    const details = { ...L.defaultDetails(type), ...patch };
    const rooms = L.generateRooms(type, details);
    await updatePropertySetup(apt.id, { propertyType: type, propertyDetails: details, rooms });
    const saved = await getApartment(apt.id);
    ok(saved.propertyType === type && saved.rooms.length === rooms.length, `${type}: saved ${saved.rooms.length} rooms → ${saved.rooms.map((r) => r.name).join(", ") || "(none)"}`);
    const page = await fetch(`${BASE}/apartment/${apt.id}/setup`);
    ok(page.status === 200, `${type}: setup page loads (${page.status})`);
    return saved;
  }

  console.log("\n— Individual room —");
  const room = await setup("individual_room", { bathrooms: 1, sizeSqm: 18 });
  ok(L.describeProperty(room).includes("18 m²"), `context: ${L.describeProperty(room)}`);
  const slug = room.rooms[0].slug;
  let e = await upsertEntry({ apartmentId: room.id, phase: "move_in", room: slug, itemKey: "overview", photoUrls: ["https://x/a.jpg", "https://x/b.jpg"] });
  ok(e.photoUrls.length === 2 && e.photoUrl === "https://x/a.jpg", "multiple photos saved, first is primary");
  e = await upsertEntry({ apartmentId: room.id, phase: "move_in", room: slug, itemKey: "overview", photoUrls: ["https://x/b.jpg"] });
  ok(e.photoUrls.length === 1 && e.photoUrl === "https://x/b.jpg", "photo deleted / replaced");
  const issues = checkCompleteness("move_in", L.checklistFor(room.rooms), await getEntries(room.id, "move_in"), null, [], room.id);
  ok(issues.every((i) => room.rooms.some((r) => r.slug === i.room) || i.room === "meters-keys"), `completeness only asks about this property's rooms (${issues.length} open items)`);

  console.log("\n— Studio —");
  const studio = await setup("studio", { kitchen: "open", outdoor: "balcony" });
  ok(studio.rooms.some((r) => r.type === "kitchen_area") && studio.rooms.some((r) => r.type === "balcony"), "studio has kitchen area + balcony");

  console.log("\n— Two-bedroom —");
  const two = await setup("two_bedroom");
  let rooms = L.addRoom(two.rooms, "office");
  rooms = L.renameRoom(rooms, "bedroom-2", "Kids room");
  rooms = L.removeRoom(rooms, "hallway");
  const edited = await updatePropertySetup(two.id, { rooms, propertyDetails: { ...two.propertyDetails, roomsCustomized: true } });
  ok(edited.rooms.map((r) => r.name).join(",") === "Bedroom 1,Kids room,Living room,Kitchen,Bathroom,Home office", `edited rooms: ${edited.rooms.map((r) => r.name).join(", ")}`);

  console.log("\n— Custom layout —");
  const custom = await setup("custom");
  let cr = L.addRoom(custom.rooms, "other", "Atelier");
  cr = L.addRoom(cr, "kitchen");
  cr = L.addRoom(cr, "bathroom");
  const customSaved = await updatePropertySetup(custom.id, { rooms: cr });
  ok(customSaved.rooms.length === 3 && customSaved.rooms[0].slug === "atelier", `custom rooms: ${customSaved.rooms.map((r) => `${r.name} (${r.slug})`).join(", ")}`);

  console.log("\n— AI with property context (two-bedroom, Kids room walls) —");
  const upload = async (phase: string, n: number, src: string) => {
    const img = Buffer.from(await (await fetch(src)).arrayBuffer());
    const path = `${two.id}/${phase}/bedroom-2/walls-${n}-${Date.now()}.jpg`;
    const { error } = await sb.storage.from("media").upload(path, img, { contentType: "image/jpeg" });
    if (error) throw error;
    return sb.storage.from("media").getPublicUrl(path).data.publicUrl;
  };
  const before = [await upload("move_in", 1, "https://picsum.photos/id/1068/900/600.jpg"), await upload("move_in", 2, "https://picsum.photos/id/1069/900/600.jpg")];
  const after = [await upload("move_out", 1, "https://picsum.photos/id/1068/900/600.jpg")];
  await upsertEntry({ apartmentId: two.id, phase: "move_in", room: "bedroom-2", itemKey: "walls", photoUrls: before });
  await upsertEntry({ apartmentId: two.id, phase: "move_out", room: "bedroom-2", itemKey: "walls", photoUrls: after });

  const post = async (path: string, body: unknown) => (await fetch(`${BASE}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
  const check = await post("/api/ai/interrogate", { apartmentId: two.id, room: "bedroom-2", itemKey: "walls", imageUrl: after[0] });
  console.log("interrogate →", JSON.stringify(check));
  ok(typeof check.ok === "boolean", "interrogate returns a verdict");
  const diff = await post("/api/ai/diff", { apartmentId: two.id, room: "bedroom-2", itemKey: "walls", note: "" });
  console.log("diff →", JSON.stringify(diff));
  ok(["PRE_EXISTING", "NORMAL_WEAR", "NEW_DAMAGE"].includes(diff.classification) && !String(diff.reasoning).includes("AI unavailable"), "diff ran on real photos with context");
  const foreign = await post("/api/ai/interrogate", { apartmentId: two.id, room: "bedroom-2", itemKey: "walls", imageUrl: "https://example.com/x.jpg" });
  ok(foreign.ok === true && foreign.retakeInstruction === "", "foreign image URL is not sent to AI");
  const bad = await fetch(`${BASE}/api/ai/diff`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ apartmentId: "nope" }) });
  ok(bad.status === 400, "invalid input rejected with 400");

  console.log("\n— Legacy apartment without setup still works —");
  const legacy = await createApartment();
  created.push(legacy.id);
  ok(L.getRooms(await getApartment(legacy.id)).length === 4, "falls back to the classic 4-room layout");

  const { error } = await sb.from("apartments").delete().in("id", created);
  ok(!error, `cleaned up ${created.length} test apartments`);
}

main().catch((error: unknown) => { console.error(error); process.exit(1); });
