import { Suspense } from "react";
import { PhaseHub } from "@/components/apartment/PhaseHub";

export default function PhasePage() {
  return <Suspense fallback={<main className="page-shell"><p className="subtle">Loading…</p></main>}><PhaseHub /></Suspense>;
}
