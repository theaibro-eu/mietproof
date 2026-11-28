"use client";

import { useState } from "react";
import { pdf } from "@react-pdf/renderer";
import { HandoverReportDoc } from "@/components/pdf/HandoverReportDoc";
import { saveFinalPdfHash } from "@/lib/db/apartments";
import { sha256Hex } from "@/lib/engine/hash";
import { prefetchPdfImages, type PdfScope } from "@/lib/pdf/images";
import { getRole } from "@/lib/session/role";
import type { ReportPayload } from "@/types/mietproof";

const FILE_PART: Record<PdfScope, string> = { move_in: "move-in", shared: "shared-move-in", move_out: "move-out", full: "handover" };

export default function PdfDownloadButton({ apartmentId, scope = "full", compact = false }: { apartmentId: string; scope?: PdfScope; compact?: boolean }) {
  const [busy, setBusy] = useState("");
  const [hash, setHash] = useState("");
  const [error, setError] = useState("");

  async function download() {
    setBusy("Loading report…");
    setError("");
    try {
      const res = await fetch(`/api/report/${apartmentId}`, { cache: "no-store" });
      const payload = (await res.json()) as ReportPayload & { error?: string };
      if (!res.ok) throw new Error(payload.error ?? "Could not load the report.");
      const images = await prefetchPdfImages(payload, scope, (done, total) => setBusy(`Preparing images ${done}/${total}…`));
      setBusy("Creating PDF…");
      const blob = await pdf(<HandoverReportDoc data={payload} role={getRole()} scope={scope} images={images} />).toBlob();
      const digest = await sha256Hex(await blob.arrayBuffer());
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `mietproof-${FILE_PART[scope]}-${apartmentId.slice(0, 8)}.pdf`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setHash(digest);
      if (scope === "full") await saveFinalPdfHash(apartmentId, digest).catch(() => undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the PDF.");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className={compact ? "pdf-header-action" : undefined}>
      <button className={compact ? "secondary-button" : "primary-button full-width"} type="button" disabled={Boolean(busy)} onClick={() => void download()} aria-live="polite">
        {busy || "⇩ Download Full PDF"}
      </button>
      {error && <p className="notice notice-warning" role="alert">{error}</p>}
      {hash && !compact && (
        <section className="hash-panel">
          <h2>PDF fingerprint (SHA-256)</h2>
          <code>{hash}</code>
        </section>
      )}
      {hash && compact && <p className="subtle pdf-hash">PDF SHA-256 <code>{hash.slice(0, 16)}…</code></p>}
    </div>
  );
}
