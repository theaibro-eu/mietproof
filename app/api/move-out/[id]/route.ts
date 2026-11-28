import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";
import { canonicalJson } from "@/lib/engine/canonicalJson";
import { parseRole } from "@/lib/engine/guards";
import { sha256Hex } from "@/lib/engine/hash";

const idSchema = z.string().uuid();
type Context = { params: Promise<{ id: string }> };

function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Supabase environment variables are not configured.");
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

/** Tenant submits their Move-Out set: hash over photos, file hashes, findings and server time, then lock it. */
export async function POST(request: Request, { params }: Context) {
  const parsed = idSchema.safeParse((await params).id);
  if (!parsed.success) return NextResponse.json({ error: "Invalid tenancy id." }, { status: 400 });
  if (parseRole(request.headers.get("x-mietproof-role")) !== "tenant") return NextResponse.json({ error: "Only the tenant can submit the tenant’s Move-Out report." }, { status: 403 });
  try {
    const supabase = db();
    const { data: apt, error: aptError } = await supabase.from("apartments").select("move_in_locked_at, tenant_move_out_submitted_at, rooms").eq("id", parsed.data).maybeSingle();
    if (aptError) throw aptError;
    if (!apt) return NextResponse.json({ error: "Tenancy not found." }, { status: 404 });
    if (!apt.move_in_locked_at) return NextResponse.json({ error: "Move-In must be locked first." }, { status: 409 });
    if (apt.tenant_move_out_submitted_at) return NextResponse.json({ error: "Move-Out was already submitted." }, { status: 409 });

    const { data: entries, error } = await supabase.from("entries")
      .select("id, room, item_key, photo_urls, video_url, file_sha256")
      .eq("apartment_id", parsed.data).eq("phase", "move_out").eq("submitted_by", "tenant").order("room").order("item_key");
    if (error) throw error;
    const rooms = Array.isArray(apt.rooms) ? (apt.rooms as { slug: string }[]).map((r) => r.slug) : [];
    const covered = new Set((entries ?? []).filter((e) => (Array.isArray(e.photo_urls) && e.photo_urls.length > 0) || e.video_url).map((e) => e.room as string));
    const missing = rooms.filter((r) => !covered.has(r));
    if (missing.length) return NextResponse.json({ error: `Add at least one Move-Out photo for: ${missing.join(", ")}.` }, { status: 409 });

    const ids = (entries ?? []).map((e) => e.id as string);
    const { data: findings, error: fErr } = ids.length
      ? await supabase.from("findings").select("entry_id, category, surface, box, classification, neutral_description").in("entry_id", ids).order("entry_id")
      : { data: [], error: null };
    if (fErr) throw fErr;

    const submittedAt = new Date().toISOString();
    const hash = await sha256Hex(canonicalJson({ tenancyId: parsed.data, entries, findings, submittedAt }));
    const { data: updated, error: upErr } = await supabase.from("apartments")
      .update({ tenant_move_out_submitted_at: submittedAt, tenant_move_out_hash: hash })
      .eq("id", parsed.data).is("tenant_move_out_submitted_at", null).select("id").maybeSingle();
    if (upErr) throw upErr;
    if (!updated) return NextResponse.json({ error: "Move-Out was already submitted." }, { status: 409 });
    return NextResponse.json({ submittedAt, hash });
  } catch (err) {
    console.error("Move-Out submission failed:", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Could not submit Move-Out." }, { status: 500 });
  }
}
