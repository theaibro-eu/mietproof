"use client";

import { useState } from "react";
import { lockPhase } from "@/lib/db/apartments";
import { phaseHash } from "@/lib/engine/hash";
import type { Entry, MetersKeys, Phase } from "@/types/mietproof";

interface LockButtonProps {
  apartmentId: string;
  phase: Phase;
  entries: Entry[];
  metersKeys: MetersKeys | null;
  disabled: boolean;
  onLocked: (hash: string) => void;
}

export function LockButton({ apartmentId, phase, entries, metersKeys, disabled, onLocked }: LockButtonProps) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const label = phase === "move_in" ? "Move-In" : "Move-Out";

  async function lock() {
    setBusy(true);
    setError("");
    try {
      const lockedAt = new Date().toISOString();
      const hash = await phaseHash(apartmentId, phase, entries, metersKeys, lockedAt);
      await lockPhase(apartmentId, phase, hash, lockedAt);
      setConfirming(false);
      onLocked(hash);
    } catch (lockError) {
      setError(lockError instanceof Error ? lockError.message : "Could not lock this phase.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button className="primary-button full-width" type="button" disabled={disabled} onClick={() => setConfirming(true)}>
        {phase === "move_in" ? "Lock Move-In" : "Sign Move-Out"}
      </button>
      {confirming && (
        <div className="dialog-backdrop">
          <section className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="lock-title">
            <h2 id="lock-title">Lock {label}?</h2>
            <p>After locking, {label} can’t be edited. A SHA-256 hash will be saved with this handover record.</p>
            {error && <p className="notice notice-warning" role="alert">{error}</p>}
            <div className="dialog-actions">
              <button className="secondary-button" type="button" disabled={busy} onClick={() => setConfirming(false)}>Go back</button>
              <button className="primary-button" type="button" disabled={busy} onClick={() => void lock()}>{busy ? "Locking…" : `Confirm lock`}</button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}