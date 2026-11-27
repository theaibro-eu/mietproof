"use client";

import { useState } from "react";
import { pdf } from "@react-pdf/renderer";
import { HandoverReportDoc } from "@/components/pdf/HandoverReportDoc";
import { saveFinalPdfHash } from "@/lib/db/apartments";
import { sha256Hex } from "@/lib/engine/hash";
import { getRole } from "@/lib/session/role";
import type { ReportPayload } from "@/types/mietproof";

export default function PdfDownloadButton({ apartmentId }: { apartmentId: string }) {
  const [busy, setBusy] = useState(false);
  const [hash, setHash] = useState("");
  const [error, setError] = useState("");

  async function download() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/report/${apartmentId}`);
      const payload = (await res.json()) as ReportPayload & { error?: string };
      if (!res.ok) throw new Error(payload.error ?? "Could not load the report.");
      const blob = await pdf(<HandoverReportDoc data={payload} role={getRole()} />).toBlob();
      const digest = await sha256Hex(await blob.arrayBuffer());
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `mietproof-handover-${apartmentId.slice(0, 8)}.pdf`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setHash(digest);
      await saveFinalPdfHash(apartmentId, digest).catch(() => undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the PDF.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button className="primary-button full-width" type="button" disabled={busy} onClick={() => void download()}>{busy ? "Creating PDF…" : "Download PDF"}</button>
      {error && <p className="notice notice-warning" role="alert">{error}</p>}
      {hash && (
        <section className="hash-panel">
          <h2>PDF fingerprint (SHA-256)</h2>
          <code>{hash}</code>
        </section>
      )}
    </div>
  );
}
