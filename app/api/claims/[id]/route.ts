import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";
import { austrianLifespans } from "@/data/austrianLifespans";
import { canonicalJson } from "@/lib/engine/canonicalJson";
import { sha256Hex } from "@/lib/engine/hash";
import { maxFairDeduction, totals as sumTotals } from "@/lib/engine/zeitwert";
import type { ClaimLine, ClaimResponse, ClaimSnapshot } from "@/types/mietproof";

const idSchema = z.string().uuid();
const sendSchema = z.object({
  lines: z.array(z.object({
    entryId: z.string().uuid(),
    label: z.string().trim().min(1).max(200),
    quoteEur: z.number().min(0).max(1_000_000),
    ageYears: z.number().min(0).max(200),
    lifespanKey: z.string().min(1).max(80),
    customLifespanYears: z.number().positive().max(200).nullable(),
  })).min(1).max(200),
});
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

/** Landlord sends (or re-sends) a claim. Each send freezes a new version; old versions are never modified. */
export async function POST(request: Request, { params }: Context) {
  const parsed = idSchema.safeParse((await params).id);
  if (!parsed.success) return NextResponse.json({ error: "Invalid tenancy id." }, { status: 400 });
  const body = sendSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Every claim line needs a quote, item age and lifespan." }, { status: 400 });

  try {
    const supabase = db();
    const ids = body.data.lines.map((l) => l.entryId);
    const { data: entries, error: entriesError } = await supabase.from("entries")
      .select("id, apartment_id, phase, room, item_key, classification, confirmed, submitted_by")
      .in("id", ids);
    if (entriesError) throw entriesError;
    const byId = new Map((entries ?? []).map((e) => [e.id as string, e]));

    // Rule: a landlord photo cannot create a claim on an area the tenant documented without new damage.
    const { data: apt } = await supabase.from("apartments").select("tenant_move_out_submitted_at").eq("id", parsed.data).maybeSingle();
    const submittedAt = (apt?.tenant_move_out_submitted_at as string | null | undefined) ?? null;
    const { data: tenantEntries, error: tErr } = await supabase.from("entries")
      .select("id, room, item_key").eq("apartment_id", parsed.data).eq("phase", "move_out").eq("submitted_by", "tenant");
    if (tErr) throw tErr;
    const tenantIds = (tenantEntries ?? []).map((e) => e.id as string);
    const { data: tenantDamage } = tenantIds.length
      ? await supabase.from("findings").select("entry_id").in("entry_id", tenantIds).eq("classification", "NEW_DAMAGE")
      : { data: [] as { entry_id: string }[] };
    const damagedTenantIds = new Set((tenantDamage ?? []).map((f) => f.entry_id as string));

    const lines: ClaimLine[] = [];
    for (const input of body.data.lines) {
      const entry = byId.get(input.entryId);
      if (!entry || entry.apartment_id !== parsed.data || entry.phase !== "move_out" || entry.classification !== "NEW_DAMAGE" || !entry.confirmed) {
        return NextResponse.json({ error: `"${input.label}" is not a confirmed new damage of this tenancy.` }, { status: 409 });
      }
      if (entry.submitted_by === "landlord" && submittedAt) {
        const documented = (tenantEntries ?? []).filter((t) => t.room === entry.room && (t.item_key === entry.item_key || t.item_key === "general"));
        if (documented.length > 0 && !documented.some((t) => damagedTenantIds.has(t.id as string))) {
          return NextResponse.json({ error: `"${input.label}": this area was documented undamaged by the tenant on ${new Date(submittedAt).toLocaleDateString("de-AT")}.` }, { status: 409 });
        }
      }
      const base = austrianLifespans.find((l) => l.key === input.lifespanKey);
      const lifespanYears = base?.years ?? input.customLifespanYears;
      if (!base || !lifespanYears) return NextResponse.json({ error: `Choose a lifespan for "${input.label}".` }, { status: 400 });
      const maxFairEur = maxFairDeduction(input.quoteEur, input.ageYears, lifespanYears);
      lines.push({
        entryId: input.entryId,
        room: entry.room as string,
        itemKey: entry.item_key as string,
        label: input.label,
        quoteEur: Math.round(input.quoteEur * 100) / 100,
        ageYears: input.ageYears,
        lifespanYears,
        ratioRemaining: Math.max(0, (lifespanYears - input.ageYears) / lifespanYears),
        maxFairEur,
        savedEur: Math.round((input.quoteEur - maxFairEur) * 100) / 100,
        sourceName: base.sourceName,
        sourceUrl: base.sourceUrl,
        status: base.years === null ? "user_set" : base.status,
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
