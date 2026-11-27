import { z } from "zod";
import { getSupabaseClient } from "@/lib/db/supabase";

const bodySchema = z.object({
  action: z.enum(["login", "register"]),
  username: z.string().trim().regex(/^[a-zA-Z0-9_.-]{3,32}$/, "Username: 3–32 letters, numbers, . _ -"),
  password: z.string().min(6, "Password: at least 6 characters").max(128),
});

export async function POST(req: Request) {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid input." }, { status: 400 });
  const { action, username, password } = parsed.data;
  const supabase = getSupabaseClient();

  if (action === "register") {
    const { data, error } = await supabase.rpc("register_tenant", { p_username: username, p_password: password });
    if (error) {
      if (error.message.includes("username_taken")) return Response.json({ error: "This username is taken." }, { status: 409 });
      if (error.code === "PGRST202") return Response.json({ error: "Database update needed: run supabase/migrations/003_roles_codes_accounts.sql." }, { status: 503 });
      return Response.json({ error: "Could not create the account." }, { status: 500 });
    }
    return Response.json({ username: String(data) });
  }

  const { data, error } = await supabase.rpc("login_tenant", { p_username: username, p_password: password });
  if (error) return Response.json({ error: "Login is not available right now." }, { status: 503 });
  if (data !== true) return Response.json({ error: "Wrong username or password." }, { status: 401 });
  return Response.json({ username: username.toLowerCase() });
}
