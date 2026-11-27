import { Suspense } from "react";
import { SettlementScreen } from "@/components/settlement/SettlementScreen";

export default function SettlementPage() {
  return <Suspense fallback={<main className="page-shell"><p>Loading settlement…</p></main>}><SettlementScreen /></Suspense>;
}
