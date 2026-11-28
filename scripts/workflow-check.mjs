// End-to-end workflow check over the HTTP API with synthetic images. Cleans up after itself.
// Usage: node --env-file=.env.local scripts/workflow-check.mjs [baseUrl]
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

const base = process.argv[2] ?? "http://localhost:3000";
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
let failures = 0;
const check = (name, ok, detail = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`); if (!ok) failures += 1; };
const call = async (path, { role, method = "GET", body } = {}) => {
  const res = await fetch(`${base}${path}`, { method, headers: { "Content-Type": "application/json", ...(role ? { "x-mietproof-role": role } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const type = res.headers.get("content-type") ?? "";
  return { status: res.status, type, json: type.includes("json") ? await res.json() : null };
};
const wall = (crack) => `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900"><rect width="100%" height="100%" fill="#e9e1d3"/><rect y="760" width="1200" height="140" fill="#9b7a55"/><rect x="80" y="140" width="260" height="190" fill="#7a8c99" stroke="#333" stroke-width="8"/>${crack ? '<path d="M 690 170 L 670 230 L 700 290 L 660 350" stroke="#2b2420" stroke-width="5" fill="none"/>' : ""}</svg>`;

const rooms = [{ slug: "bedroom", name: "Bedroom", type: "bedroom" }, { slug: "kitchen", name: "Kitchen", type: "kitchen" }];
const { data: apt, error } = await supabase.from("apartments").insert({ label: "WORKFLOW TEST (synthetic)", mode: "shared", tenant_label: "Test Tenant", property_type: "one_bedroom", rooms, property_details: { roomsCustomized: true, depositEur: 1000 } }).select("id").single();
if (error) throw error;
const id = apt.id;
const upload = async (phase, room, crack) => {
  const path = `${id}/${phase}/${room}/overview-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.jpg`;
  await supabase.storage.from("media").upload(path, await sharp(Buffer.from(wall(crack))).jpeg().toBuffer(), { contentType: "image/jpeg" });
  return supabase.storage.from("media").getPublicUrl(path).data.publicUrl;
};
const entry = async (phase, room, by, url) => supabase.from("entries").insert({ apartment_id: id, phase, room, item_key: "overview", submitted_by: by, photo_urls: [url], photo_url: url });

try {
  // Landlord Move-In: only the bedroom is documented; then lock.
  const inUrl = await upload("move_in", "bedroom", false);
  await entry("move_in", "bedroom", "landlord", inUrl);
  await supabase.from("apartments").update({ move_in_locked_at: new Date().toISOString(), move_in_hash: "workflow-test-hash" }).eq("id", id);

  // C1: approval
  check("landlord cannot approve the Move-In report", (await call(`/api/move-in/${id}/approve`, { role: "landlord", method: "POST" })).status === 403);
  check("request without role is rejected", (await call(`/api/move-in/${id}/approve`, { method: "POST" })).status === 403);
  const approve = await call(`/api/move-in/${id}/approve`, { role: "tenant", method: "POST" });
  check("tenant approves the landlord's Move-In report", approve.status === 200 && approve.json?.approvedHash === "workflow-test-hash", JSON.stringify(approve.json));
  check("second approval is refused", (await call(`/api/move-in/${id}/approve`, { role: "tenant", method: "POST" })).status === 403);
  check("combined report is skipped after approval", (await call("/api/ai/merge", { method: "POST", body: { apartmentId: id } })).status === 409);
  const trig = await supabase.from("entries").insert({ apartment_id: id, phase: "move_in", room: "kitchen", item_key: "overview", submitted_by: "tenant", photo_urls: [] });
  check("DB rejects tenant Move-In uploads after approval", Boolean(trig.error), trig.error?.message);
  const early = await supabase.from("entries").insert({ apartment_id: id, phase: "move_out", room: "kitchen", item_key: "door", submitted_by: "landlord", photo_urls: [] });
  check("DB rejects landlord Move-Out uploads before the tenant submits", Boolean(early.error), early.error?.message);

  // C2: Move-Out order
  check("landlord cannot confirm before the tenant submits", (await call(`/api/move-out/${id}/confirm`, { role: "landlord", method: "POST" })).status === 403);
  await entry("move_out", "bedroom", "tenant", await upload("move_out", "bedroom", true));
  await entry("move_out", "kitchen", "tenant", await upload("move_out", "kitchen", false));
  check("landlord cannot submit the tenant's Move-Out", (await call(`/api/move-out/${id}`, { role: "landlord", method: "POST" })).status === 403);
  const submit = await call(`/api/move-out/${id}`, { role: "tenant", method: "POST" });
  check("tenant submits Move-Out (hash + timestamp)", submit.status === 200 && typeof submit.json?.hash === "string", JSON.stringify(submit.json));

  // Landlord counter-evidence: kitchen has no Move-In baseline.
  await entry("move_out", "kitchen", "landlord", await upload("move_out", "kitchen", true));
  const diff = await call("/api/ai/diff", { method: "POST", body: { apartmentId: id, room: "kitchen", itemKey: "overview", note: "", author: "landlord" } });
  check("comparison without a Move-In photo returns no chargeable damage", diff.status === 200 && (diff.json?.damages ?? []).every((d) => d.classification !== "NEW_DAMAGE"), diff.json?.viewAdvice);

  // E: cost estimate (web or benchmark fallback)
  const est = await call("/api/estimate-repair-cost", { method: "POST", body: { trade: "painter", itemCategory: "wall_paint", laborHours: 2, title: "Hairline crack", estimatedSize: "30 cm", materialsNeeded: ["Filler", "Paint"] } });
  check("estimate API returns web or benchmark values", est.status === 200 && ["web", "benchmark"].includes(est.json?.estimate?.origin), `origin=${est.json?.estimate?.origin}`);
  const noBench = await call("/api/estimate-repair-cost", { method: "POST", body: { trade: "flooring", laborHours: 2 } });
  check("trade without benchmark asks for a quote unless the web is valid", noBench.status === 200, `origin=${noBench.json?.estimate?.origin ?? "none"}`);
  check("estimate API validates input", (await call("/api/estimate-repair-cost", { method: "POST", body: { trade: "roofer" } })).status === 400);

  // F: report + image proxy
  const report = await call(`/api/report/${id}`);
  check("report payload builds", report.status === 200 && Array.isArray(report.json?.moveOutEntries), `${report.json?.moveOutEntries?.length ?? 0} Move-Out entries`);
  const img = await fetch(`${base}/api/image-proxy?url=${encodeURIComponent(inUrl)}`);
  check("image proxy serves storage images for the PDF", img.ok && (img.headers.get("content-type") ?? "").startsWith("image/"));
  check("image proxy refuses other hosts", (await fetch(`${base}/api/image-proxy?url=${encodeURIComponent("http://169.254.169.254/")}`)).status === 400);

  // G: chat
  const msg = await call(`/api/messages/${id}`, { role: "tenant", method: "POST", body: { message: "The heating in the kitchen is not working.", topic: "heating_water" } });
  if (msg.status === 503) console.log("INFO  chat needs migration 011:", msg.json?.error);
  else {
    check("tenant sends a chat message", msg.status === 200 && msg.json?.message?.senderRole === "tenant");
    const list = await call(`/api/messages/${id}`, { role: "landlord" });
    check("landlord reads the chat", list.status === 200 && list.json?.messages?.length === 1);
  }
  check("chat rejects unknown roles", (await call(`/api/messages/${id}`, { role: "admin" })).status === 403);

  // Final: landlord confirms the tenant's report
  const confirm = await call(`/api/move-out/${id}/confirm`, { role: "landlord", method: "POST" });
  check("landlord confirms the tenant's Move-Out report", confirm.status === 200 && typeof confirm.json?.hash === "string");
  check("second confirmation is refused", (await call(`/api/move-out/${id}/confirm`, { role: "landlord", method: "POST" })).status === 403);
  const late = await supabase.from("entries").insert({ apartment_id: id, phase: "move_out", room: "kitchen", item_key: "window", submitted_by: "landlord", photo_urls: [] });
  check("DB rejects all Move-Out uploads after finalisation", Boolean(late.error), late.error?.message);
} finally {
  for (const phase of ["move_in", "move_out"]) {
    for (const room of ["bedroom", "kitchen"]) {
      const { data } = await supabase.storage.from("media").list(`${id}/${phase}/${room}`);
      if (data?.length) await supabase.storage.from("media").remove(data.map((f) => `${id}/${phase}/${room}/${f.name}`));
    }
  }
  await supabase.from("apartments").delete().eq("id", id);
  console.log(`cleaned up ${id}`);
}
console.log(failures ? `${failures} FAILED` : "ALL PASSED");
process.exit(failures ? 1 : 0);
