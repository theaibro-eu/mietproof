/**
 * Seeds the demo apartment.
 * Run: npx tsx scripts/seed-demo.ts   (reads .env.local)
 * Photos: public/demo/<room>-<itemKey>-in.jpg and -out.jpg (missing files are skipped).
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

async function main() {
  const { checklistFor, generateRooms, defaultDetails } = await import("../lib/engine/propertyLayout");
  const demoRooms = generateRooms("one_bedroom", { ...defaultDetails("one_bedroom"), extras: [] }).map((r) =>
    r.type === "bedroom" ? { ...r, slug: "bedroom" } : r.type === "living_room" ? { ...r, slug: "living-room" } : r);
  const defaultChecklist = checklistFor(demoRooms);
  const { demoApartment, demoMeters, demoOutcomes } = await import("../data/demoSeed");
  const { getSupabaseClient } = await import("../lib/db/supabase");
  const { lockPhase } = await import("../lib/db/apartments");
  const { getEntries, getMetersKeys, upsertEntry, upsertMetersKeys } = await import("../lib/db/inspections");
  const { phaseHash } = await import("../lib/engine/hash");
  type Phase = "move_in" | "move_out";

  const supabase = getSupabaseClient();
  const { data: apt, error } = await supabase.from("apartments").insert({ ...demoApartment, property_type: "one_bedroom", property_details: { ...defaultDetails("one_bedroom"), extras: [], sizeSqm: 58 }, rooms: demoRooms }).select("id").single();
  if (error) throw error;
  const id = apt.id as string;

  async function uploadPhoto(phase: Phase, room: string, itemKey: string): Promise<string | null> {
    const suffix = phase === "move_in" ? "in" : "out";
    const file = path.join("public", "demo", `${room}-${itemKey}-${suffix}.jpg`);
    if (!existsSync(file)) {
      console.warn(`  ! missing ${file} – skipped`);
      return null;
    }
    const storagePath = `${id}/${phase}/${room}/${itemKey}-${Date.now()}.jpg`;
    const { error: uploadError } = await supabase.storage.from("media").upload(storagePath, readFileSync(file), { contentType: "image/jpeg", upsert: true });
    if (uploadError) throw uploadError;
    return supabase.storage.from("media").getPublicUrl(storagePath).data.publicUrl;
  }

  for (const phase of ["move_in", "move_out"] as const) {
    console.log(`Seeding ${phase}…`);
    for (const room of defaultChecklist) {
      for (const item of room.items) {
        const outcome = phase === "move_out" ? demoOutcomes.find((o) => o.room === room.slug && o.itemKey === item.key) : undefined;
        const hasPhoto = item.kind !== "check";
        const photoUrl = hasPhoto ? await uploadPhoto(phase, room.slug, item.key) : null;
        const classification = phase === "move_out" && hasPhoto ? outcome?.classification ?? "NORMAL_WEAR" : null;
        await upsertEntry({
          apartmentId: id,
          submittedBy: "landlord",
          phase,
          room: room.slug,
          itemKey: item.key,
          photoUrl,
          checkOk: item.kind === "photo" ? null : true,
          note: outcome?.note ?? null,
          aiClassification: classification,
          aiDescription: classification ? outcome?.description ?? "No visible change." : null,
          aiReasoning: classification ? "Demo data" : null,
          classification,
          confirmed: classification !== null,
          lifespanKey: item.lifespanKey ?? null,
          repairQuoteEur: outcome?.repairQuoteEur ?? null,
          itemAgeYears: outcome?.itemAgeYears ?? null,
        });
      }
    }
    await upsertMetersKeys({ apartmentId: id, phase, ...demoMeters[phase], keysConfirmed: true });
    const lockedAt = new Date().toISOString();
    const hash = await phaseHash(id, phase, await getEntries(id, phase, "landlord"), await getMetersKeys(id, phase), lockedAt);
    await lockPhase(id, phase, hash, lockedAt);
    console.log(`  locked ${phase}: ${hash}`);
  }

  console.log(`\nDemo apartment id: ${id}`);
  console.log(`Set NEXT_PUBLIC_DEMO_APARTMENT_ID=${id}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
