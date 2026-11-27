const APARTMENT_KEY = "mietproof.apartmentId";

export function getActiveApartmentId(): string | null {
  try {
    return window.localStorage.getItem(APARTMENT_KEY);
  } catch {
    return null;
  }
}

export function setActiveApartmentId(id: string): void {
  try {
    window.localStorage.setItem(APARTMENT_KEY, id);
  } catch {
    return;
  }
}

export function clearActiveApartment(): void {
  try {
    window.localStorage.removeItem(APARTMENT_KEY);
  } catch {
    return;
  }
}