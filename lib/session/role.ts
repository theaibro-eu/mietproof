import type { Role } from "@/types/mietproof";

const ROLE_KEY = "mietproof.role";

export function getRole(): Role {
  try {
    return window.localStorage.getItem(ROLE_KEY) === "landlord" ? "landlord" : "tenant";
  } catch {
    return "tenant";
  }
}

export function setRole(role: Role): void {
  try {
    window.localStorage.setItem(ROLE_KEY, role);
    window.dispatchEvent(new Event("mietproof-session"));
  } catch {
    return;
  }
}

export function subscribeSession(callback: () => void): () => void {
  window.addEventListener("mietproof-session", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("mietproof-session", callback);
    window.removeEventListener("storage", callback);
  };
}