"use client";

import { DiffSuggestionCard } from "@/components/review/DiffSuggestionCard";
import type { PendingFinding } from "@/lib/session/pendingSuggestions";

export function FindingSuggestionList({ findings, readOnly, onAccept, onChange, onFocus }: {
  findings: PendingFinding[];
  readOnly: boolean;
  onAccept: (finding: PendingFinding) => void;
  onChange: (finding: PendingFinding) => void;
  onFocus: (id: string) => void;
}) {
  return (
    <div className="finding-suggestions">
      {findings.map((finding) => (
        <article className="finding-suggestion" key={finding.id} onMouseEnter={() => onFocus(finding.id)}>
          <p className="finding-meta">{finding.category.replaceAll("_", " ")} · {finding.surface.replaceAll("_", " ")}</p>
          <DiffSuggestionCard classification={finding.classification} description={finding.neutralDescription} reasoning={finding.reasoning}
            confidence={finding.confidence} confirmed={finding.confirmed} readOnly={readOnly}
            onAccept={() => onAccept(finding)} onChange={() => onChange(finding)} />
        </article>
      ))}
    </div>
  );
}