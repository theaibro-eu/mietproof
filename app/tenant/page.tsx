"use client";

import Link from "next/link";
import { useEffect } from "react";
import { setRole } from "@/lib/session/role";

export default function TenantStart() {
  useEffect(() => { setRole("tenant"); }, []);
  return (
    <main className="page-shell">
      <p className="section-kicker">TENANT</p>
      <h1 className="page-title">How do you want to start?</h1>
      <div className="entry-grid" style={{ marginTop: 24 }}>
        <Link className="entry-card" href="/tenant/join">
          <span className="entry-kicker">Shared handover</span>
          <strong>Join via Landlord Code</strong>
          <span>I have a code from my landlord. See their Move-In report, confirm it, or add my own photos.</span>
          <span className="entry-go">Enter code →</span>
        </Link>
        <Link className="entry-card" href="/tenant/independent">
          <span className="entry-kicker">On my own</span>
          <strong>Independent Tenant</strong>
          <span>Document my own apartment with a private, timestamped report to protect my deposit.</span>
          <span className="entry-go">Log in or sign up →</span>
        </Link>
      </div>
    </main>
  );
}
