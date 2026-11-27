import { Suspense } from "react";
import { RoomWizard } from "@/components/wizard/RoomWizard";

export default function RoomPage() {
  return (
    <Suspense fallback={<main className="page-shell"><p>Loading inspection…</p></main>}>
      <RoomWizard />
    </Suspense>
  );
}