const EVENT = "mietproof-handover-changed";
const storageKey = (id: string) => `mietproof.handoverChanged.${id}`;

/** Signals that evidence changed; other tabs get it through the storage event. */
export function markHandoverChanged(apartmentId: string): void {
  try {
    window.localStorage.setItem(storageKey(apartmentId), String(Date.now()));
    window.dispatchEvent(new CustomEvent(EVENT, { detail: apartmentId }));
  } catch {
    return;
  }
}

export function onHandoverChanged(apartmentId: string, callback: () => void): () => void {
  const local = (e: Event) => { if ((e as CustomEvent<string>).detail === apartmentId) callback(); };
  const storage = (e: StorageEvent) => { if (e.key === storageKey(apartmentId)) callback(); };
  window.addEventListener(EVENT, local);
  window.addEventListener("storage", storage);
  return () => {
    window.removeEventListener(EVENT, local);
    window.removeEventListener("storage", storage);
  };
}
