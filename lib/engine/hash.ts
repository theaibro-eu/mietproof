import { canonicalJson } from "@/lib/engine/canonicalJson";
import type { Entry, MetersKeys, Phase } from "@/types/mietproof";

export async function sha256Hex(input: string | ArrayBuffer): Promise<string> {
  const data = typeof input === "string" ? new TextEncoder().encode(input) : input;
  const digest = await globalThis.crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function phaseHash(
  apartmentId: string,
  phase: Phase,
  entries: Entry[],
  metersKeys: MetersKeys | null,
  lockedAtIso: string,
): Promise<string> {
  const hashEntries = entries.map(({ updatedAt: _updatedAt, ...entry }) => entry);
  return sha256Hex(canonicalJson({ apartmentId, phase, entries: hashEntries, metersKeys, lockedAtIso }));
}