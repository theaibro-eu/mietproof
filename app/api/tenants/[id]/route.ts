import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { z } from "zod";

const idSchema = z.string().uuid();
const updateSchema = z.object({
  tenantName: z.string().trim().min(1).max(120),
  tenantEmail: z.string().trim().email().max(254).or(z.literal("")).nullable(),
  tenantPhone: z.string().trim().max(40).nullable(),
});
const deleteSchema = z.object({ typedName: z.string().trim().min(1).max(120) });

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  // Without the service key, media files may stay in storage after deletion.
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Supabase environment variables are not configured.");
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Context) {
  const { id: rawId } = await params;
  const parsedId = idSchema.safeParse(rawId);
  if (!parsedId.success) return NextResponse.json({ error: "Invalid tenant id." }, { status: 400 });
  const body = updateSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Enter a valid tenant name, email and phone." }, { status: 400 });

  try {
    const { data, error } = await adminClient()
      .from("apartments")
      .update({
        tenant_label: body.data.tenantName,
        tenant_email: body.data.tenantEmail || null,
        tenant_phone: body.data.tenantPhone?.trim() || null,
      })
      .eq("id", parsedId.data)
      .is("move_in_locked_at", null)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) return NextResponse.json({ error: "Tenant not found or Move-In is locked." }, { status: 409 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Tenant update failed:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not update tenant." }, { status: 500 });
  }
}

export async function DELETE(request: Request, { params }: Context) {
  const { id: rawId } = await params;
  const parsedId = idSchema.safeParse(rawId);
  if (!parsedId.success) return NextResponse.json({ error: "Invalid tenant id." }, { status: 400 });
  const body = deleteSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Type the tenant name to confirm deletion." }, { status: 400 });

  try {
    const supabase = adminClient();
    const { data: entries, error: entriesError } = await supabase
      .from("entries")
      .select("photo_url, photo_urls, video_url, video_thumb_url")
      .eq("apartment_id", parsedId.data);
    if (entriesError) throw entriesError;

    const urls = (entries ?? []).flatMap((entry) => [
      entry.photo_url,
      ...(Array.isArray(entry.photo_urls) ? entry.photo_urls : []),
      entry.video_url,
      entry.video_thumb_url,
    ]).filter((value): value is string => typeof value === "string");
    const paths = [...new Set(urls.flatMap((value) => {
      try {
        const path = new URL(value).pathname.split("/storage/v1/object/public/media/")[1];
        return path ? [decodeURIComponent(path)] : [];
      } catch {
        return [];
      }
    }))];

    const { data: deleted, error } = await supabase
      .from("apartments")
      .delete()
      .eq("id", parsedId.data)
      .eq("tenant_label", body.data.typedName)
      .is("move_in_locked_at", null)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!deleted) return NextResponse.json({ error: "Tenant name did not match, or Move-In is locked." }, { status: 409 });

    if (paths.length > 0) {
      const { error: storageError } = await supabase.storage.from("media").remove(paths);
      if (storageError) {
        console.error("Tenant media cleanup failed:", storageError);
        return NextResponse.json({ error: "Tenant data was deleted, but some media could not be removed." }, { status: 500 });
      }
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Tenant deletion failed:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not delete tenant." }, { status: 500 });
  }
}