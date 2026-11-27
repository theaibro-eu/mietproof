"use client";

import { useSyncExternalStore } from "react";
import { authorForRole, primaryAuthor } from "@/lib/engine/roles";
import { getRole, subscribeSession } from "@/lib/session/role";
import type { Apartment, Author, Role } from "@/types/mietproof";

/** Which report the current user is editing, and whether it is the official one. */
export function useAuthor(apartment: Pick<Apartment, "mode"> | null): { role: Role; author: Author; isPrimary: boolean } {
  const role = useSyncExternalStore(subscribeSession, getRole, () => "tenant" as Role);
  const author = apartment ? authorForRole(apartment, role) : role;
  return { role, author, isPrimary: apartment ? author === primaryAuthor(apartment) : true };
}
