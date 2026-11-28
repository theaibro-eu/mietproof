"use client";

import { useEffect, useState } from "react";
import { classificationLabels, nextClassification } from "@/components/review/DiffSuggestionCard";
import { cropDamage } from "@/lib/media/crop";
import type { PendingFinding } from "@/lib/session/pendingSuggestions";
import type { Classification, Severity } from "@/types/mietproof";

function DamageCrop({ finding, fallbackUrl }: { finding: PendingFinding; fallbackUrl: string | null }) {
  const source = finding.sourcePhotoUrl ?? fallbackUrl;
  const [url, setUrl] = useState<string | null>(finding.cropUrl ?? null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (finding.cropUrl || !source || finding.manual) return;
    let objectUrl: string | null = null;
    let active = true;
    void cropDamage(source, finding.box).then((crop) => {
      objectUrl = crop.objectUrl;
      if (active) setUrl(crop.objectUrl);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [finding.cropUrl, finding.box, finding.manual, source]);
  if (finding.manual) return null;
  return (
    <figure className="damage-crop">
      {url ? <img src={url} alt={`Close-up: ${finding.damageLabel ?? finding.category}`} /> : <div className="pair-empty">{failed ? "Crop unavailable" : "Cropping…"}</div>}
      <figcaption>{finding.confirmed ? "Confirmed by user" : "AI-detected, user must confirm"}</figcaption>
    </figure>
  );
}

export function FindingSuggestionList({ findings, readOnly, activeId, fallbackPhotoUrl, onConfirm, onReject, onChangeClassification, onFocus }: {
  findings: PendingFinding[];
  readOnly: boolean;
  activeId?: string | null;
  fallbackPhotoUrl: string | null;
  onConfirm: (finding: PendingFinding) => void;
  onReject: (finding: PendingFinding) => void;
  onChangeClassification: (finding: PendingFinding, classification: Classification) => void;
  onFocus: (id: string) => void;
}) {
  return (
    <ol className="finding-suggestions">
      {findings.map((finding, index) => (
        <li className={`finding-suggestion${activeId === finding.id ? " is-active" : ""}${finding.rejected ? " is-rejected" : ""}`} key={finding.id}
          onMouseEnter={() => onFocus(finding.id)} onFocus={() => onFocus(finding.id)}>
          <span className="finding-number" aria-hidden="true">{index + 1}</span>
          <DamageCrop finding={finding} fallbackUrl={fallbackPhotoUrl} />
          <div className="finding-body">
            <p className="finding-meta">
              {finding.manual ? "Added manually" : `AI-detected${finding.confidenceScore != null ? ` · confidence ${Math.round(finding.confidenceScore * 100)}%` : ` · ${finding.confidence}`}`}
              {finding.severity ? ` · ${finding.severity}` : ""}
            </p>
            <h3>{finding.damageLabel ?? finding.category.replaceAll("_", " ").toLowerCase()}</h3>
            {finding.locationDescription && <p><strong>Location:</strong> {finding.locationDescription}</p>}
            <p><strong>Classification:</strong> {classificationLabels[finding.classification]}</p>
            {finding.expertSuggestion && <p><strong>Expert suggestion:</strong> {finding.expertSuggestion}</p>}
            {finding.reasoning && !finding.confirmed && <p className="subtle">{finding.reasoning}</p>}
            {finding.rejected && <p className="subtle">Rejected – not used in the settlement.</p>}
            {!readOnly && (
              <div className="choice-row">
                <button className="primary-button" type="button" disabled={finding.confirmed} onClick={() => onConfirm(finding)}>{finding.confirmed ? "Confirmed ✓" : "Confirm"}</button>
                <button className="secondary-button" type="button" onClick={() => onChangeClassification(finding, nextClassification(finding.classification))}>Change classification</button>
                <button className="text-button" type="button" disabled={finding.rejected} onClick={() => onReject(finding)}>{finding.rejected ? "Rejected" : "Reject"}</button>
              </div>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function ManualDamageForm({ onAdd }: { onAdd: (input: { damageLabel: string; locationDescription: string; severity: Severity }) => void }) {
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState("");
  const [location, setLocation] = useState("");
  const [severity, setSeverity] = useState<Severity>("minor");
  if (!open) return <button className="secondary-button" type="button" onClick={() => setOpen(true)}>+ Add damage manually</button>;
  return (
    <form className="form-stack manual-damage" onSubmit={(e) => {
      e.preventDefault();
      if (!label.trim()) return;
      onAdd({ damageLabel: label.trim(), locationDescription: location.trim(), severity });
      setLabel(""); setLocation(""); setOpen(false);
    }}>
      <label>Damage<input required maxLength={120} placeholder="e.g. Hairline crack" value={label} onChange={(e) => setLabel(e.target.value)} /></label>
      <label>Location<input maxLength={200} placeholder="e.g. wall above the bedside table" value={location} onChange={(e) => setLocation(e.target.value)} /></label>
      <label>Severity
        <select value={severity} onChange={(e) => setSeverity(e.target.value as Severity)}>
          <option value="minor">Minor</option><option value="moderate">Moderate</option><option value="severe">Severe</option>
        </select>
      </label>
      <div className="dialog-actions">
        <button className="secondary-button" type="button" onClick={() => setOpen(false)}>Cancel</button>
        <button className="primary-button" type="submit">Add damage</button>
      </div>
    </form>
  );
}
