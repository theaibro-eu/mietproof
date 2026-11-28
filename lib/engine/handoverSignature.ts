import { canonicalJson } from "@/lib/engine/canonicalJson";
import { sha256Hex } from "@/lib/engine/hash";
import type { Entry } from "@/types/mietproof";

/** Changes whenever either party adds, replaces or deletes Move-In evidence. */
export async function handoverSignature(landlord: Entry[], tenant: Entry[]): Promise<string> {
  const pick = (list: Entry[]) => list
    .map((e) => ({ k: `${e.room}/${e.itemKey}`, p: e.photoUrls, v: e.videoUrl, n: e.note, c: e.checkOk }))
    .sort((a, b) => a.k.localeCompare(b.k));
  return sha256Hex(canonicalJson({ l: pick(landlord), t: pick(tenant) }));
}

export const isDocumented = (e: Entry | undefined) => Boolean(e && (e.photoUrls.length > 0 || e.note || e.checkOk !== null || e.videoUrl));
