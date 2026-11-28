import { createClient } from "@supabase/supabase-js";

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
const base = process.argv[2] ?? "http://localhost:3000";
const check = (name, ok, detail = "") => console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);

const { data: apt, error } = await supabase.from("apartments")
  .insert({ label: "SMOKE TEST", mode: "shared", tenant_label: "Smoke Tester", tenant_email: "smoke@example.com", tenant_phone: "+43 1", landlord_name: "Smoke Landlord" })
  .select("*").single();
check("create tenant with email/phone/landlord name", !error, error?.message);
if (!apt) process.exit(1);

try {
  const claims = await fetch(`${base}/api/claims/${apt.id}`);
  const claimsJson = await claims.json();
  check("claims API reads claims table", claims.ok && Array.isArray(claimsJson.claims), `${claims.status} ${claimsJson.error ?? ""}`);

  const forbidden = await fetch(`${base}/api/move-out/${apt.id}`, { method: "POST", headers: { "x-mietproof-role": "landlord" } });
  check("Submit Move-Out refuses the landlord role", forbidden.status === 403);

  const moveOut = await fetch(`${base}/api/move-out/${apt.id}`, { method: "POST", headers: { "x-mietproof-role": "tenant" } });
  const moveOutJson = await moveOut.json();
  check("Submit Move-Out refuses before Move-In lock", moveOut.status === 409, moveOutJson.error);

  const rename = await fetch(`${base}/api/tenants/${apt.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tenantName: "Smoke Renamed", tenantEmail: "", tenantPhone: null }) });
  const renameJson = await rename.json();
  check("edit tenant before lock", rename.ok, `${rename.status} ${renameJson.error ?? ""}`);

  await supabase.from("apartments").update({ move_in_locked_at: new Date().toISOString() }).eq("id", apt.id);
  const lockedEdit = await fetch(`${base}/api/tenants/${apt.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tenantName: "Hacked", tenantEmail: "", tenantPhone: null }) });
  check("edit refused after Move-In lock", lockedEdit.status === 409, `${lockedEdit.status}`);
  const lockedDelete = await fetch(`${base}/api/tenants/${apt.id}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ typedName: "Smoke Renamed" }) });
  check("delete refused after Move-In lock", lockedDelete.status === 409, `${lockedDelete.status} ${(await lockedDelete.json()).error ?? ""}`);

  const { data: spare } = await supabase.from("apartments").insert({ label: "SMOKE TEST 2", mode: "shared", tenant_label: "Mistake Tenant" }).select("id").single();
  const wrongName = await fetch(`${base}/api/tenants/${spare.id}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ typedName: "Wrong" }) });
  check("delete refused with wrong typed name", wrongName.status === 409, `${wrongName.status}`);
  const okDelete = await fetch(`${base}/api/tenants/${spare.id}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ typedName: "Mistake Tenant" }) });
  const { data: gone } = await supabase.from("apartments").select("id").eq("id", spare.id).maybeSingle();
  check("delete unlocked tenant with correct name", okDelete.ok && !gone, `${okDelete.status}`);
} finally {
  const { error: cleanup } = await supabase.from("apartments").delete().eq("id", apt.id);
  check("cleanup test tenant", !cleanup, cleanup?.message);
}
