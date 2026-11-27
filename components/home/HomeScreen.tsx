"use client";

import Link from "next/link";
import { setRole } from "@/lib/session/role";

export function HomeScreen() {
  return (
    <main className="entry-shell">
      <header className="entry-head">
        <span className="brand">MietProof</span>
        <h1>Fair apartment handovers in Austria.</h1>
        <p>Document the condition on move-in, compare it on move-out, and settle the deposit fairly.</p>
      </header>
      <div className="entry-grid">
        <Link className="entry-card" href="/landlord" onClick={() => setRole("landlord")}>
          <span className="entry-kicker">For landlords</span>
          <strong>Landlord</strong>
          <span>Manage properties, generate tenant codes, and run Move-In / Move-Out reports.</span>
          <span className="entry-go">Continue →</span>
        </Link>
        <Link className="entry-card" href="/tenant" onClick={() => setRole("tenant")}>
          <span className="entry-kicker">For tenants</span>
          <strong>Tenant</strong>
          <span>Join your landlord’s handover with a code, or create your own protection report.</span>
          <span className="entry-go">Continue →</span>
        </Link>
      </div>
      <p className="entry-foot">Not legal advice. Documentation and a non-binding calculation.</p>
    </main>
  );
}
