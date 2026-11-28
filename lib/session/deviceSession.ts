import type { Role } from "@/types/mietproof";

export interface DeviceTenancy {
  tenancyId: string;
  code: string;
  tenantName: string;
}

export interface DeviceSession {
  role: Role;
  landlordId?: string;
  tenancies: DeviceTenancy[];
}

const SESSION_KEY = "mietproof.session";

function parseSession(raw: string | null): DeviceSession | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return null;
    const record = value as Record<string, unknown>;
    const role = record.role === "landlord" ? "landlord" : record.role === "tenant" ? "tenant" : null;
    if (!role) return null;
    const tenancies = Array.isArray(record.tenancies) ? record.tenancies.filter((item): item is DeviceTenancy => {
      if (!item || typeof item !== "object") return false;
      const tenancy = item as Record<string, unknown>;
      return typeof tenancy.tenancyId === "string" && typeof tenancy.code === "string" && typeof tenancy.tenantName === "string";
    }) : [];
    return { role, ...(typeof record.landlordId === "string" ? { landlordId: record.landlordId } : {}), tenancies };
  } catch {
    return null;
  }
}

export function getDeviceSession(): DeviceSession | null {
  try {
    return parseSession(window.localStorage.getItem(SESSION_KEY));
  } catch {
    return null;
  }
}

export function rememberTenancy(tenancy: DeviceTenancy): void {
  try {
    const current = getDeviceSession() ?? { role: "tenant" as const, tenancies: [] };
    const tenancies = current.tenancies.filter((item) => item.tenancyId !== tenancy.tenancyId);
    window.localStorage.setItem(SESSION_KEY, JSON.stringify({ ...current, role: "tenant", tenancies: [...tenancies, tenancy] }));
    window.dispatchEvent(new Event("mietproof-session"));
  } catch {
    return;
  }
}

export function updateDeviceRole(role: Role): void {
  try {
    const current = getDeviceSession() ?? { role, tenancies: [] };
    window.localStorage.setItem(SESSION_KEY, JSON.stringify({ ...current, role }));
    window.localStorage.setItem("mietproof.role", role);
    window.dispatchEvent(new Event("mietproof-session"));
  } catch {
    return;
  }
}

export function forgetDeviceSession(): void {
  try {
    window.localStorage.removeItem(SESSION_KEY);
    window.localStorage.removeItem("mietproof.role");
    window.localStorage.removeItem("mietproof.tenantUser");
    window.localStorage.removeItem("mietproof.apartmentId");
    window.dispatchEvent(new Event("mietproof-session"));
  } catch {
    return;
  }
}