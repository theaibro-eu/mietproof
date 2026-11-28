import { existsSync } from "node:fs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const BASE = "http://localhost:3000";
let failures = 0;
const ok = (cond: boolean, msg: string) => { console.log(`${cond ? "PASS" : "FAIL"}  ${msg}`); if (!cond) failures += 1; };
const post = async (path: string, body: unknown) => {
  const res = await fetch(`${BASE}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: res.status, data: await res.json() };
};

async function main() {
  const { getSupabaseClient } = await import("../lib/db/supabase");
  const A = await import("../lib/db/apartments");
  const I = await import("../lib/db/inspections");
  const L = await import("../lib/engine/propertyLayout");
  const W = await import("../lib/engine/wizard");
  const R = await import("../lib/engine/roles");
  const { phaseHash } = await import("../lib/engine/hash");
  const sb = getSupabaseClient();
  const created: string[] = [];
  const img = async (id: number) => Buffer.from(await (await fetch(`https://picsum.photos/id/${id}/768/512.jpg`)).arrayBuffer());
  const upload = async (aptId: string, path: string, buf: Buffer) => {
    const p = `${aptId}/${path}-${Date.now()}.jpg`;
    const { error } = await sb.storage.from("media").upload(p, buf, { contentType: "image/jpeg" });
    if (error) throw error;
    return sb.storage.from("media").getPublicUrl(p).data.publicUrl;
  };

  console.log("\n— Landlord: add tenant, wizard, invite code —");
  const apt = await A.createApartment({ mode: "shared", tenantLabel: "Tenant 1", withInviteCode: true });
  created.push(apt.id);
  ok(R.isValidInviteCode(apt.inviteCode ?? ""), `invite code generated: ${apt.inviteCode}`);
  const details = W.detailsFromWizard("apartment", 2, 1, ["kitchen", "living_room", "hallway", "balcony"]);
  const rooms = L.generateRooms(W.propertyTypeFor("apartment", 2), details);
  await A.updatePropertySetup(apt.id, { propertyType: "two_bedroom", propertyDetails: details, rooms, unitNumber: "7", furniture: { furnished: true, items: ["Bed", "Sofa"] } });
  const found = await A.findByInviteCode(apt.inviteCode as string);
  ok(found?.id === apt.id && found.unitNumber === "7" && found.furniture.items.length === 2, "tenant can find the handover by code; unit + furniture saved");
  ok((await A.findByInviteCode("ZZZZZZZZ")) === null, "unknown code returns nothing");

  console.log("\n— Walkthrough frames → AI room mapping —");
  const frames = await Promise.all([1068, 1069, 1070].map(async (id, index) => ({ index, time: index * 2.5, data: (await img(id)).toString("base64") })));
  const walk = await post("/api/analyze-walkthrough", { apartmentId: apt.id, roomHint: null, frames });
  console.log("   ", JSON.stringify(walk.data).slice(0, 300));
  ok(walk.status === 200 && Array.isArray(walk.data.rooms) && typeof walk.data.aiUsed === "boolean", `analyze-walkthrough answered (aiUsed=${walk.data.aiUsed}, rooms=${walk.data.rooms?.length})`);
  ok(walk.data.rooms.every((r: { room: string }) => rooms.some((x) => x.slug === r.room)), "only real room slugs returned");
  const hinted = await post("/api/analyze-walkthrough", { apartmentId: apt.id, roomHint: "bedroom-1", frames: frames.slice(0, 1) });
  ok(hinted.status === 200, `per-room capture works (${JSON.stringify(hinted.data.rooms?.[0] ?? {}).slice(0, 120)})`);
  ok((await post("/api/analyze-walkthrough", { apartmentId: apt.id, frames: [{ index: 0, time: null, data: "notajpeg" }] })).status === 400, "non-JPEG frames rejected");

  console.log("\n— Landlord Move-In, lock, tenant Report 2 —");
  const wallIn = await upload(apt.id, "move_in/bedroom-1/walls", await img(1068));
  await I.upsertEntry({ apartmentId: apt.id, phase: "move_in", submittedBy: "landlord", room: "bedroom-1", itemKey: "walls", photoUrls: [wallIn] });
  await I.upsertEntry({ apartmentId: apt.id, phase: "move_in", submittedBy: "landlord", room: "kitchen", itemKey: "stove", checkOk: true });
  const lockedAt = new Date().toISOString();
  await A.lockPhase(apt.id, "move_in", await phaseHash(apt.id, "move_in", await I.getEntries(apt.id, "move_in", "landlord"), null, lockedAt), lockedAt);
  let blocked = false;
  try { await I.upsertEntry({ apartmentId: apt.id, phase: "move_in", submittedBy: "landlord", room: "kitchen", itemKey: "stove", checkOk: false }); } catch { blocked = true; }
  ok(blocked, "landlord report is read-only after locking");
  const tenantWall = await upload(apt.id, "move_in/bedroom-1/walls-tenant", await img(1070));
  await I.upsertEntry({ apartmentId: apt.id, phase: "move_in", submittedBy: "tenant", room: "bedroom-1", itemKey: "walls", photoUrls: [tenantWall], note: "Scratch next to the window was not in the landlord's photo" });
  await I.upsertEntry({ apartmentId: apt.id, phase: "move_in", submittedBy: "tenant", room: "kitchen", itemKey: "stove", checkOk: false, note: "Front left plate does not heat" });
  ok((await I.getEntries(apt.id, "move_in", "landlord")).length === 2 && (await I.getEntries(apt.id, "move_in", "tenant")).length === 2, "tenant Report 2 stored separately");

  console.log("\n— AI merged baseline report —");
  const merged = await post("/api/ai/merge", { apartmentId: apt.id });
  console.log("   ", merged.data.summary);
  ok(merged.status === 200 && merged.data.items.some((i: { status: string }) => i.status === "discrepancy"), `merge flags differences (${merged.data.items.map((i: { itemKey: string; status: string }) => `${i.itemKey}:${i.status}`).join(", ")}, ai=${merged.data.aiUsed})`);
  ok((await A.getApartment(apt.id)).mergedReport !== null, "merged report saved");
  const approve = await fetch(`${BASE}/api/move-in/${apt.id}/approve`, { method: "POST", headers: { "x-mietproof-role": "tenant" } });
  ok(approve.ok && R.handoverStatus(await A.getApartment(apt.id)).label === "Tenant confirmed", "tenant one-click approval");

  console.log("\n— Move-Out comparison with cost estimate —");
  const wallOut = await upload(apt.id, "move_out/bedroom-1/walls", await img(1084));
  await I.upsertEntry({ apartmentId: apt.id, phase: "move_out", submittedBy: "landlord", room: "bedroom-1", itemKey: "walls", photoUrls: [wallOut] });
  const diff = await post("/api/ai/diff", { apartmentId: apt.id, room: "bedroom-1", itemKey: "walls", note: "" });
  console.log("   ", JSON.stringify(diff.data).slice(0, 400));
  ok(["PRE_EXISTING", "NORMAL_WEAR", "NEW_DAMAGE"].includes(diff.data.classification) && "costMinEur" in diff.data && "itemCategory" in diff.data, "diff returns classification + cost fields");
  ok(diff.data.classification === "NEW_DAMAGE" ? diff.data.costMaxEur > 0 : diff.data.costMinEur === null, "costs only for new damage");

  console.log("\n— Independent tenant account —");
  const user = `e2e_${Date.now().toString(36)}`;
  ok((await post("/api/tenant/auth", { action: "register", username: user, password: "secret123" })).status === 200, "register");
  ok((await post("/api/tenant/auth", { action: "register", username: user, password: "secret123" })).status === 409, "duplicate username rejected");
  ok((await post("/api/tenant/auth", { action: "login", username: user, password: "secret123" })).status === 200, "login with correct password");
  ok((await post("/api/tenant/auth", { action: "login", username: user, password: "wrongpass" })).status === 401, "wrong password rejected");
  ok((await post("/api/tenant/auth", { action: "login", username: "x", password: "1" })).status === 400, "invalid input rejected");
  const { data: leaked } = await sb.from("tenant_accounts").select("*");
  ok(!leaked || leaked.length === 0, "password hashes are not readable through the public API");
  const own = await A.createApartment({ mode: "independent", ownerUsername: user });
  created.push(own.id);
  await I.upsertEntry({ apartmentId: own.id, phase: "move_in", submittedBy: "tenant", room: "kitchen", itemKey: "stove", checkOk: true });
  ok((await A.listByOwner(user)).some((a) => a.id === own.id) && R.primaryAuthor(own) === "tenant", "independent report saved to the tenant profile");

  console.log("\n— Pages —");
  for (const path of ["/", "/landlord", "/tenant", "/tenant/join", "/tenant/independent", "/tenant/home", `/apartment/${apt.id}`, `/apartment/${apt.id}/setup`, `/apartment/${apt.id}/move_in`, `/apartment/${apt.id}/shared`, `/apartment/${apt.id}/move_out`, `/apartment/${apt.id}/settlement`]) {
    const res = await fetch(`${BASE}${path}`);
    ok(res.status === 200, `${path} → ${res.status}`);
  }

  const { error } = await sb.from("apartments").delete().in("id", created);
  ok(!error, `cleaned up ${created.length} test apartments`);
  console.log(failures ? `\n${failures} FAILED` : "\nALL PASSED");
}

main().catch((e: unknown) => { console.error(e); process.exit(1); });
