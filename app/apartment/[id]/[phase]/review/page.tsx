import { Suspense } from "react";
import { ReviewScreen } from "@/components/review/ReviewScreen";

export default function ReviewPage() {
  return <Suspense fallback={<main className="page-shell"><p>Loading review…</p></main>}><ReviewScreen /></Suspense>;
}