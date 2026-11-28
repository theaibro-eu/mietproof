import { boxToPixelRect, type Box2d } from "@/lib/engine/damage";
import { sha256Hex } from "@/lib/engine/hash";

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load the photo for cropping."));
    img.src = url;
  });
}

export interface CropResult {
  blob: Blob;
  sha256: string;
  objectUrl: string;
  rect: { x: number; y: number; width: number; height: number };
}

/** Deterministic crop of the original photo around a 0–1000 box (no AI image generation). */
export async function cropDamage(photoUrl: string, box: Box2d, padding = 0.15): Promise<CropResult> {
  const img = await loadImage(photoUrl);
  const rect = boxToPixelRect(box, img.naturalWidth, img.naturalHeight, padding);
  const canvas = document.createElement("canvas");
  canvas.width = rect.width;
  canvas.height = rect.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Cropping is not supported in this browser.");
  ctx.drawImage(img, rect.x, rect.y, rect.width, rect.height, 0, 0, rect.width, rect.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
  if (!blob) throw new Error("Could not create the crop.");
  return { blob, sha256: await sha256Hex(await blob.arrayBuffer()), objectUrl: URL.createObjectURL(blob), rect };
}

export async function sha256OfUrl(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not read the photo (HTTP ${res.status}).`);
  return sha256Hex(await res.arrayBuffer());
}
