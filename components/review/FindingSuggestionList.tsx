"use client";

import { useEffect, useState } from "react";
import { classificationLabels } from "@/components/review/DiffSuggestionCard";
import { computeBreakdown, deductionBadge, RepairBreakdown, type BreakdownPatch } from "@/components/review/RepairBreakdown";
import { cropDamage } from "@/lib/media/crop";
import { NO_BASELINE_TEXT } from "@/lib/costing";
import type { PendingFinding } from "@/lib/session/pendingSuggestions";
import type { Classification, Severity } from "@/types/mietproof";

const CLASS_TONE: Record<Classification, string> = { NEW_DAMAGE: "cls-new", NORMAL_WEAR: "cls-wear", PRE_EXISTING: "cls-pre", NO_MOVE_IN_BASELINE: "cls-nobase" };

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

export function FindingSuggestionList({ findings, readOnly, activeId, fallbackPhotoUrl, moveInPhotoUrl, itemYears, onConfirm, onReject, onChangeClassification, onEdit, onFocus }: {
  findings: PendingFinding[];
  readOnly: boolean;
  activeId?: string | null;
  fallbackPhotoUrl: string | null;
  moveInPhotoUrl?: string | null;
  itemYears?: Record<string, number>;
  onConfirm: (finding: PendingFinding) => void;
  onReject: (finding: PendingFinding) => void;
  onChangeClassification: (finding: PendingFinding, classification: Classification) => void;
  onEdit: (finding: PendingFinding, patch: BreakdownPatch) => void;
  onFocus: (id: string) => void;
}) {
  return (
    <ol className="finding-suggestions">
      {findings.map((finding, index) => {
        const breakdown = computeBreakdown(finding, itemYears);
        return (
        <li className={`finding-suggestion ${CLASS_TONE[finding.classification]}${activeId === finding.id ? " is-active" : ""}${finding.rejected ? " is-rejected" : ""}`} key={finding.id}
          onMouseEnter={() => onFocus(finding.id)} onFocus={() => onFocus(finding.id)}>
          <span className="finding-number" aria-hidden="true">{index + 1}</span>
          <DamageCrop finding={finding} fallbackUrl={fallbackPhotoUrl} />
          <div className="finding-body">
            <p className="finding-meta">
              {finding.manual ? "Added manually" : `AI-detected${finding.confidenceScore != null ? ` · confidence ${Math.round(finding.confidenceScore * 100)}%` : ` · ${finding.confidence}`}`}
              {finding.severity ? ` · ${finding.severity}` : ""}
            </p>
            <h3>{finding.damageLabel ?? finding.category.replaceAll("_", " ").toLowerCase()}</h3>
            <p className="deduction-badge">{deductionBadge(breakdown)}</p>
            {finding.classification === "NO_MOVE_IN_BASELINE" && <p className="no-baseline-badge" role="note">⚠ {NO_BASELINE_TEXT}</p>}
            {finding.locationDescription && <p><strong>Location:</strong> {finding.locationDescription}</p>}
            <label className="classification-select">Classification
              <select className="select" value={finding.classification} disabled={readOnly} onChange={(e) => onChangeClassification(finding, e.target.value as Classification)}>
                {(Object.keys(classificationLabels) as Classification[]).map((c) => <option key={c} value={c}>{classificationLabels[c]}</option>)}
              </select>
            </label>
            {finding.reasoning && <p className="subtle">{finding.reasoning}</p>}
            {finding.rejected && <p className="subtle">Rejected – not used in the settlement.</p>}
            <RepairBreakdown fields={finding} breakdown={breakdown} readOnly={readOnly} moveInPhotoUrl={moveInPhotoUrl} onChange={(patch) => onEdit(finding, patch)} />
            {!readOnly && (
              <div className="choice-row">
                <button className="primary-button" type="button" disabled={finding.confirmed} onClick={() => onConfirm(finding)}>{finding.confirmed ? "Confirmed ✓" : "Confirm"}</button>
                <button className="text-button" type="button" disabled={finding.rejected} onClick={() => onReject(finding)}>{finding.rejected ? "Rejected" : "Reject"}</button>
              </div>
            )}
          </div>
        </li>
        );
      })}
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
