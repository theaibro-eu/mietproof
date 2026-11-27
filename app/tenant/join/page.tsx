"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { findByInviteCode } from "@/lib/db/apartments";
import { isValidInviteCode, normalizeInviteCode } from "@/lib/engine/roles";
import { setActiveApartmentId } from "@/lib/session/activeApartment";
import { setRole } from "@/lib/session/role";

export default function JoinWithCode() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function join(event: React.FormEvent) {
    event.preventDefault();
    const normalized = normalizeInviteCode(code);
    if (!isValidInviteCode(normalized)) { setError("The code has 8 letters and numbers. Please check it."); return; }
    setBusy(true);
    setError("");
    try {
      const apartment = await findByInviteCode(normalized);
      if (!apartment) { setError("No handover found for this code. Please check it with your landlord."); setBusy(false); return; }
      setRole("tenant");
      setActiveApartmentId(apartment.id);
      router.push(`/apartment/${apartment.id}/shared`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not check the code.");
      setBusy(false);
    }
  }

  return (
    <main className="page-shell wizard-shell">
      <section className="wizard-panel">
        <p className="section-kicker">JOIN A HANDOVER</p>
        <h1>Enter your code</h1>
        <p className="subtle">Your landlord gave you an 8-character code.</p>
        <form className="form-stack" style={{ marginTop: 20 }} onSubmit={(e) => void join(e)}>
          <label className="visually-hidden" htmlFor="invite-code">Invite code</label>
          <input id="invite-code" className="code-input" autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} maxLength={9} placeholder="ABCD2345"
            value={code} onChange={(e) => setCode(normalizeInviteCode(e.target.value))} />
          <button className="primary-button full-width" type="submit" disabled={busy || code.length < 8}>{busy ? "Checking…" : "Open handover"}</button>
        </form>
        {error && <p className="notice notice-warning" role="alert">{error}</p>}
      </section>
    </main>
  );
}
