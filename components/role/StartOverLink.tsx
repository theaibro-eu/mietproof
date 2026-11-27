"use client";

import Link from "next/link";
import { clearActiveApartment } from "@/lib/session/activeApartment";

export function StartOverLink() {
  function clearSession() {
    clearActiveApartment();
    try {
      window.localStorage.removeItem("mietproof.role");
      window.dispatchEvent(new Event("mietproof-session"));
    } catch {
      return;
    }
  }

  return (
    <Link className="start-over" href="/" onClick={clearSession}>
      Start over
    </Link>
  );
}