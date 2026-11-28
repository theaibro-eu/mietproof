"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { PdfDownloadLoader } from "@/components/pdf/PdfDownloadLoader";
import { getApartment } from "@/lib/db/apartments";
import type { Apartment } from "@/types/mietproof";

export function ReportScreen() {
  const { id } = useParams<{ id: string }>();
  const [apartment, setApartment] = useState<Apartment | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    void getApartment(id).then(setApartment).catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not load."));
  }, [id]);

  if (error) return <main className="page-shell"><p className="notice notice-warning">{error}</p></main>;
  if (!apartment) return <main className="page-shell"><p>Loading report…</p></main>;

  return (
    <main className="page-shell review-shell">
      <a className="text-link back-link" href={`/apartment/${id}`}>← Apartment overview</a>
      <p className="section-kicker">HANDOVER PROTOCOL (ÜBERGABEPROTOKOLL)</p>
      <h1 className="page-title">Report</h1>
      <section className="hash-panel">
        <h2>{apartment.label}</h2>
        <p>{apartment.address ?? ""}</p>
        <p>Move-In hash</p>
        <code>{apartment.moveInHash ?? "Not locked yet"}</code>
        <p>Move-Out hash</p>
        <code>{apartment.moveOutHash ?? "Not signed yet"}</code>
        {apartment.finalPdfHash && <><p>Last PDF hash</p><code>{apartment.finalPdfHash}</code></>}
      </section>
      <p className="subtle">The PDF contains each confirmed damage with before/after photo, marked area and close-up, the cost source and depreciation calculation, the tenant’s response, the full evidence timeline with SHA-256 hashes, keys and signature lines.</p>
      <PdfDownloadLoader apartmentId={id} />
    </main>
  );
}
