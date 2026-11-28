"use client";

import dynamic from "next/dynamic";
import type { PdfScope } from "@/lib/pdf/images";

const PdfDownloadButton = dynamic(() => import("./PdfDownloadButton"), {
  ssr: false,
  loading: () => <button className="secondary-button" type="button" disabled>Preparing PDF…</button>,
});

/** "Download Full PDF" for a screen; scope decides which sections the PDF contains. */
export function PdfDownloadLoader({ apartmentId, scope = "full", compact = false }: { apartmentId: string; scope?: PdfScope; compact?: boolean }) {
  return <PdfDownloadButton apartmentId={apartmentId} scope={scope} compact={compact} />;
}
