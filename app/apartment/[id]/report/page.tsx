import { Suspense } from "react";
import { ReportScreen } from "@/components/pdf/ReportScreen";

export default function ReportPage() {
  return <Suspense fallback={<main className="page-shell"><p>Loading report…</p></main>}><ReportScreen /></Suspense>;
}
