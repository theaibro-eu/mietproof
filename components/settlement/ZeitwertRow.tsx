"use client";

import { BeforeAfterPair } from "@/components/media/BeforeAfterPair";
import { classificationLabels } from "@/components/review/DiffSuggestionCard";
import { deductionBadge, RepairBreakdown, type BreakdownPatch } from "@/components/review/RepairBreakdown";
import type { Breakdown } from "@/lib/costing";
import type { DamageFinding } from "@/types/mietproof";

const CLASS_TONE = { NEW_DAMAGE: "cls-new", NORMAL_WEAR: "cls-wear", PRE_EXISTING: "cls-pre", NO_MOVE_IN_BASELINE: "cls-nobase" } as const;

/** One settlement line per confirmed damage: evidence, classification, repair plan, cost source and Zeitwert maths. */
export function ZeitwertRow({ finding, number, label, beforeUrl, afterUrl, beforeDate, afterDate, breakdown, readOnly, onChange }: {
  finding: DamageFinding;
  number: number;
  label: string;
  beforeUrl: string | null;
  afterUrl: string | null;
  beforeDate?: string | null;
  afterDate?: string | null;
  breakdown: Breakdown;
  readOnly: boolean;
  onChange: (patch: BreakdownPatch) => void;
}) {
  return (
    <article className={`item-card zeitwert-row ${CLASS_TONE[finding.classification]}`}>
      <h2><span className="finding-number static">{number}</span> {label}</h2>
      <p className="deduction-badge">{classificationLabels[finding.classification]} · {deductionBadge(breakdown)}</p>
      <BeforeAfterPair label={label} beforeUrl={beforeUrl} afterUrl={finding.sourcePhotoUrl ?? afterUrl} beforeDate={beforeDate} afterDate={afterDate}
        findings={[{ id: finding.id, label, box: finding.box, sourcePhotoUrl: finding.sourcePhotoUrl ?? afterUrl }]} activeFindingId={finding.id} />
      {finding.cropUrl && <figure className="damage-crop settlement-crop"><img src={finding.cropUrl} alt={`Close-up: ${label}`} /><figcaption>Crop · confirmed by user</figcaption></figure>}
      <RepairBreakdown fields={finding} breakdown={breakdown} readOnly={readOnly} moveInPhotoUrl={beforeUrl} onChange={onChange} open />
    </article>
  );
}
