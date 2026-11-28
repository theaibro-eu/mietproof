const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const probes = [
  ["004 findings", "findings?select=id&limit=1"],
  ["005 identity", "apartments?select=landlord_name,tenant_email&limit=1"],
  ["006 claims", "claim_responses?select=id&limit=1"],
  ["007 move-out", "entries?select=file_sha256&limit=1"],
  ["008 evidence", "findings?select=crop_url&limit=1"],
  ["009 breakdown", "findings?select=repair_plan&limit=1"],
  ["010 workflow", "apartments?select=move_in_approval_hash&limit=1"],
  ["011 chat", "handover_messages?select=id&limit=1"],
];
for (const [name, path] of probes) {
  const res = await fetch(`${url}/rest/v1/${path}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  console.log(name.padEnd(14), res.ok ? "applied" : "MISSING");
}
console.log("service key set:", Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY));
