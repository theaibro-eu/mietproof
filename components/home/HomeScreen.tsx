"use client";

import Link from "next/link";
import { Logo } from "@/components/Logo";
import { setRole } from "@/lib/session/role";

function BuildingIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="3" width="16" height="18" rx="1.5" />
      <path d="M9 21v-4h6v4M8 7h2M14 7h2M8 11h2M14 11h2" />
    </svg>
  );
}

function KeyIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="8" cy="15" r="4" />
      <path d="m10.8 12.2 8.2-8.2M16 7l2.5 2.5M14 9l2 2" />
    </svg>
  );
}

export function HomeScreen() {
  return (
    <main className="landing">
      <header className="landing-bar">
        <Link href="/" className="landing-logo" aria-label="MietProof home"><Logo size="md" /></Link>
        <span className="landing-law">ABGB § 1109 · MRG § 16b</span>
      </header>
      <div className="landing-body">
        <section className="landing-text">
          <p className="landing-eyebrow">Austrian apartment handover &amp; deposit ledger</p>
          <h1>Fair apartment handovers in Austria.</h1>
          <p className="landing-sub">Document every room at Move-In, compare it with Move-Out photos, and calculate fair, depreciated repair deductions under Austrian tenancy law.</p>
          <p className="landing-foot">Documentation and a deterministic, non-binding calculation. Not legal advice.</p>
        </section>
        <nav className="landing-cards" aria-label="Choose your role">
          <Link className="role-card" href="/landlord" onClick={() => setRole("landlord")}>
            <span className="role-icon"><BuildingIcon /></span>
            <span className="role-copy">
              <strong>Continue as landlord</strong>
              <span>Set up your property, share 8-character tenant codes, and prepare itemised deposit claims.</span>
            </span>
            <span className="role-arrow" aria-hidden="true">→</span>
          </Link>
          <Link className="role-card" href="/tenant" onClick={() => setRole("tenant")}>
            <span className="role-icon"><KeyIcon /></span>
            <span className="role-copy">
              <strong>Continue as tenant</strong>
              <span>Join your landlord’s handover with an invite code, add your own counter-photos, or record your own baseline.</span>
            </span>
            <span className="role-arrow" aria-hidden="true">→</span>
          </Link>
        </nav>
      </div>
    </main>
  );
}
