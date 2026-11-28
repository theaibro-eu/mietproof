"use client";

import type { ReportPayload } from "@/types/mietproof";

const MAX_SIDE = 1600;
const CONCURRENCY = 4;

export type PdfScope = "move_in" | "shared" | "move_out" | "full";

export interface PdfImages {
  /** Original URL → JPEG data URL (or a grey "Image unavailable" placeholder). */
  byUrl: Record<string, string>;
  /** Finding id → Move-Out frame with the damage box drawn on it. */
  annotated: Record<string, string>;
}

function placeholder(): string {
  const canvas = document.createElement("canvas");
  canvas.width = 800;
  canvas.height = 600;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#d1d5db";
    ctx.fillRect(0, 0, 800, 600);
    ctx.fillStyle = "#374151";
    ctx.font = "bold 40px Helvetica, Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Image unavailable", 400, 300);
  }
  return canvas.toDataURL("image/jpeg", 0.8);
}

async function loadBitmap(url: string): Promise<ImageBitmap> {
  const res = await fetch(`/api/image-proxy?url=${encodeURIComponent(url)}`);
  if (!res.ok) throw new Error(`Image ${res.status}`);
  return createImageBitmap(await res.blob());
}

/** Draws the bitmap scaled to at most 1600 px on the long side; optionally marks a Gemini [ymin, xmin, ymax, xmax] 0–1000 box. */
function render(bitmap: ImageBitmap, box?: [number, number, number, number]): string {
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.drawImage(bitmap, 0, 0, w, h);
  if (box) {
    const [ymin, xmin, ymax, xmax] = box;
    ctx.lineWidth = Math.max(3, Math.round(Math.max(w, h) / 250));
    ctx.strokeStyle = "#d34b3c";
    ctx.strokeRect((xmin / 1000) * w, (ymin / 1000) * h, ((xmax - xmin) / 1000) * w, ((ymax - ymin) / 1000) * h);
  }
  return canvas.toDataURL("image/jpeg", 0.85);
}

async function pool<T>(items: T[], run: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, async () => {
    while (next < items.length) await run(items[next++]);
  }));
}

/** URLs the PDF for this scope will show. */
export function imageUrlsFor(data: ReportPayload, scope: PdfScope): string[] {
  const urls = new Set<string>();
  for (const e of data.moveInEntries) e.photoUrls.slice(0, 2).forEach((u) => urls.add(u));
  if (scope === "move_out" || scope === "full") {
    for (const e of data.moveOutEntries) { const last = e.photoUrls.at(-1); if (last) urls.add(last); }
    for (const d of data.damages ?? []) {
      if (d.beforeUrl) urls.add(d.beforeUrl);
      if (d.finding.cropUrl) urls.add(d.finding.cropUrl);
    }
  }
  return [...urls];
}

/** Fetches every image through the same-origin proxy and converts it to a downscaled data URL. Never throws. */
export async function prefetchPdfImages(data: ReportPayload, scope: PdfScope, onProgress?: (done: number, total: number) => void): Promise<PdfImages> {
  const byUrl: Record<string, string> = {};
  const annotated: Record<string, string> = {};
  const fallback = placeholder();
  const urls = imageUrlsFor(data, scope);
  const damages = scope === "move_out" || scope === "full" ? data.damages ?? [] : [];
  const total = urls.length + damages.length;
  let done = 0;
  const tick = () => onProgress?.(++done, total);

  await pool(urls, async (url) => {
    try { const bmp = await loadBitmap(url); byUrl[url] = render(bmp); bmp.close(); } catch { byUrl[url] = fallback; }
    tick();
  });
  await pool(damages, async (d) => {
    if (d.afterUrl) {
      try { const bmp = await loadBitmap(d.afterUrl); annotated[d.finding.id] = render(bmp, d.finding.box); bmp.close(); } catch { annotated[d.finding.id] = fallback; }
    }
    tick();
  });
  return { byUrl, annotated };
}
