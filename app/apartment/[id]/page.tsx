import { Suspense } from "react";
import { ApartmentOverview } from "@/components/apartment/ApartmentOverview";

export default function ApartmentPage() {
  return <Suspense fallback={<main className="page-shell"><p>Loading apartment…</p></main>}><ApartmentOverview /></Suspense>;
}