const MAX_BYTES = 20 * 1024 * 1024;
const PUBLIC_PREFIX = "/storage/v1/object/public/";

function storageHost(): string | null {
  try { return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").host || null; } catch { return null; }
}

/** Same-origin image fetch for PDF rendering. Only public objects of this project's Supabase storage are allowed (no SSRF). */
export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("url") ?? "";
  let target: URL;
  try { target = new URL(raw); } catch { return Response.json({ error: "Invalid image URL." }, { status: 400 }); }
  const host = storageHost();
  if (!host || target.protocol !== "https:" || target.host !== host || !target.pathname.startsWith(PUBLIC_PREFIX) || target.username || target.password) {
    return Response.json({ error: "Image host not allowed." }, { status: 400 });
  }
  try {
    const res = await fetch(target, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15_000) });
    if (!res.ok) return Response.json({ error: "Image not available." }, { status: 502 });
    const type = res.headers.get("content-type") ?? "";
    if (!type.startsWith("image/")) return Response.json({ error: "Not an image." }, { status: 415 });
    if (Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) return Response.json({ error: "Image too large." }, { status: 413 });
    const body = await res.arrayBuffer();
    if (body.byteLength > MAX_BYTES) return Response.json({ error: "Image too large." }, { status: 413 });
    return new Response(body, { headers: { "Content-Type": type, "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return Response.json({ error: "Image not available." }, { status: 502 });
  }
}
