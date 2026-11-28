"use client";

import { useEffect, useSyncExternalStore } from "react";
import { getApartment } from "@/lib/db/apartments";
import { getEntries } from "@/lib/db/inspections";
import { handoverSignature, isDocumented } from "@/lib/engine/handoverSignature";
import { normalizeStoredReport } from "@/lib/engine/mergeRules";
import { onHandoverChanged } from "@/lib/session/handoverEvents";
import type { Apartment, MergedReport } from "@/types/mietproof";

export interface CombinedReportState {
  apartmentId: string | null;
  mode: Apartment["mode"] | null;
  report: MergedReport | null;
  applicable: boolean;
  updating: boolean;
  stale: boolean;
  error: string;
}

const DEBOUNCE_MS = 3000;
const POLL_MS = 10000;
const initial: CombinedReportState = { apartmentId: null, mode: null, report: null, applicable: false, updating: false, stale: false, error: "" };
let state = initial;
const listeners = new Set<() => void>();

function set(patch: Partial<CombinedReportState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function useCombinedReport(): CombinedReportState {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => state, () => initial);
}

export function publishCombinedReport(report: MergedReport) {
  set({ report: normalizeStoredReport(report), stale: false, updating: false, error: "" });
}

/** Mounted once in the app shell: keeps the combined Move-In report in sync with both parties' evidence. */
export function useCombinedReportController(apartmentId: string | null) {
  useEffect(() => {
    if (!apartmentId) { set(initial); return; }
    let active = true;
    let timer: number | null = null;
    let running = false;
    let lastAttempt = "";
    if (state.apartmentId !== apartmentId) set({ ...initial, apartmentId });

    async function runMerge(signature: string) {
      if (running || !active) return;
      running = true;
      lastAttempt = signature;
      set({ updating: true, error: "" });
      try {
        const res = await fetch("/api/ai/merge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ apartmentId }) });
        const data = (await res.json()) as MergedReport & { error?: string };
        if (!res.ok) throw new Error(data.error ?? "Could not update the combined report.");
        if (active) publishCombinedReport(data);
      } catch (e) {
        if (active) set({ updating: false, error: e instanceof Error ? e.message : "Could not update the combined report." });
      } finally {
        running = false;
      }
    }

    async function check(immediate = false) {
      try {
        const apt = await getApartment(apartmentId as string);
        if (!active) return;
        const applicable = apt.mode === "shared" && Boolean(apt.moveInLockedAt) && !apt.tenantConfirmedAt;
        if (!applicable) { set({ mode: apt.mode, applicable: false, report: null, stale: false }); return; }
        const [landlord, tenant] = await Promise.all([getEntries(apt.id, "move_in", "landlord"), getEntries(apt.id, "move_in", "tenant")]);
        if (!active) return;
        const report = normalizeStoredReport(apt.mergedReport);
        const hasTenantEvidence = tenant.some(isDocumented);
        const signature = await handoverSignature(landlord, tenant);
        const stale = hasTenantEvidence && report?.sourceSignature !== signature;
        set({ mode: apt.mode, applicable: true, report: state.updating ? state.report : report, stale });
        if (stale && signature !== lastAttempt) {
          if (timer) window.clearTimeout(timer);
          timer = window.setTimeout(() => void runMerge(signature), immediate ? 0 : DEBOUNCE_MS);
        }
      } catch {
        return;
      }
    }

    void check(true);
    const poll = window.setInterval(() => void check(), POLL_MS);
    const off = onHandoverChanged(apartmentId, () => { set({ stale: true }); void check(); });
    return () => {
      active = false;
      off();
      window.clearInterval(poll);
      if (timer) window.clearTimeout(timer);
    };
  }, [apartmentId]);
}
