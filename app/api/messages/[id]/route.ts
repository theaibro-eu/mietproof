import { z } from "zod";
import { getApartment } from "@/lib/db/apartments";
import { getSupabaseClient } from "@/lib/db/supabase";
import { parseRole } from "@/lib/engine/guards";
import type { HandoverMessage } from "@/types/mietproof";

const idSchema = z.string().uuid();
const TOPICS = ["maintenance", "heating_water", "appliance", "general"] as const;
const postSchema = z.object({ message: z.string().trim().min(1).max(2000), topic: z.enum(TOPICS).nullable().default(null) });
type Context = { params: Promise<{ id: string }> };

interface MessageRow { id: string; apartment_id: string; sender_role: "landlord" | "tenant"; topic: HandoverMessage["topic"]; message: string; created_at: string }
const map = (r: MessageRow): HandoverMessage => ({ id: r.id, senderRole: r.sender_role, topic: r.topic, message: r.message, createdAt: r.created_at });
const missingTable = (e: { code?: string; message?: string }) => e.code === "42P01" || e.code === "PGRST205" || /handover_messages/.test(e.message ?? "");

async function access(request: Request, id: string) {
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return { error: Response.json({ error: "Invalid tenancy id." }, { status: 400 }) };
  const role = parseRole(request.headers.get("x-mietproof-role"));
  if (!role) return { error: Response.json({ error: "Unknown role." }, { status: 403 }) };
  const apartment = await getApartment(parsed.data).catch(() => null);
  if (!apartment) return { error: Response.json({ error: "Tenancy not found." }, { status: 404 }) };
  if (apartment.mode !== "shared") return { error: Response.json({ error: "Chat is only available for shared handovers." }, { status: 403 }) };
  return { id: parsed.data, role };
}

export async function GET(request: Request, { params }: Context) {
  const a = await access(request, (await params).id);
  if (a.error) return a.error;
  const { data, error } = await getSupabaseClient().from("handover_messages").select("*").eq("apartment_id", a.id).order("created_at").limit(500);
  if (error) return Response.json({ error: missingTable(error) ? "Database update needed: run supabase/migrations/011_handover_messages.sql." : "Could not load messages." }, { status: missingTable(error) ? 503 : 500 });
  return Response.json({ messages: (data as MessageRow[]).map(map) });
}

export async function POST(request: Request, { params }: Context) {
  const a = await access(request, (await params).id);
  if (a.error) return a.error;
  const body = postSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ error: "Write a message (1–2000 characters)." }, { status: 400 });
  const { data, error } = await getSupabaseClient().from("handover_messages")
    .insert({ apartment_id: a.id, sender_role: a.role, topic: body.data.topic, message: body.data.message }).select("*").single();
  if (error) return Response.json({ error: missingTable(error) ? "Database update needed: run supabase/migrations/011_handover_messages.sql." : "Could not send the message." }, { status: missingTable(error) ? 503 : 500 });
  return Response.json({ message: map(data as MessageRow) });
}
