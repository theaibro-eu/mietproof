"use client";

import { useSyncExternalStore } from "react";
import { getRole, setRole, subscribeSession } from "@/lib/session/role";

export function RoleToggle() {
  const role = useSyncExternalStore(subscribeSession, getRole, () => "tenant" as const);

  function toggleRole() {
    setRole(role === "tenant" ? "landlord" : "tenant");
  }

  return (
    <button className="role-toggle" type="button" onClick={toggleRole}>
      Role: {role === "tenant" ? "Tenant" : "Landlord"}
    </button>
  );
}