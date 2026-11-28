import type { Author, PhotoMeta } from "@/types/mietproof";

export const AFTER_SUBMISSION_STAMP = "Added after tenant submission";

/** Landlord Move-Out photos uploaded after the tenant submitted are stamped; tenant photos never are. */
export function stampsForPhotos(photoMeta: Record<string, PhotoMeta>, author: Author, tenantSubmittedAt: string | null): Record<string, string> {
  if (author !== "landlord" || !tenantSubmittedAt) return {};
  const cutoff = Date.parse(tenantSubmittedAt);
  return Object.fromEntries(Object.entries(photoMeta)
    .filter(([, meta]) => Date.parse(meta.uploadedAt) > cutoff)
    .map(([url, meta]) => [url, `${AFTER_SUBMISSION_STAMP} (${new Date(meta.uploadedAt).toLocaleString("de-AT")})`]));
}
