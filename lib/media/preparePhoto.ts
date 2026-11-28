import { checkPhotoQuality } from "@/lib/media/qualityGate";
import { resizeImage } from "@/lib/media/resize";
import { uploadMediaWithHash, type UploadedFile } from "@/lib/media/upload";
import type { Phase } from "@/types/mietproof";

/** Resize, run the local quality gate, then upload. Throws with a user-facing retake message. */
export async function preparePhoto(file: Blob, apartmentId: string, phase: Phase, room: string, itemKey: string): Promise<UploadedFile> {
  const resized = await resizeImage(file);
  const quality = await checkPhotoQuality(resized);
  if (!quality.ok) throw new Error(quality.message);
  return uploadMediaWithHash(apartmentId, phase, room, itemKey, resized);
}
