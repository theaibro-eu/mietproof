import { Suspense } from "react";
import { SharedWorkspace } from "@/components/apartment/SharedWorkspace";

export default function SharedPage() {
  return <Suspense fallback={<main className="page-shell"><p className="subtle">Loading…</p></main>}><SharedWorkspace /></Suspense>;
}
