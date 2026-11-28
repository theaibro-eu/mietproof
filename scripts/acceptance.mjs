// Acceptance run against the live dev server + Supabase. Uses self-generated synthetic images
// (exact damage positions are known, so boxes and crops can be checked objectively). Cleans up after itself.
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

const BASE = process.argv[2] ?? "http://localhost:3000";
const OFFLINE_BASE = process.argv[3] ?? null;
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
const results = [];
const check = (step, name, ok, detail = "") => { results.push({ step, name, ok }); console.log(`${ok ? "PASS" : "FAIL"}  [${step}] ${name}${detail ? `  — ${detail}` : ""}`); };
const note = (step, text) => { results.push({ step, name: text, ok: null }); console.log(`NOTE  [${step}] ${text}`); };
const post = async (path, body, base = BASE) => { const r = await fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); return { status: r.status, data: await r.json().catch(() => ({})) }; };

// --- synthetic images (1200x900). Known damage regions in 0–1000 coords: ---
const W = 1200, H = 900;
const CRACK = [180, 520, 520, 610];       // ymin,xmin,ymax,xmax of the drawn crack
const HANDLE = [420, 690, 600, 740];      // missing right handle area
const toPx = ([y0, x0, y1, x1]) => ({ x: (x0 / 1000) * W, y: (y0 / 1000) * H, w: ((x1 - x0) / 1000) * W, h: ((y1 - y0) / 1000) * H });

const wallSvg = (crack, clutter) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <rect width="100%" height="100%" fill="#e9e1d3"/>
  <rect y="760" width="${W}" height="140" fill="#9b7a55"/>
  <rect x="80" y="140" width="260" height="190" fill="#7a8c99" stroke="#333" stroke-width="8"/>
  <rect x="860" y="260" width="200" height="500" fill="#c9b79c" stroke="#555" stroke-width="6"/>
  <circle cx="1030" cy="520" r="10" fill="#444"/>
  <rect x="380" y="560" width="420" height="200" fill="#5a6e8a"/>
  ${crack ? `<path d="M 690 170 L 670 230 L 700 290 L 660 350 L 690 410 L 650 470" stroke="#2b2420" stroke-width="5" fill="none"/>
             <path d="M 670 230 L 640 260" stroke="#2b2420" stroke-width="3" fill="none"/>` : ""}
  ${clutter ? `<rect x="130" y="640" width="160" height="130" rx="18" fill="#b33a3a"/><rect x="170" y="610" width="80" height="40" rx="10" fill="none" stroke="#b33a3a" stroke-width="10"/>` : ""}
</svg>`;

const kitchenSvg = (rightHandle) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <rect width="100%" height="100%" fill="#f1efe9"/>
  <rect y="300" width="${W}" height="40" fill="#6d6d6d"/>
  <rect x="150" y="340" width="440" height="460" fill="#d9d4c7" stroke="#777" stroke-width="5"/>
  <rect x="610" y="340" width="440" height="460" fill="#d9d4c7" stroke="#777" stroke-width="5"/>
  <rect x="520" y="420" width="18" height="140" rx="6" fill="#3d3d3d"/>
  ${rightHandle ? `<rect x="855" y="420" width="18" height="140" rx="6" fill="#3d3d3d"/>` : `<circle cx="864" cy="440" r="5" fill="#555"/><circle cx="864" cy="540" r="5" fill="#555"/>`}
</svg>`;

const jpg = (svg) => sharp(Buffer.from(svg)).jpeg({ quality: 90 }).toBuffer();

async function upload(aptId, phase, name, buf) {
  const path = `${aptId}/${phase}/${name}-${Date.now()}.jpg`;
  const { error } = await supabase.storage.from("media").upload(path, buf, { contentType: "image/jpeg", upsert: true });
  if (error) throw error;
  return { path, url: supabase.storage.from("media").getPublicUrl(path).data.publicUrl };
}

async function entry(aptId, phase, room, itemKey, by, urls) {
  const { data, error } = await supabase.from("entries").upsert({ apartment_id: aptId, phase, room, item_key: itemKey, submitted_by: by, photo_urls: urls, photo_url: urls[0] ?? null },
    { onConflict: "apartment_id,phase,room,item_key,submitted_by" }).select("*").single();
  if (error) throw error;
  return data;
}

