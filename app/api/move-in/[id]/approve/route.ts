import { NextResponse } from "next/server";
import { z } from "zod";
import { getApartment } from "@/lib/db/apartments";
import { getSupabaseClient } from "@/lib/db/supabase";
import { approveMoveInError, parseRole } from "@/lib/engine/guards";

const idSchema = z.string().uuid();
type Context = { params: Promise<{ id: string }> };

/** Tenant approves the landlord's locked Move-In report. Records the time and the approved report hash. */
export async function POST(request: Request, { params }: Context) {
  const parsed = idSchema.safeParse((await params).id);
  if (!parsed.success) return NextResponse.json({ error: "Invalid tenancy id." }, { status: 400 });
  try {
    const apartment = await getApartment(parsed.data);
    const denied = approveMoveInError(apartment, parseRole(request.headers.get("x-mietproof-role")));
    if (denied) return NextResponse.json({ error: denied }, { status: 403 });

    const approvedAt = new Date().toISOString();
    const supabase = getSupabaseClient();
    const update = (withHash: boolean) => supabase.from("apartments")
      .update(withHash ? { tenant_confirmed_at: approvedAt, move_in_approval_hash: apartment.moveInHash } : { tenant_confirmed_at: approvedAt })
      .eq("id", parsed.data).is("tenant_confirmed_at", null).not("move_in_locked_at", "is", null).select("id").maybeSingle();
    let result = await update(true);
    if (result.error && (result.error.code === "PGRST204" || /move_in_approval_hash/.test(result.error.message))) result = await update(false);
    if (result.error) throw result.error;
    if (!result.data) return NextResponse.json({ error: "This report was already approved." }, { status: 409 });
    return NextResponse.json({ approvedAt, approvedHash: apartment.moveInHash });
  } catch (err) {
    console.error("Move-In approval failed:", err);
    return NextResponse.json({ error: "Could not record the approval." }, { status: 500 });
  }
}
