import { NextResponse } from "next/server";
import { z } from "zod";
import { getApartment } from "@/lib/db/apartments";
import { getSupabaseClient } from "@/lib/db/supabase";
import { canonicalJson } from "@/lib/engine/canonicalJson";
import { confirmMoveOutError, parseRole } from "@/lib/engine/guards";
import { sha256Hex } from "@/lib/engine/hash";

const idSchema = z.string().uuid();
type Context = { params: Promise<{ id: string }> };

/** Landlord accepts the tenant's submitted Move-Out report as final. Locks Move-Out for everyone. */
export async function POST(request: Request, { params }: Context) {
  const parsed = idSchema.safeParse((await params).id);
  if (!parsed.success) return NextResponse.json({ error: "Invalid tenancy id." }, { status: 400 });
  try {
    const apartment = await getApartment(parsed.data);
    const denied = confirmMoveOutError(apartment, parseRole(request.headers.get("x-mietproof-role")));
    if (denied) return NextResponse.json({ error: denied }, { status: 403 });

    const lockedAt = new Date().toISOString();
    const hash = await sha256Hex(canonicalJson({ tenancyId: parsed.data, basis: "tenant_move_out_confirmed", tenantMoveOutHash: apartment.tenantMoveOutHash, lockedAt }));
    const { data, error } = await getSupabaseClient().from("apartments")
      .update({ move_out_locked_at: lockedAt, move_out_hash: hash })
      .eq("id", parsed.data).is("move_out_locked_at", null).not("tenant_move_out_submitted_at", "is", null).select("id").maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: "The Move-Out report is already final." }, { status: 409 });
    return NextResponse.json({ lockedAt, hash });
  } catch (err) {
    console.error("Move-Out confirmation failed:", err);
    return NextResponse.json({ error: "Could not confirm the Move-Out report." }, { status: 500 });
  }
}
