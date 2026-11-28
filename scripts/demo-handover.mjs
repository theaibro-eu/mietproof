// Seeds a realistic shared demo handover (Move-In photos ready, not locked) and writes Move-Out photos to upload.
// Usage: node --env-file=.env.local scripts/demo-handover.mjs <outputDir>   |   --delete <id>
import { mkdirSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

if (process.argv[2] === "--delete") {
  const id = process.argv[3];
  for (const phase of ["move_in", "move_out"]) for (const room of ["living-room", "kitchen", "bathroom"]) {
    const { data } = await supabase.storage.from("media").list(`${id}/${phase}/${room}`);
    if (data?.length) await supabase.storage.from("media").remove(data.map((f) => `${id}/${phase}/${room}/${f.name}`));
  }
  await supabase.from("apartments").delete().eq("id", id);
  console.log("deleted", id);
  process.exit(0);
}

const outDir = process.argv[2] ?? "demo-uploads";
mkdirSync(outDir, { recursive: true });

// Wide living room: Move-In shows the left half (window, sofa, wall); the right half (room door) is never photographed at Move-In.
const living = ({ crack = false, hole = false } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="900">
<defs><linearGradient id="w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f1ece2"/><stop offset="1" stop-color="#e3dccd"/></linearGradient></defs>
<rect width="2400" height="900" fill="url(#w)"/><rect y="770" width="2400" height="130" fill="#a47c52"/>
${Array.from({ length: 24 }, (_, i) => `<line x1="${i * 100}" y1="770" x2="${i * 100 + 40}" y2="900" stroke="#8d6943" stroke-width="3"/>`).join("")}
<rect x="140" y="120" width="380" height="300" fill="#bcd7ea" stroke="#fff" stroke-width="16"/><line x1="330" y1="120" x2="330" y2="420" stroke="#fff" stroke-width="10"/>
<rect x="110" y="110" width="40" height="330" fill="#7d8f6a"/><rect x="510" y="110" width="40" height="330" fill="#7d8f6a"/>
<rect x="160" y="560" width="520" height="160" rx="30" fill="#4f6d7a"/><rect x="160" y="500" width="520" height="90" rx="30" fill="#5f7f8c"/>
<rect x="800" y="650" width="220" height="20" fill="#6b4a2b"/><rect x="820" y="670" width="15" height="100" fill="#6b4a2b"/><rect x="985" y="670" width="15" height="100" fill="#6b4a2b"/>
<rect x="760" y="160" width="300" height="200" fill="#d9c49a" stroke="#6b4a2b" stroke-width="10"/><circle cx="910" cy="260" r="55" fill="#c0783f"/>
${crack ? '<path d="M 1080 180 L 1060 250 L 1095 320 L 1050 400 L 1085 470 L 1045 540" stroke="#3a2f27" stroke-width="6" fill="none"/>' : ""}
<rect x="1780" y="170" width="330" height="600" fill="#8a5a33" stroke="#5a3a20" stroke-width="10"/><rect x="1810" y="200" width="270" height="250" fill="none" stroke="#6e4628" stroke-width="6"/><rect x="1810" y="490" width="270" height="250" fill="none" stroke="#6e4628" stroke-width="6"/><circle cx="2070" cy="480" r="16" fill="#d4af37"/>
${hole ? '<ellipse cx="1945" cy="590" rx="62" ry="48" fill="#1d140d"/><path d="M 1885 590 L 1850 575 M 2005 595 L 2040 612 M 1945 545 L 1952 510 M 1940 636 L 1932 668" stroke="#1d140d" stroke-width="6"/>' : ""}
<rect x="1300" y="560" width="260" height="210" fill="#e8e1d2" stroke="#b9ae98" stroke-width="6"/><rect x="1330" y="300" width="200" height="260" fill="#3f5a3a"/>
</svg>`;

const kitchen = ({ burn = false } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900">
<rect width="1200" height="900" fill="#eef0ea"/>${Array.from({ length: 12 }, (_, i) => `<rect x="${i * 100}" y="380" width="100" height="100" fill="none" stroke="#d6dad2" stroke-width="3"/>`).join("")}
<rect x="60" y="100" width="1080" height="260" fill="#ffffff" stroke="#c7ccc2" stroke-width="6"/>${[0, 1, 2, 3].map((i) => `<rect x="${80 + i * 265}" y="120" width="245" height="220" fill="#f7f7f4" stroke="#c7ccc2" stroke-width="4"/>`).join("")}
<rect x="40" y="480" width="1120" height="40" fill="#5b5b5b"/><rect x="60" y="520" width="1080" height="320" fill="#ffffff" stroke="#c7ccc2" stroke-width="6"/>
<rect x="420" y="485" width="320" height="30" fill="#222"/>${[470, 560, 650].map((x) => `<circle cx="${x}" cy="500" r="11" fill="#555"/>`).join("")}
<rect x="440" y="540" width="280" height="250" fill="#2b2b2b" stroke="#777" stroke-width="8"/><rect x="470" y="580" width="220" height="150" fill="#3d3d3d"/>
${burn ? '<ellipse cx="250" cy="499" rx="70" ry="14" fill="#3b2412" opacity="0.85"/>' : ""}
<rect x="900" y="440" width="200" height="40" fill="#b8c2c7"/><rect x="0" y="840" width="1200" height="60" fill="#9a9a96"/>
</svg>`;

const bathroom = () => `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900">
<rect width="1200" height="900" fill="#e7eef2"/>${Array.from({ length: 96 }, (_, i) => `<rect x="${(i % 12) * 100}" y="${Math.floor(i / 12) * 100}" width="100" height="100" fill="none" stroke="#cfdbe2" stroke-width="3"/>`).join("")}
<rect x="430" y="90" width="340" height="300" fill="#cfe3ef" stroke="#9fb4c0" stroke-width="10"/><rect x="420" y="450" width="360" height="60" rx="20" fill="#fff" stroke="#b9c6cd" stroke-width="5"/>
<rect x="570" y="400" width="60" height="50" fill="#c0c6c9"/><rect x="560" y="510" width="80" height="300" fill="#f4f6f7"/>
<rect x="840" y="380" width="320" height="440" fill="#ffffff" stroke="#b9c6cd" stroke-width="6"/><rect x="0" y="820" width="1200" height="80" fill="#8fa3ad"/>
</svg>`;

const jpg = (svg, crop) => (crop ? sharp(Buffer.from(svg)).extract(crop) : sharp(Buffer.from(svg))).jpeg({ quality: 88 }).toBuffer();
const LEFT = { left: 0, top: 0, width: 1200, height: 900 };
const RIGHT = { left: 1200, top: 0, width: 1200, height: 900 };

const rooms = [
  { slug: "living-room", name: "Living room", type: "living_room" },
  { slug: "kitchen", name: "Kitchen", type: "kitchen" },
  { slug: "bathroom", name: "Bathroom", type: "bathroom" },
];
const currentYear = new Date().getFullYear();
const { data: apt, error } = await supabase.from("apartments").insert({
  label: "Wohnung Top 7", address: "Mariahilfer Straße 45, 1060 Wien", unit_number: "7", mode: "shared",
  tenant_label: "Anna Huber", tenant_email: "anna.huber@example.at", property_type: "one_bedroom", rooms,
  property_details: { roomsCustomized: true, depositEur: 1500, itemYears: { wall_paint: currentYear - 3, interior_door: currentYear - 10 } },
  furniture: { furnished: true, items: ["Sofa", "Kitchen"] }, invite_code: "DEMA7WNA",
}).select("id").single();
if (error) throw error;
const id = apt.id;

const up = async (phase, room, buf) => {
  const path = `${id}/${phase}/${room}/overview-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.jpg`;
  const { error: e } = await supabase.storage.from("media").upload(path, buf, { contentType: "image/jpeg" });
  if (e) throw e;
  return supabase.storage.from("media").getPublicUrl(path).data.publicUrl;
};
const now = new Date().toISOString();
for (const [room, buf] of [["living-room", await jpg(living(), LEFT)], ["kitchen", await jpg(kitchen())], ["bathroom", await jpg(bathroom())]]) {
  const url = await up("move_in", room, buf);
  await supabase.from("entries").insert({ apartment_id: id, phase: "move_in", room, item_key: "overview", submitted_by: "landlord", photo_urls: [url], photo_url: url, photo_meta: { [url]: { uploadedAt: now } } });
}

writeFileSync(`${outDir}/tenant-living-room.jpg`, await jpg(living({ crack: true }), LEFT));
writeFileSync(`${outDir}/tenant-kitchen.jpg`, await jpg(kitchen({ burn: true })));
writeFileSync(`${outDir}/tenant-bathroom.jpg`, await jpg(bathroom()));
writeFileSync(`${outDir}/landlord-living-room-door.jpg`, await jpg(living({ crack: true, hole: true }), RIGHT));
console.log(id);
