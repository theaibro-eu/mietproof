import { getSupabaseClient } from "@/lib/db/supabase";
import { sha256Hex } from "@/lib/engine/hash";
import type { Phase } from "@/types/mietproof";

export interface UploadedFile {
  url: string;
  sha256: string;
  uploadedAt: string;
}

export async function uploadMediaWithHash(
  apartmentId: string,
  phase: Phase,
  room: string,
  itemKey: string,
  blob: Blob,
  extension = "jpg",
  contentType = "image/jpeg",
): Promise<UploadedFile> {
  const sha256 = await sha256Hex(await blob.arrayBuffer());
  const path = `${apartmentId}/${phase}/${room}/${itemKey}-${Date.now()}.${extension}`;
  const { error } = await getSupabaseClient()
    .storage
    .from("media")
    .upload(path, blob, { contentType, upsert: true });
  if (error) throw error;
  return { url: getSupabaseClient().storage.from("media").getPublicUrl(path).data.publicUrl, sha256, uploadedAt: new Date().toISOString() };
}

export async function uploadMedia(
  apartmentId: string,
  phase: Phase,
  room: string,
  itemKey: string,
  blob: Blob,
  extension = "jpg",
  contentType = "image/jpeg",
): Promise<string> {
  return (await uploadMediaWithHash(apartmentId, phase, room, itemKey, blob, extension, contentType)).url;
}
