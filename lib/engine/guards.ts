import type { Apartment, Author, Phase, Role } from "@/types/mietproof";

type GuardApartment = Pick<Apartment, "mode" | "moveInLockedAt" | "moveOutLockedAt" | "tenantConfirmedAt" | "tenantMoveOutSubmittedAt">;

/** The role the client claims (sent as the x-mietproof-role header). Anything else is rejected. */
export function parseRole(value: string | null | undefined): Role | null {
  return value === "landlord" || value === "tenant" ? value : null;
}

/** Mirrors the mietproof_guard_entry database trigger (migration 010). Returns an error message, or null when allowed. */
export function entryWriteError(apartment: GuardApartment, phase: Phase, author: Author): string | null {
  const shared = apartment.mode === "shared";
  if (phase === "move_in" && author === "tenant" && shared && apartment.tenantConfirmedAt) {
    return "You have approved the landlord's Move-In report. It is the final Move-In report, so Move-In uploads are closed.";
  }
  if (phase === "move_out") {
    if (apartment.moveOutLockedAt) return "The Move-Out report is final and cannot be changed.";
    if (shared && author === "landlord" && !apartment.tenantMoveOutSubmittedAt) return "Waiting for the tenant’s Move-Out report.";
    if (shared && author === "tenant" && apartment.tenantMoveOutSubmittedAt) return "Your Move-Out report was already submitted.";
  }
  return null;
}

export function approveMoveInError(apartment: GuardApartment, role: Role | null): string | null {
  if (role !== "tenant") return "Only the tenant can approve the landlord’s Move-In report.";
  if (apartment.mode !== "shared") return "Approval is only used for shared handovers.";
  if (!apartment.moveInLockedAt) return "The landlord has not finished the Move-In report yet.";
  if (apartment.tenantConfirmedAt) return "You already approved this report.";
  return null;
}

export function submitMoveOutError(apartment: GuardApartment, role: Role | null): string | null {
  if (role !== "tenant") return "Only the tenant can submit the tenant’s Move-Out report.";
  if (!apartment.moveInLockedAt) return "Move-In must be locked first.";
  if (apartment.tenantMoveOutSubmittedAt) return "Move-Out was already submitted.";
  return null;
}

export function confirmMoveOutError(apartment: GuardApartment, role: Role | null): string | null {
  if (role !== "landlord") return "Only the landlord can confirm the tenant’s Move-Out report.";
  if (apartment.mode !== "shared") return "Confirmation is only used for shared handovers.";
  if (!apartment.tenantMoveOutSubmittedAt) return "The tenant has not submitted their Move-Out report yet.";
  if (apartment.moveOutLockedAt) return "The Move-Out report is already final.";
  return null;
}