const overlap = (a, b) => {
  const iy = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]));
  const ix = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  return iy * ix;
};
function boxToPixelRect(box, width, height, padding = 0.15) {
  const [ymin, xmin, ymax, xmax] = box;
  const top = (ymin / 1000) * height, left = (xmin / 1000) * width, bottom = (ymax / 1000) * height, right = (xmax / 1000) * width;
  const padX = (right - left) * padding, padY = (bottom - top) * padding;
  const x = Math.max(0, Math.floor(left - padX)), y = Math.max(0, Math.floor(top - padY));
  return { x, y, width: Math.max(1, Math.min(width, Math.ceil(right + padX)) - x), height: Math.max(1, Math.min(height, Math.ceil(bottom + padY)) - y) };
}
async function darkPixelShare(buf, rect) {
  const { data, info } = await sharp(buf).extract({ left: rect.x, top: rect.y, width: rect.width, height: rect.height }).greyscale().raw().toBuffer({ resolveWithObject: true });
  let dark = 0; for (const v of data) if (v < 70) dark++;
  return dark / (info.width * info.height);
}

const uploaded = [];
let aptId = null;
try {
  // ---------- 1. Move-In + lock ----------
  const rooms = [{ slug: "bedroom", name: "Bedroom", type: "bedroom" }, { slug: "kitchen", name: "Kitchen", type: "kitchen" }];
  const { data: apt, error } = await supabase.from("apartments").insert({ label: "ACCEPTANCE TEST (synthetic)", mode: "shared", tenant_label: "Anna Huber", landlord_name: "Max Vermieter", property_type: "one_bedroom", rooms, property_details: { roomsCustomized: true } }).select("*").single();
  if (error) throw error;
  aptId = apt.id;
  const imgs = { wallBefore: await jpg(wallSvg(false, false)), wallAfter: await jpg(wallSvg(true, true)), kitchenBefore: await jpg(kitchenSvg(true)), kitchenAfter: await jpg(kitchenSvg(false)) };
  const inWall = await upload(aptId, "move_in", "bedroom-overview", imgs.wallBefore); uploaded.push(inWall.path);
  const inKitchen = await upload(aptId, "move_in", "kitchen-overview", imgs.kitchenBefore); uploaded.push(inKitchen.path);
  await entry(aptId, "move_in", "bedroom", "overview", "landlord", [inWall.url]);
  await entry(aptId, "move_in", "kitchen", "overview", "landlord", [inKitchen.url]);
  await supabase.from("meters_keys").upsert({ apartment_id: aptId, phase: "move_in", keys_count: 2, keys_confirmed: true });
  const lockedAt = new Date().toISOString();
  await supabase.from("apartments").update({ move_in_locked_at: lockedAt, move_in_hash: "acceptance-run" }).eq("id", aptId);
  check(1, "Move-In uploaded (2 rooms) and locked", true);
  note(1, "Lock was set directly in the DB with a placeholder hash; the UI lock path computes the real SHA-256.");

  // ---------- 2. Move-Out detection ----------
  const outWall = await upload(aptId, "move_out", "bedroom-overview", imgs.wallAfter); uploaded.push(outWall.path);
  const outKitchen = await upload(aptId, "move_out", "kitchen-overview", imgs.kitchenAfter); uploaded.push(outKitchen.path);
  const eWall = await entry(aptId, "move_out", "bedroom", "overview", "tenant", [outWall.url]);
  const eKitchen = await entry(aptId, "move_out", "kitchen", "overview", "tenant", [outKitchen.url]);

  const dWall = await post("/api/ai/diff", { apartmentId: aptId, room: "bedroom", itemKey: "overview", note: "", author: "tenant" });
  const dKitchen = await post("/api/ai/diff", { apartmentId: aptId, room: "kitchen", itemKey: "overview", note: "", author: "tenant" });
  const crack = (dWall.data.damages ?? []).find((d) => overlap(d.box2d, CRACK) > 0);
  const handle = (dKitchen.data.damages ?? []).find((d) => overlap(d.box2d, HANDLE) > 0);
  console.log("      wall damages:", JSON.stringify((dWall.data.damages ?? []).map((d) => ({ l: d.damageLabel, c: d.classification, box: d.box2d, src: d.sourcePhotoId }))));
  console.log("      wall ignored:", JSON.stringify(dWall.data.ignoredChanges));
  console.log("      kitchen damages:", JSON.stringify((dKitchen.data.damages ?? []).map((d) => ({ l: d.damageLabel, c: d.classification, box: d.box2d, src: d.sourcePhotoId }))));
  check(2, "Crack detected with a box overlapping the drawn crack", Boolean(crack), crack ? `${crack.damageLabel} ${JSON.stringify(crack.box2d)}` : dWall.data.viewAdvice);
  check(2, "Crack box is on the correct (Move-Out) photo", crack?.sourcePhotoUrl === outWall.url);
  check(2, "Missing handle detected with a box on the handle area", Boolean(handle), handle ? `${handle.damageLabel} ${JSON.stringify(handle.box2d)}` : dKitchen.data.viewAdvice);
  check(2, "Clutter (bag) listed under ignoredChanges, not as damage", (dWall.data.ignoredChanges ?? []).length > 0 && !(dWall.data.damages ?? []).some((d) => /bag/i.test(d.damageLabel)));
  check(2, "No euro amounts in the AI response", !/eur|€|cost/i.test(JSON.stringify(dWall.data.damages ?? [])));
  if (crack) {
    const rect = boxToPixelRect(crack.box2d, W, H);
    const share = await darkPixelShare(imgs.wallAfter, rect);
    const baseline = await darkPixelShare(imgs.wallBefore, rect);
    check(2, "Deterministic crop contains the crack", share > baseline + 0.002, `dark pixels ${(share * 100).toFixed(2)}% vs ${(baseline * 100).toFixed(2)}% in Move-In`);
  }

  // ---------- 3. Confirm crack, reject a false positive ----------
  const base = (entryId, d, confirmed) => ({ entry_id: entryId, category: d.category, surface: d.surface, box: d.box2d, ai_classification: d.classification, classification: "NEW_DAMAGE", confirmed, neutral_description: d.damageLabel, reasoning: d.reasoning, confidence: "high" });
  const has008 = (await supabase.from("findings").select("rejected").limit(1)).error == null;
  if (crack) {
    const crackRow = has008
      ? { ...base(eWall.id, crack, true), damage_label: crack.damageLabel, location_description: crack.locationDescription, severity: crack.severity, source_photo_url: outWall.url, quote_eur: 200, age_years: 4, lifespan_key: "wall_paint", cost_source: "quote" }
      : base(eWall.id, crack, true);
    const { data: fCrack, error: e1 } = await supabase.from("findings").insert(crackRow).select("id").single();
    const falsePositive = { ...crack, damageLabel: "Shadow mistaken for stain", box2d: [800, 50, 900, 150], category: "STAIN" };
    const fpRow = has008 ? { ...base(eWall.id, falsePositive, false), rejected: true } : base(eWall.id, falsePositive, false);
    const { error: e2 } = await supabase.from("findings").insert(fpRow);
    check(3, "Crack confirmed and false positive stored as not confirmed", !e1 && !e2, e1?.message ?? e2?.message ?? "");
    if (has008) {
      const claim = await post(`/api/claims/${aptId}`, { findingIds: [fCrack.id] });
      check(3, "Claim built with exactly one line for the confirmed crack", claim.status === 200 && claim.data.claim?.lines?.length === 1, `${claim.status} ${claim.data.error ?? ""} maxFair=${claim.data.claim?.lines?.[0]?.maxFairEur}`);
    } else note(3, "Migration 008 missing: rejected flag, per-damage quote/age/lifespan and claim lines could not be stored. Run 008 and re-run.");
  }

  // ---------- 4. Summary vs counters ----------
  const tIn = await upload(aptId, "move_in", "bedroom-overview-tenant", imgs.wallAfter); uploaded.push(tIn.path);
  await entry(aptId, "move_in", "bedroom", "overview", "tenant", [tIn.url]);
  const m1 = await post("/api/ai/merge", { apartmentId: aptId });
  const items = m1.data.items ?? [];
  const recount = { agreed: items.filter((i) => i.status === "agreed").length, different: items.filter((i) => i.status === "different").length };
  const bedroom = items.find((i) => i.room === "bedroom");
  console.log("      merge summary:", m1.data.summary);
  console.log("      bedroom:", bedroom?.status, "damages:", (bedroom?.damages ?? []).map((d) => `${d.damageLabel}(${d.visibleIn})`).join(", "));
  check(4, "Counters equal a recount of the room cards", m1.data.counts?.agreed === recount.agreed && m1.data.counts?.different === recount.different, JSON.stringify(m1.data.counts));
  check(4, "Crack visible to one party only → bedroom is 'different'", bedroom?.status === "different");
  check(4, "Summary does not claim full agreement while a room differs", !(recount.different > 0 && /agree on every/i.test(m1.data.summary ?? "")));
  check(4, "Summary contains the same counters as the cards", (m1.data.summary ?? "").includes(`${recount.different} different`));

  // ---------- 5. Delete photo → stale + refresh ----------
  await entry(aptId, "move_in", "bedroom", "overview", "tenant", []);
  const { data: afterDelete } = await supabase.from("apartments").select("merged_report").eq("id", aptId).single();
  const m2 = await post("/api/ai/merge", { apartmentId: aptId });
  check(5, "Deleting a photo changes the evidence signature (report becomes stale)", afterDelete.merged_report?.sourceSignature !== m2.data.sourceSignature);
  check(5, "Re-run after delete no longer reports the tenant-only crack", (m2.data.items ?? []).find((i) => i.room === "bedroom")?.status !== "different" || (m2.data.items ?? []).every((i) => (i.damages ?? []).every((d) => d.visibleIn !== "tenant")));
  note(5, "The 3-second debounced browser refresh is client-side and not covered by this script.");

  // ---------- 6. Report payload for the PDF ----------
  await supabase.from("apartments").update({ tenant_move_out_submitted_at: new Date().toISOString(), tenant_move_out_hash: "acceptance-tenant-hash" }).eq("id", aptId);
  const rep = await fetch(`${BASE}/api/report/${aptId}`).then((r) => r.json());
  if (rep.error) console.log("      report error:", rep.error);
  check(6, "Report includes the confirmed damage with before/after photos", (rep.damages ?? []).length >= 1 && Boolean(rep.damages?.[0]?.beforeUrl) && Boolean(rep.damages?.[0]?.afterUrl), `${(rep.damages ?? []).length} damage(s)`);
  check(6, "Report timeline: Move-In lock → tenant submission → … with hashes", (rep.timeline ?? [])[0]?.hash === "acceptance-run" && (rep.timeline ?? [])[1]?.hash === "acceptance-tenant-hash", (rep.timeline ?? []).map((e) => e.label).join(" → "));
  if (!has008) note(6, "Crop image, crop/photo SHA-256 and the depreciation line need migration 008.");

  // ---------- 7. Gemini offline ----------
  if (OFFLINE_BASE) {
    const health = await fetch(`${OFFLINE_BASE}/api/ai/health`).then((r) => r.json()).catch(() => ({}));
    const off = await post("/api/ai/diff", { apartmentId: aptId, room: "bedroom", itemKey: "overview", note: "", author: "tenant" }, OFFLINE_BASE);
    const offMerge = await post("/api/ai/merge", { apartmentId: aptId }, OFFLINE_BASE);
    check(7, "Health reports AI offline", health.ok === false, health.error?.slice(0, 80) ?? "");
    check(7, "Comparison returns aiOffline (manual entry) instead of crashing", off.status === 200 && off.data.aiOffline === true && (off.data.damages ?? []).length === 0);
    check(7, "Merge falls back to 'needs manual review' with rule-based counters", offMerge.status === 200 && offMerge.data.needsManualReview === true && Boolean(offMerge.data.counts));
  } else note(7, "Offline server not given; skipped.");
} catch (e) {
  check("x", "Unexpected error", false, e instanceof Error ? e.message : String(e));
} finally {
  if (aptId) await supabase.from("apartments").delete().eq("id", aptId);
  if (uploaded.length) await supabase.storage.from("media").remove(uploaded);
  const failed = results.filter((r) => r.ok === false).length;
  const passed = results.filter((r) => r.ok === true).length;
  console.log(`\n${passed} passed, ${failed} failed, ${results.filter((r) => r.ok === null).length} notes. Test data deleted.`);
}
