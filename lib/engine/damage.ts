import type { Damage, Severity } from "@/types/mietproof";

export type Box2d = [number, number, number, number];

export interface RawDamage {
  room?: unknown;
  source_photo_id?: unknown;
  video_timestamp?: unknown;
  damage_label?: unknown;
  location_description?: unknown;
  severity?: unknown;
  box_2d?: unknown;
  expert_suggestion?: unknown;
  item_category?: unknown;
  confidence?: unknown;
}

export interface PhotoRef {
  id: string;
  url: string;
  owner: "landlord" | "tenant";
  videoTimestamp?: number | null;
}

const SEVERITIES: Severity[] = ["minor", "moderate", "severe"];

export function isValidBox(box: unknown): box is Box2d {
  if (!Array.isArray(box) || box.length !== 4) return false;
  if (!box.every((v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 1000)) return false;
  const [ymin, xmin, ymax, xmax] = box as Box2d;
  return ymin < ymax && xmin < xmax;
}

const text = (value: unknown, max = 400) => (typeof value === "string" ? stripPhotoIds(value.trim()).slice(0, max) : "");

const ID_WORDS: Record<string, string> = { IN: "the Move-In photo", OUT: "the Move-Out photo", L: "the landlord's photo", T: "the tenant's photo" };

/** Internal photo ids (IN1, OUT2, L1, T3) are for the model only and must not reach users. */
export function stripPhotoIds(value: string): string {
  return value.replace(/\[?\b(IN|OUT|L|T)\d+\b\]?/g, (_m, prefix: string) => ID_WORDS[prefix]);
}

/** Keeps only damages that point at a photo we sent and carry a valid 0–1000 box. */
export function validateDamages(raw: RawDamage[], photos: PhotoRef[], fallbackRoom: string): Damage[] {
  const byId = new Map(photos.map((p) => [p.id, p]));
  return raw.flatMap((d) => {
    const photo = typeof d.source_photo_id === "string" ? byId.get(d.source_photo_id) : undefined;
    if (!photo || !isValidBox(d.box_2d)) return [];
    const label = text(d.damage_label, 120);
    if (!label) return [];
    const severity = SEVERITIES.includes(d.severity as Severity) ? (d.severity as Severity) : "minor";
    const confidence = typeof d.confidence === "number" && Number.isFinite(d.confidence) ? Math.min(1, Math.max(0, d.confidence)) : 0;
    return [{
      room: text(d.room, 80) || fallbackRoom,
      sourcePhotoId: photo.id,
      sourcePhotoUrl: photo.url,
      videoTimestamp: photo.videoTimestamp ?? null,
      damageLabel: label,
      locationDescription: text(d.location_description),
      severity,
      box2d: [...(d.box_2d as Box2d)] as Box2d,
      expertSuggestion: text(d.expert_suggestion),
      itemCategory: text(d.item_category, 80) || "other",
      confidence,
      visibleIn: photo.owner,
    }];
  });
}

export function confidenceBucket(score: number): "low" | "medium" | "high" {
  return score >= 0.75 ? "high" : score >= 0.45 ? "medium" : "low";
}

/** Converts a 0–1000 box to a padded pixel rectangle clamped to the image. */
export function boxToPixelRect(box: Box2d, width: number, height: number, padding = 0.15): { x: number; y: number; width: number; height: number } {
  const [ymin, xmin, ymax, xmax] = box;
  const top = (ymin / 1000) * height;
  const left = (xmin / 1000) * width;
  const bottom = (ymax / 1000) * height;
  const right = (xmax / 1000) * width;
  const padX = (right - left) * padding;
  const padY = (bottom - top) * padding;
  const x = Math.max(0, Math.floor(left - padX));
  const y = Math.max(0, Math.floor(top - padY));
  const x2 = Math.min(width, Math.ceil(right + padX));
  const y2 = Math.min(height, Math.ceil(bottom + padY));
  return { x, y, width: Math.max(1, x2 - x), height: Math.max(1, y2 - y) };
}
