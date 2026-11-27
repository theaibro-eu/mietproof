import { Suspense } from "react";
import { PropertySetup } from "@/components/setup/PropertySetup";

export default function SetupPage() {
  return <Suspense fallback={<main className="page-shell"><p>Loading…</p></main>}><PropertySetup /></Suspense>;
}
