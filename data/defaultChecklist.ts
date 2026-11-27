import { checklistFor, LEGACY_ROOMS } from "@/lib/engine/propertyLayout";
import type { ChecklistRoom } from "@/types/mietproof";

/** Layout used for apartments created before property setup existed. */
export const defaultChecklist: ChecklistRoom[] = checklistFor(LEGACY_ROOMS);
