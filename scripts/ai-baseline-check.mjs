// Live AI check of the Move-Out comparison: a covered area with new damage and an area missing from Move-In.
// Usage: node --env-file=.env.local scripts/ai-baseline-check.mjs [baseUrl]
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

const base = process.argv[2] ?? "http://localhost:3000";
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

// Wide room: window left, wardrobe centre, door right. Move-In only shows the left part.
const DOOR = process.env.DOOR_COLOUR ?? "#7b5534";
const room = ({ wardrobeCrack = false, doorHole = false } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="900">
<rect width="100%" height="100%" fill="#e9e1d3"/><rect y="760" width="2400" height="140" fill="#9b7a55"/>
<rect x="120" y="140" width="320" height="230" fill="#9fc3dd" stroke="#333" stroke-width="10"/>
<rect x="700" y="220" width="380" height="540" fill="#c9a77a" stroke="#4a3a28" stroke-width="8"/><line x1="890" y1="220" x2="890" y2="760" stroke="#4a3a28" stroke-width="6"/>
${wardrobeCrack ? '<path d="M 760 300 L 790 380 L 770 450 L 810 540 L 780 620" stroke="#1a1410" stroke-width="7" fill="none"/>' : ""}
<rect x="1800" y="180" width="300" height="580" fill="${DOOR}" stroke="#555" stroke-width="8"/><circle cx="2060" cy="480" r="14" fill="#888"/>
${doorHole ? '<ellipse cx="1950" cy="420" rx="70" ry="55" fill="#2a1e14"/><path d="M 1880 420 L 1850 400 M 2020 420 L 2055 440 M 1950 365 L 1960 330" stroke="#2a1e14" stroke-width="6"/>' : ""}
</svg>`;
const jpg = async (svg, left, width) => sharp(Buffer.from(svg)).extract({ left, top: 0, width, height: 900 }).jpeg().toBuffer();

const { data: apt, error } = await supabase.from("apartments").insert({ label: "AI BASELINE TEST (synthetic)", mode: "independent", rooms: [{ slug: "bedroom", name: "Bedroom", type: "bedroom" }], property_type: "studio", property_details: { roomsCustomized: true } }).select("id").single();
if (error) throw error;
const id = apt.id;
const up = async (phase, buf) => {
  const path = `${id}/${phase}/bedroom/overview-${Date.now()}.jpg`;
  await supabase.storage.from("media").upload(path, buf, { contentType: "image/jpeg" });
  return supabase.storage.from("media").getPublicUrl(path).data.publicUrl;
};
try {
  const inUrl = await up("move_in", await jpg(room(), 0, 1200));
  await supabase.from("entries").insert({ apartment_id: id, phase: "move_in", room: "bedroom", item_key: "overview", submitted_by: "tenant", photo_urls: [inUrl] });
  await supabase.from("apartments").update({ move_in_locked_at: new Date().toISOString(), move_in_hash: "ai-test" }).eq("id", id);
  const outA = await up("move_out", await jpg(room({ wardrobeCrack: true, doorHole: true }), 0, 1200));
  const outB = await up("move_out", await jpg(room({ wardrobeCrack: true, doorHole: true }), 1200, 1200));
  await supabase.from("entries").insert({ apartment_id: id, phase: "move_out", room: "bedroom", item_key: "overview", submitted_by: "tenant", photo_urls: [outA, outB] });
  const res = await fetch(`${base}/api/ai/diff`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ apartmentId: id, room: "bedroom", itemKey: "overview", note: "", author: "tenant" }) });
  const data = await res.json();
  console.log("status", res.status, "sameView", data.sameView, data.viewAdvice ?? "", data.debugError ?? "");
  for (const d of data.damages ?? []) console.log(`- ${d.damageLabel} | ${d.locationDescription} | ${d.classification} | photo ${d.sourcePhotoUrl === outB ? "OUT2 (door side, not in Move-In)" : "OUT1 (covered by Move-In)"}`);
  // Door-only Move-Out photo (the landlord's counter-evidence case).
  await supabase.from("entries").update({ photo_urls: [outB] }).eq("apartment_id", id).eq("phase", "move_out");
  const res2 = await fetch(`${base}/api/ai/diff`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ apartmentId: id, room: "bedroom", itemKey: "overview", note: "", author: "tenant" }) });
  const data2 = await res2.json();
  console.log("door-only:", data2.sameView, data2.viewAdvice ?? "", (data2.damages ?? []).map((d) => `${d.damageLabel} => ${d.classification}`).join("; ") || "no damages");
} finally {
  const { data } = await supabase.storage.from("media").list(`${id}/move_in/bedroom`);
  const { data: d2 } = await supabase.storage.from("media").list(`${id}/move_out/bedroom`);
  await supabase.storage.from("media").remove([...(data ?? []).map((f) => `${id}/move_in/bedroom/${f.name}`), ...(d2 ?? []).map((f) => `${id}/move_out/bedroom/${f.name}`)]);
  await supabase.from("apartments").delete().eq("id", id);
}
