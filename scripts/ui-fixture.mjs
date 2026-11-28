// Creates a browser-test tenancy (Move-In locked, synthetic crack photo for Move-Out) and prints its id.
// Delete afterwards with: node --env-file=.env.local scripts/ui-fixture.mjs --delete <id>
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

if (process.argv[2] === "--delete") {
  const id = process.argv[3];
  const { data: files } = await supabase.storage.from("media").list(`${id}/move_in`);
  const { data: files2 } = await supabase.storage.from("media").list(`${id}/move_out`);
  await supabase.storage.from("media").remove([...(files ?? []).map((f) => `${id}/move_in/${f.name}`), ...(files2 ?? []).map((f) => `${id}/move_out/${f.name}`)]);
  await supabase.from("apartments").delete().eq("id", id);
  console.log("deleted", id);
  process.exit(0);
}

const wall = (crack) => `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="100%" height="100%" fill="#e9e1d3"/><rect y="760" width="1200" height="140" fill="#9b7a55"/><rect x="80" y="140" width="260" height="190" fill="#7a8c99" stroke="#333" stroke-width="8"/><rect x="860" y="260" width="200" height="500" fill="#c9b79c" stroke="#555" stroke-width="6"/><rect x="380" y="560" width="420" height="200" fill="#5a6e8a"/>${crack ? '<path d="M 690 170 L 670 230 L 700 290 L 660 350 L 690 410 L 650 470" stroke="#2b2420" stroke-width="5" fill="none"/>' : ""}</svg>`;
const rooms = [{ slug: "bedroom", name: "Bedroom", type: "bedroom" }];
const { data: apt, error } = await supabase.from("apartments").insert({ label: "UI TEST (synthetic)", mode: "shared", tenant_label: "Anna Huber", landlord_name: "Max Vermieter", property_type: "one_bedroom", rooms, property_details: { roomsCustomized: true }, invite_code: null }).select("id").single();
if (error) throw error;
const up = async (phase, crack) => {
  const path = `${apt.id}/${phase}/bedroom/overview-${Date.now()}.jpg`;
  await supabase.storage.from("media").upload(path, await sharp(Buffer.from(wall(crack))).jpeg().toBuffer(), { contentType: "image/jpeg" });
  return supabase.storage.from("media").getPublicUrl(path).data.publicUrl;
};
const inUrl = await up("move_in", false);
await supabase.from("entries").insert({ apartment_id: apt.id, phase: "move_in", room: "bedroom", item_key: "overview", submitted_by: "landlord", photo_urls: [inUrl], photo_url: inUrl });
await supabase.from("apartments").update({ move_in_locked_at: new Date().toISOString(), move_in_hash: "ui-test" }).eq("id", apt.id);
const outUrl = await up("move_out", true);
await supabase.from("entries").insert({ apartment_id: apt.id, phase: "move_out", room: "bedroom", item_key: "overview", submitted_by: "landlord", photo_urls: [outUrl], photo_url: outUrl });
console.log(apt.id);
