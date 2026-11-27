import { subscribeSession } from "@/lib/session/role";

const USER_KEY = "mietproof.tenantUser";

export function getTenantUser(): string | null {
  try {
    return window.localStorage.getItem(USER_KEY);
  } catch {
    return null;
  }
}

export function setTenantUser(username: string | null): void {
  try {
    if (username) window.localStorage.setItem(USER_KEY, username);
    else window.localStorage.removeItem(USER_KEY);
    window.dispatchEvent(new Event("mietproof-session"));
  } catch {
    return;
  }
}

export { subscribeSession };
