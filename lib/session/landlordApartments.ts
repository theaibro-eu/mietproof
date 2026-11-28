import { subscribeSession } from "@/lib/session/role";

const KEY = "mietproof.landlordApartments";

/** No landlord login in this demo: the landlord's tenant list lives on this device. */
export function getLandlordApartmentIds(): string[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

export function addLandlordApartment(id: string): void {
  try {
    const ids = getLandlordApartmentIds();
    if (!ids.includes(id)) window.localStorage.setItem(KEY, JSON.stringify([...ids, id]));
    window.dispatchEvent(new Event("mietproof-session"));
  } catch {
    return;
  }
}

export function removeLandlordApartment(id: string): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(getLandlordApartmentIds().filter((value) => value !== id)));
    window.dispatchEvent(new Event("mietproof-session"));
  } catch {
    return;
  }
}

export { subscribeSession };
