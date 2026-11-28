import type { Role } from "@/types/mietproof";
import { getDeviceSession, updateDeviceRole } from "@/lib/session/deviceSession";

const ROLE_KEY = "mietproof.role";

export function getRole(): Role {
  try {
    return getDeviceSession()?.role ?? (window.localStorage.getItem(ROLE_KEY) === "landlord" ? "landlord" : "tenant");
  } catch {
    return "tenant";
  }
}

export function setRole(role: Role): void {
  updateDeviceRole(role);
}

/** JSON headers plus the role this device acts as; the server re-checks it against the handover state. */
export function roleHeaders(): Record<string, string> {
  return { "Content-Type": "application/json", "x-mietproof-role": getRole() };
}

export function subscribeSession(callback: () => void): () => void {
  window.addEventListener("mietproof-session", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("mietproof-session", callback);
    window.removeEventListener("storage", callback);
  };
}