import { getSupabaseClient } from "@/lib/db/supabase";
import type { Phase } from "@/types/mietproof";

export async function uploadMedia(
  apartmentId: string,
  phase: Phase,
  room: string,
  itemKey: string,
  blob: Blob,
  extension = "jpg",
  contentType = "image/jpeg",
): Promise<string> {
  const path = `${apartmentId}/${phase}/${room}/${itemKey}-${Date.now()}.${extension}`;
  const { error } = await getSupabaseClient()
    .storage
    .from("media")
    .upload(path, blob, { contentType, upsert: true });
  if (error) throw error;
  return getSupabaseClient().storage.from("media").getPublicUrl(path).data.publicUrl;
}