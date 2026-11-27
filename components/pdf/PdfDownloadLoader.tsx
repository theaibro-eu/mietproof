"use client";

import dynamic from "next/dynamic";

const PdfDownloadButton = dynamic(() => import("./PdfDownloadButton"), {
  ssr: false,
  loading: () => <button className="primary-button full-width" type="button" disabled>Preparing PDF…</button>,
});

export function PdfDownloadLoader({ apartmentId }: { apartmentId: string }) {
  return <PdfDownloadButton apartmentId={apartmentId} />;
}
