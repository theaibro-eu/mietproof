// Section-7 fixture: a wardrobe with a hairline crack in Move-Out. Prints the tenancy id.
// Delete afterwards: node --env-file=.env.local scripts/wardrobe-fixture.mjs --delete <id>
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

if (process.argv[2] === "--delete") {
  const id = process.argv[3];
  for (const phase of ["move_in", "move_out"]) {
    const { data } = await supabase.storage.from("media").list(`${id}/${phase}`);
    if (data?.length) await supabase.storage.from("media").remove(data.map((f) => `${id}/${phase}/${f.name}`));
  }
  await supabase.from("apartments").delete().eq("id", id);
  console.log("deleted", id);
  process.exit(0);
}

const wardrobe = (crack) => `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900">
  <rect width="100%" height="100%" fill="#ece6da"/><rect y="800" width="1200" height="100" fill="#8a6a48"/>
  <rect x="300" y="120" width="600" height="680" fill="#d8c3a0" stroke="#6b5235" stroke-width="8"/>
  <line x1="600" y1="120" x2="600" y2="800" stroke="#6b5235" stroke-width="6"/>
  <rect x="560" y="430" width="14" height="90" rx="5" fill="#3a3a3a"/><rect x="626" y="430" width="14" height="90" rx="5" fill="#3a3a3a"/>
  ${crack ? '<path d="M 760 210 L 752 260 L 768 310 L 755 360 L 770 410" stroke="#3b2a1c" stroke-width="3" fill="none"/>' : ""}
</svg>`;

const rooms = [{ slug: "bedroom", name: "Bedroom", type: "bedroom" }];
const { data: apt, error } = await supabase.from("apartments").insert({
  label: "WARDROBE TEST (synthetic)", mode: "shared", tenant_label: "Anna Huber", landlord_name: "Max Vermieter",
  property_type: "one_bedroom", rooms, property_details: { roomsCustomized: true, depositEur: 1500 },
}).select("id").single();
if (error) throw error;
const up = async (phase, crack) => {
  const path = `${apt.id}/${phase}/bedroom/overview-${Date.now()}.jpg`;
  await supabase.storage.from("media").upload(path, await sharp(Buffer.from(wardrobe(crack))).jpeg({ quality: 92 }).toBuffer(), { contentType: "image/jpeg" });
  return supabase.storage.from("media").getPublicUrl(path).data.publicUrl;
};
const inUrl = await up("move_in", false);
await supabase.from("entries").insert({ apartment_id: apt.id, phase: "move_in", room: "bedroom", item_key: "overview", submitted_by: "landlord", photo_urls: [inUrl], photo_url: inUrl });
await supabase.from("apartments").update({ move_in_locked_at: new Date().toISOString(), move_in_hash: "wardrobe-test" }).eq("id", apt.id);
const outUrl = await up("move_out", true);
await supabase.from("entries").insert({ apartment_id: apt.id, phase: "move_out", room: "bedroom", item_key: "overview", submitted_by: "landlord", photo_urls: [outUrl], photo_url: outUrl });
console.log(apt.id);
