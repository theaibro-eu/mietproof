import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";
import { austrianLifespans } from "@/data/austrianLifespans";
import { breakdownFor, breakdownToLine } from "@/lib/costing";
import { canonicalJson } from "@/lib/engine/canonicalJson";
import { sha256Hex } from "@/lib/engine/hash";
import { totals as sumTotals } from "@/lib/engine/zeitwert";
import type { ClaimLine, ClaimResponse, ClaimSnapshot, PropertyDetails, RepairCostEstimate, RepairPlan } from "@/types/mietproof";

const idSchema = z.string().uuid();
const sendSchema = z.object({ findingIds: z.array(z.string().uuid()).min(1).max(200) });
const respondSchema = z.object({
  claimId: z.string().uuid(),
  lineKey: z.string().min(1).max(200),
  response: z.enum(["accepted", "disputed"]),
  comment: z.string().trim().max(2000).nullable(),
  counterAmountEur: z.number().min(0).max(1_000_000).nullable(),
});

type Context = { params: Promise<{ id: string }> };

function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Supabase environment variables are not configured.");
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

interface ClaimRow { id: string; tenancy_id: string; version: number; lines: ClaimLine[]; totals: ClaimSnapshot["totals"]; sent_at: string; hash: string }
interface ResponseRow { id: string; claim_id: string; line_key: string; response: "accepted" | "disputed"; comment: string | null; counter_amount_eur: number | null; responded_at: string }

const mapClaim = (r: ClaimRow): ClaimSnapshot => ({ id: r.id, tenancyId: r.tenancy_id, version: r.version, lines: r.lines, totals: r.totals, sentAt: r.sent_at, hash: r.hash });
const mapResponse = (r: ResponseRow): ClaimResponse => ({ id: r.id, claimId: r.claim_id, lineKey: r.line_key, response: r.response, comment: r.comment, counterAmountEur: r.counter_amount_eur == null ? null : Number(r.counter_amount_eur), respondedAt: r.responded_at });

export async function GET(_request: Request, { params }: Context) {
  const parsed = idSchema.safeParse((await params).id);
  if (!parsed.success) return NextResponse.json({ error: "Invalid tenancy id." }, { status: 400 });
  try {
    const supabase = db();
    const { data, error } = await supabase.from("claims").select("*").eq("tenancy_id", parsed.data).order("version");
    if (error) throw error;
    const claims = (data as ClaimRow[]).map(mapClaim);
    const ids = claims.map((c) => c.id);
    let responses: ClaimResponse[] = [];
    if (ids.length) {
      const r = await supabase.from("claim_responses").select("*").in("claim_id", ids);
      if (r.error) throw r.error;
      responses = (r.data as ResponseRow[]).map(mapResponse);
    }
    return NextResponse.json({ claims, responses });
  } catch (error) {
    console.error("Claim load failed:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not load claims." }, { status: 500 });
  }
}

