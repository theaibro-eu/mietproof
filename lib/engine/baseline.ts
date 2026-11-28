export type AiDamageClass = "normal_wear" | "pre_existing" | "new_damage" | "no_move_in_baseline";

/**
 * A new damage can only be claimed when a Move-In photo documents the same area.
 * If the AI cites no valid Move-In photo id, the damage is downgraded to no_move_in_baseline.
 */
export function enforceMoveInBaseline(classification: AiDamageClass, referenceId: string | null | undefined, moveInIds: readonly string[]): AiDamageClass {
  if (classification !== "new_damage") return classification;
  const ref = referenceId?.trim().toUpperCase() ?? "";
  return ref && moveInIds.includes(ref) ? "new_damage" : "no_move_in_baseline";
}

/** Second opinion: a new damage whose area a separate Move-In-only check could not find loses its baseline. Unknown keeps the class. */
export function applyVisibilityCheck(classification: AiDamageClass, visibleInMoveIn: boolean | undefined): AiDamageClass {
  return classification === "new_damage" && visibleInMoveIn === false ? "no_move_in_baseline" : classification;
}
