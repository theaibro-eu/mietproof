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

/** Crop around a Gemini [ymin, xmin, ymax, xmax] 0–1000 box with generous context, as a JPEG part. */
export async function cropInlinePart(part: Part, box: number[], padding = 0.6): Promise<Part> {
  const { default: sharp } = await import("sharp");
  const input = Buffer.from(part.inlineData?.data ?? "", "base64");
  const meta = await sharp(input).rotate().metadata();
  const w = meta.width ?? 0;
  const h = meta.height ?? 0;
  if (!w || !h || box.length !== 4) throw new Error("Cannot crop this image.");
  const [ymin, xmin, ymax, xmax] = box;
  const bw = ((xmax - xmin) / 1000) * w;
  const bh = ((ymax - ymin) / 1000) * h;
  const left = Math.max(0, Math.floor((xmin / 1000) * w - bw * padding));
  const top = Math.max(0, Math.floor((ymin / 1000) * h - bh * padding));
  const right = Math.min(w, Math.ceil((xmax / 1000) * w + bw * padding));
  const bottom = Math.min(h, Math.ceil((ymax / 1000) * h + bh * padding));
  const out = await sharp(input).rotate().extract({ left, top, width: Math.max(1, right - left), height: Math.max(1, bottom - top) }).jpeg({ quality: 85 }).toBuffer();
  return { inlineData: { mimeType: "image/jpeg", data: out.toString("base64") } };
}
