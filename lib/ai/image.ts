import type { Part } from "@google/genai";

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

export async function urlToInlinePart(url: string): Promise<Part> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl) throw new Error("Supabase URL is not configured.");
  const allowedOrigin = new URL(supabaseUrl).origin;
  const imageUrl = new URL(url);
  if (!url.startsWith(supabaseUrl) || imageUrl.origin !== allowedOrigin || !imageUrl.pathname.startsWith("/storage/v1/object/public/media/")) {
    throw new Error("Only MietProof media images can be analysed.");
  }

  const response = await fetch(imageUrl, { redirect: "error", signal: AbortSignal.timeout(10_000) });
  if (!response.ok) {
    console.error("[MietProof AI] Image fetch failed with HTTP status", response.status);
    throw new Error(`Could not fetch the image (HTTP ${response.status}).`);
  }
  const mimeType = response.headers.get("content-type")?.split(";", 1)[0] ?? "";
  if (!mimeType.startsWith("image/")) throw new Error("The media file is not an image.");
  const data = await response.arrayBuffer();
  if (data.byteLength > MAX_IMAGE_BYTES) throw new Error("The image is too large to analyse.");
  return { inlineData: { mimeType, data: Buffer.from(data).toString("base64") } };
}
