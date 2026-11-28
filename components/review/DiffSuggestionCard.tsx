"use client";

import type { Classification } from "@/types/mietproof";

export const classificationLabels: Record<Classification, string> = {
  PRE_EXISTING: "Pre-existing (bereits vorhanden)",
  NORMAL_WEAR: "Normal wear (gewöhnliche Abnützung)",
  NEW_DAMAGE: "New damage (neuer Schaden)",
  NO_MOVE_IN_BASELINE: "No Move-In baseline (not valid as evidence)",
};

const order: Classification[] = ["PRE_EXISTING", "NORMAL_WEAR", "NEW_DAMAGE", "NO_MOVE_IN_BASELINE"];

export function nextClassification(value: Classification): Classification {
  return order[(order.indexOf(value) + 1) % order.length];
}

interface DiffSuggestionCardProps {
  classification: Classification;
  description: string;
  reasoning: string;
  confidence?: string;
  additionalPhotoRequest?: string | null;
  debugError?: string;
  confirmed: boolean;
  readOnly: boolean;
  onAccept: () => void;
  onChange: () => void;
}

export function DiffSuggestionCard({ classification, description, reasoning, confidence, additionalPhotoRequest, debugError, confirmed, readOnly, onAccept, onChange }: DiffSuggestionCardProps) {
  return (
    <div className={`suggestion ${classification === "NEW_DAMAGE" ? "suggestion-damage" : ""}`}>
      <p className="suggestion-label">{confirmed ? "Confirmed" : "AI suggestion"}{confidence && !confirmed ? ` · confidence ${confidence}` : ""}</p>
      <strong>{classificationLabels[classification]}</strong>
      {description && <p>{description}</p>}
      {reasoning && !confirmed && <p className="subtle">{reasoning}</p>}
      {debugError && <p className="ai-debug-error subtle">{debugError}</p>}
      {additionalPhotoRequest && !confirmed && <p className="photo-request">📷 AI needs another photo: {additionalPhotoRequest}</p>}
      {!readOnly && (
        <div className="choice-row">
          <button className="primary-button" type="button" disabled={confirmed} onClick={onAccept}>{confirmed ? "Accepted ✓" : "Accept"}</button>
          <button className="secondary-button" type="button" onClick={onChange}>Change</button>
        </div>
      )}
    </div>
  );
}
