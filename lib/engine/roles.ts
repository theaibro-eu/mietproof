import type { Apartment, Author, Role } from "@/types/mietproof";

/** Whose report is the official record: the landlord's in shared mode, the tenant's own in independent mode. */
export function primaryAuthor(apartment: Pick<Apartment, "mode">): Author {
  return apartment.mode === "independent" ? "tenant" : "landlord";
}

export function authorForRole(apartment: Pick<Apartment, "mode">, role: Role): Author {
  return apartment.mode === "independent" ? "tenant" : role;
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** 8 characters without look-alikes (0/O, 1/I/L). */
export function generateInviteCode(random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const bytes = random(8);
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

export function normalizeInviteCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
}

export function isValidInviteCode(code: string): boolean {
  return /^[A-HJ-NP-Z2-9]{8}$/.test(code);
}

export type StatusTone = "ok" | "warn" | "err" | "neutral";

export function handoverStatus(
  apartment: Pick<Apartment, "propertyType" | "rooms" | "moveInLockedAt" | "moveOutLockedAt" | "tenantConfirmedAt" | "mode">,
): { label: string; tone: StatusTone } {
  if (apartment.moveOutLockedAt) return { label: "Move-Out signed", tone: "ok" };
  if (apartment.moveInLockedAt && apartment.tenantConfirmedAt) return { label: "Tenant confirmed", tone: "ok" };
  if (apartment.moveInLockedAt) return { label: apartment.mode === "shared" ? "Waiting for tenant" : "Move-In saved", tone: "warn" };
  if (apartment.propertyType || apartment.rooms.length > 0) return { label: "Move-In in progress", tone: "warn" };
  return { label: "Setup needed", tone: "neutral" };
}