/** Landlord sends (or re-sends) a claim. One line per confirmed damage; amounts come only from stored quote/reference + rules. */
export async function POST(request: Request, { params }: Context) {
  const parsed = idSchema.safeParse((await params).id);
  if (!parsed.success) return NextResponse.json({ error: "Invalid tenancy id." }, { status: 400 });
  const body = sendSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Select at least one confirmed damage." }, { status: 400 });

  try {
    const supabase = db();
    const { data: apt, error: aptError } = await supabase.from("apartments").select("rooms, property_details, tenant_move_out_submitted_at").eq("id", parsed.data).maybeSingle();
    if (aptError) throw aptError;
    if (!apt) return NextResponse.json({ error: "Tenancy not found." }, { status: 404 });
    const itemYears = ((apt.property_details ?? {}) as Partial<PropertyDetails>).itemYears;
    const roomName = (slug: string) => (Array.isArray(apt.rooms) ? (apt.rooms as { slug: string; name: string }[]).find((r) => r.slug === slug)?.name : undefined) ?? slug;
    const submittedAt = (apt.tenant_move_out_submitted_at as string | null) ?? null;

    const { data: findingRows, error: fErr } = await supabase.from("findings").select("*").in("id", body.data.findingIds);
    if (fErr) throw fErr;
    const entryIds = [...new Set((findingRows ?? []).map((f) => f.entry_id as string))];
    const { data: entries, error: eErr } = entryIds.length
      ? await supabase.from("entries").select("id, apartment_id, phase, room, item_key, submitted_by").in("id", entryIds)
      : { data: [], error: null };
    if (eErr) throw eErr;
    const entryById = new Map((entries ?? []).map((e) => [e.id as string, e]));

    // A landlord photo cannot create a claim on an area the tenant documented without a confirmed new damage.
    const { data: tenantEntries, error: tErr } = await supabase.from("entries")
      .select("id, room, item_key").eq("apartment_id", parsed.data).eq("phase", "move_out").eq("submitted_by", "tenant");
    if (tErr) throw tErr;
    const tenantIds = (tenantEntries ?? []).map((e) => e.id as string);
    const { data: tenantDamage } = tenantIds.length
      ? await supabase.from("findings").select("entry_id").in("entry_id", tenantIds).eq("classification", "NEW_DAMAGE").eq("confirmed", true)
      : { data: [] as { entry_id: string }[] };
    const damagedTenantIds = new Set((tenantDamage ?? []).map((f) => f.entry_id as string));

    const lines: ClaimLine[] = [];
    for (const findingId of body.data.findingIds) {
      const f = (findingRows ?? []).find((row) => row.id === findingId);
      const entry = f ? entryById.get(f.entry_id as string) : undefined;
      const label = f ? `${roomName(entry?.room as string)}: ${(f.damage_label as string | null) ?? (f.neutral_description as string)}${f.location_description ? ` (${f.location_description as string})` : ""}` : findingId;
      if (!f || !entry || entry.apartment_id !== parsed.data || entry.phase !== "move_out" || f.rejected === true) {
        return NextResponse.json({ error: `"${label}" is not a damage of this tenancy.` }, { status: 409 });
      }
      if (entry.submitted_by === "landlord" && submittedAt) {
        const documented = (tenantEntries ?? []).filter((t) => t.room === entry.room && (t.item_key === entry.item_key || t.item_key === "overview"));
        if (documented.length > 0 && !documented.some((t) => damagedTenantIds.has(t.id as string))) {
          return NextResponse.json({ error: `"${label}": this area was documented undamaged by the tenant on ${new Date(submittedAt).toLocaleDateString("de-AT")}.` }, { status: 409 });
        }
      }
      if (f.confirmed !== true || f.classification !== "NEW_DAMAGE") {
        return NextResponse.json({ error: `"${label}": only confirmed new damage can be claimed.` }, { status: 409 });
      }
      const breakdown = breakdownFor({
        classification: "NEW_DAMAGE",
        repairPlan: (f.repair_plan as RepairPlan | null) ?? null,
        costEstimate: (f.cost_estimate as RepairCostEstimate | null) ?? null,
        quoteEur: f.quote_eur == null ? null : Number(f.quote_eur),
        ageYears: f.age_years == null ? null : Number(f.age_years),
        lifespanKey: (f.lifespan_key as string | null) ?? null,
        itemCategory: (f.item_category as string | null) ?? null,
        customLifespanYears: f.custom_lifespan_years == null ? null : Number(f.custom_lifespan_years),
      }, { lifespans: austrianLifespans, itemYears });
      const line = breakdownToLine(findingId, label, breakdown);
      if (!line || !breakdown.cost) {
        return NextResponse.json({ error: `"${label}": enter a quote, the item age and the lifespan before sending.` }, { status: 409 });
      }
      const costSource = breakdown.cost.kind;
      const costDetail = breakdown.cost.label + (breakdown.cost.sourceUrl ? `, ${breakdown.cost.sourceUrl}` : "");
      lines.push({
        ...line,
        findingId,
        room: entry.room as string,
        itemKey: entry.item_key as string,
        damageLabel: (f.damage_label as string | null) ?? null,
        locationDescription: (f.location_description as string | null) ?? null,
        severity: (f.severity as ClaimLine["severity"]) ?? null,
        expertSuggestion: (f.expert_suggestion as string | null) ?? null,
        box: f.box as [number, number, number, number],
        sourcePhotoUrl: (f.source_photo_url as string | null) ?? null,
        sourceSha256: (f.source_sha256 as string | null) ?? null,
        cropUrl: (f.crop_url as string | null) ?? null,
        cropSha256: (f.crop_sha256 as string | null) ?? null,
        costSource,
        costSourceDetail: costDetail,
        deductionMin: breakdown.deduction.range[0],
        deductionSteps: breakdown.deduction.steps,
        repairSteps: breakdown.cost && f.repair_plan ? (f.repair_plan as RepairPlan).whatIsRequired : [],
      });
    }

    const { data: last } = await supabase.from("claims").select("version").eq("tenancy_id", parsed.data).order("version", { ascending: false }).limit(1).maybeSingle();
    const version = ((last?.version as number | undefined) ?? 0) + 1;
    const sentAt = new Date().toISOString();
    const totals = sumTotals(lines);
    const hash = await sha256Hex(canonicalJson({ tenancyId: parsed.data, version, lines, totals, sentAt }));
    const { data, error } = await supabase.from("claims").insert({ tenancy_id: parsed.data, version, lines, totals, sent_at: sentAt, hash }).select("*").single();
    if (error) throw error;
    return NextResponse.json({ claim: mapClaim(data as ClaimRow) });
  } catch (error) {
    console.error("Claim send failed:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not send the claim." }, { status: 500 });
  }
}

/** Tenant accepts or disputes one line. Never touches the landlord's numbers. */
export async function PUT(request: Request, { params }: Context) {
  const parsed = idSchema.safeParse((await params).id);
  if (!parsed.success) return NextResponse.json({ error: "Invalid tenancy id." }, { status: 400 });
  const body = respondSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid response." }, { status: 400 });
  try {
    const supabase = db();
    const { data: claim, error: claimError } = await supabase.from("claims").select("id, tenancy_id, lines").eq("id", body.data.claimId).maybeSingle();
    if (claimError) throw claimError;
    if (!claim || claim.tenancy_id !== parsed.data) return NextResponse.json({ error: "Claim not found." }, { status: 404 });
    if (!(claim.lines as ClaimLine[]).some((l) => l.entryId === body.data.lineKey)) return NextResponse.json({ error: "Line not found in this claim." }, { status: 404 });
    const { data, error } = await supabase.from("claim_responses").upsert({
      claim_id: body.data.claimId,
      line_key: body.data.lineKey,
      response: body.data.response,
      comment: body.data.comment || null,
      counter_amount_eur: body.data.response === "disputed" ? body.data.counterAmountEur : null,
      responded_at: new Date().toISOString(),
    }, { onConflict: "claim_id,line_key" }).select("*").single();
    if (error) throw error;
    return NextResponse.json({ response: mapResponse(data as ResponseRow) });
  } catch (error) {
    console.error("Claim response failed:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not save your response." }, { status: 500 });
  }
}
