"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useParams } from "next/navigation";
import { LetterPreview } from "@/components/settlement/LetterPreview";
import { SavingsSummary } from "@/components/settlement/SavingsSummary";
import { ZeitwertRow } from "@/components/settlement/ZeitwertRow";
import { PdfDownloadLoader } from "@/components/pdf/PdfDownloadLoader";
import { AI_DISCLAIMER, computeBreakdown, type BreakdownPatch } from "@/components/review/RepairBreakdown";
import { getApartment } from "@/lib/db/apartments";
import { getEntries } from "@/lib/db/inspections";
import { getFindingsForEntries, updateFinding } from "@/lib/db/findings";
import { breakdownToLine, rangeText, remainingDeposit, totalDeduction } from "@/lib/costing";
import { toFindingPatch } from "@/lib/media/persistFinding";
import { buildLetter } from "@/lib/engine/letterBody";
import { totals as sumTotals } from "@/lib/engine/zeitwert";
import { legalText } from "@/data/legalText";
import { getRole, subscribeSession } from "@/lib/session/role";
import { getRooms } from "@/lib/engine/propertyLayout";
import type { Apartment, ClaimResponse, ClaimSnapshot, DamageFinding, Entry, Role, ZeitwertLine } from "@/types/mietproof";

const eur = (n: number) => new Intl.NumberFormat("de-AT", { style: "currency", currency: "EUR" }).format(n);

export function SettlementScreen() {
  const { id } = useParams<{ id: string }>();
  const [apartment, setApartment] = useState<Apartment | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [moveIn, setMoveIn] = useState<Entry[]>([]);
  const [findings, setFindings] = useState<DamageFinding[]>([]);
  const role = useSyncExternalStore(subscribeSession, getRole, () => "tenant" as Role);
  const [claims, setClaims] = useState<ClaimSnapshot[]>([]);
  const [responses, setResponses] = useState<ClaimResponse[]>([]);
  const [letter, setLetter] = useState<{ de: string; en: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [disputeDraft, setDisputeDraft] = useState<Record<string, { comment: string; counter: string }>>({});
  const timers = useRef(new Map<string, number>());
  const isLandlord = role === "landlord" && apartment?.mode !== "independent";

  const loadClaims = useCallback(async () => {
    const res = await fetch(`/api/claims/${id}`, { cache: "no-store" });
    const json = await res.json() as { claims?: ClaimSnapshot[]; responses?: ClaimResponse[]; error?: string };
    if (!res.ok) throw new Error(json.error ?? "Could not load claims.");
    setClaims(json.claims ?? []);
    setResponses(json.responses ?? []);
  }, [id]);

  useEffect(() => {
    let active = true;
    void getApartment(id).then(async (a) => {
      const [outL, outT, inL, inT] = await Promise.all([
        getEntries(id, "move_out", "landlord"), getEntries(id, "move_out", "tenant"),
        getEntries(id, "move_in", "landlord"), getEntries(id, "move_in", "tenant"),
      ]);
      const out = [...outL, ...outT];
      const found = await getFindingsForEntries(out.map((e) => e.id));
      if (!active) return;
      setApartment(a);
      setEntries(out);
      setMoveIn([...inL, ...inT]);
      setFindings(found);
      await loadClaims().catch(() => undefined);
    }).catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Could not load settlement."); });
    return () => { active = false; };
  }, [id, loadClaims]);

  const confirmedAll = findings.filter((f) => f.confirmed && !f.rejected);
  const damages = confirmedAll.filter((f) => f.classification === "NEW_DAMAGE");
  const rooms = useMemo(() => (apartment ? getRooms(apartment) : []), [apartment]);
  const entryOf = useCallback((f: DamageFinding) => entries.find((e) => e.id === f.entryId), [entries]);
  const labelFor = useCallback((f: DamageFinding) => {
    const entry = entryOf(f);
    const room = rooms.find((r) => r.slug === entry?.room)?.name ?? entry?.room ?? "Room";
    return `${room}: ${f.damageLabel ?? f.neutralDescription}${f.locationDescription ? ` (${f.locationDescription})` : ""}`;
  }, [rooms, entryOf]);
  const beforeFor = (f: DamageFinding) => {
    const entry = entryOf(f);
    return moveIn.find((m) => m.room === entry?.room && m.itemKey === entry?.itemKey && m.photoUrls.length > 0)?.photoUrls[0]
      ?? moveIn.find((m) => m.room === entry?.room && m.itemKey === "overview" && m.photoUrls.length > 0)?.photoUrls[0] ?? null;
  };

  const itemYears = apartment?.propertyDetails.itemYears;
  const breakdowns = useMemo(() => new Map(confirmedAll.map((f) => [f.id, computeBreakdown(f, itemYears)])), [confirmedAll, itemYears]);
  const draftLines = useMemo<ZeitwertLine[]>(() => damages.flatMap((f) => {
    const b = breakdowns.get(f.id);
    const line = b ? breakdownToLine(f.id, labelFor(f), b) : null;
    return line ? [line] : [];
  }), [damages, breakdowns, labelFor]);
  const deductionTotal = totalDeduction(confirmedAll.flatMap((f) => { const b = breakdowns.get(f.id); return b ? [{ confirmed: true, deduction: b.deduction }] : []; }));
  const deposit = apartment?.propertyDetails.depositEur ?? null;
  const remaining = remainingDeposit(deposit, deductionTotal);

  const latest = claims.at(-1) ?? null;
  const previous = claims.length > 1 ? claims[claims.length - 2] : null;
  const totals = isLandlord ? sumTotals(draftLines) : latest?.totals ?? sumTotals([]);

  function update(finding: DamageFinding, patch: BreakdownPatch) {
    if (!isLandlord) return;
    setFindings((all) => all.map((f) => (f.id === finding.id ? { ...f, ...patch } : f)));
    const prev = timers.current.get(finding.id);
    if (prev) window.clearTimeout(prev);
    timers.current.set(finding.id, window.setTimeout(() => {
      void updateFinding(finding.id, toFindingPatch(patch)).catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not save."));
    }, 600));
  }

  const deadline = apartment?.moveOutLockedAt
    ? (() => { const d = new Date(apartment.moveOutLockedAt); d.setFullYear(d.getFullYear() + 1); return d.toLocaleDateString("de-AT"); })()
    : null;

  async function sendClaim() {
    setBusy(true);
    setError("");
    try {
      const missing = damages.filter((f) => !draftLines.some((l) => l.entryId === f.id));
      if (missing.length) throw new Error(`Enter a quote, the item age and the lifespan for: ${missing.map(labelFor).join("; ")}.`);
      for (const timer of timers.current.values()) window.clearTimeout(timer);
      await Promise.all(damages.map((f) => updateFinding(f.id, toFindingPatch({ quoteEur: f.quoteEur, ageYears: breakdowns.get(f.id)?.ageYears ?? f.ageYears, lifespanKey: f.lifespanKey ?? breakdowns.get(f.id)?.lifespan?.key ?? null, customLifespanYears: f.customLifespanYears }))));
      const res = await fetch(`/api/claims/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ findingIds: damages.map((f) => f.id) }) });
      const json = await res.json() as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Could not send the claim.");
      await loadClaims();
      setLetter(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send the claim.");
    } finally {
      setBusy(false);
    }
  }

  async function respond(lineKey: string, response: "accepted" | "disputed") {
    if (!latest) return;
    const draft = disputeDraft[lineKey] ?? { comment: "", counter: "" };
    if (response === "disputed" && !draft.comment.trim()) { setError("Add a short comment explaining the dispute."); return; }
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/claims/${id}`, {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ claimId: latest.id, lineKey, response, comment: response === "disputed" ? draft.comment : null, counterAmountEur: response === "disputed" && draft.counter ? Number(draft.counter) : null }),
      });
      const json = await res.json() as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Could not save your response.");
      await loadClaims();
      setLetter(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save your response.");
    } finally {
      setBusy(false);
    }
  }

  async function createLetter() {
    if (!apartment || !latest) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/ai/letter", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role, apartmentLabel: apartment.label }) });
      const prose = (await res.json()) as { de: { intro: string; closing: string }; en: { intro: string; closing: string }; error?: string };
      if (!res.ok) throw new Error(prose.error ?? "Could not create the letter.");
      const own = responses.filter((r) => r.claimId === latest.id);
      const parties = { tenantName: apartment.tenantLabel };
      const disputes = role === "tenant" ? own.filter((r) => r.response === "disputed").map((r) => ({ line: latest.lines.find((l) => l.entryId === r.lineKey), r })) : [];
      const extra = (lang: "de" | "en") => disputes.length === 0 ? "" : [
        "", lang === "de" ? "Bestrittene Positionen:" : "Disputed items:",
        ...disputes.map(({ line, r }) => `- ${line?.label ?? r.lineKey}: ${r.comment ?? ""}${r.counterAmountEur != null ? ` (${lang === "de" ? "Gegenangebot" : "counter-offer"} ${eur(r.counterAmountEur)})` : ""}`),
      ].join("\n");
      const header = (lang: "de" | "en") => role === "tenant"
        ? (lang === "de" ? `Antwort auf Forderung v${latest.version} vom ${new Date(latest.sentAt).toLocaleDateString("de-AT")}` : `Response to claim v${latest.version} of ${new Date(latest.sentAt).toLocaleDateString("en-GB")}`)
        : (lang === "de" ? `Forderung v${latest.version}` : `Claim v${latest.version}`);
      setLetter({
        de: `${header("de")}\n\n${buildLetter("de", role, apartment.label, prose.de, latest.lines, latest.totals, deadline, parties)}${extra("de")}\n\nSHA-256: ${latest.hash}`,
        en: `${header("en")}\n\n${buildLetter("en", role, apartment.label, prose.en, latest.lines, latest.totals, deadline, parties)}${extra("en")}\n\nSHA-256: ${latest.hash}`,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the letter.");
    } finally {
      setBusy(false);
    }
  }

  if (error && !apartment) return <main className="page-shell"><p className="notice notice-warning">{error}</p></main>;
  if (!apartment) return <main className="page-shell"><p>Loading settlement…</p></main>;
  if (!apartment.moveOutLockedAt) return <main className="page-shell"><p className="notice notice-warning">Sign Move-Out before the settlement.</p><a className="text-link" href={`/apartment/${id}`}>Back to overview</a></main>;

  return (
    <main className="page-shell wizard-shell">
      <p className="section-kicker">SETTLEMENT · {isLandlord ? "LANDLORD" : "TENANT"}</p>
      <div className="page-header-row">
        <h1 className="page-title">{isLandlord ? "Prepare claim" : "Review the claim"}</h1>
        <PdfDownloadLoader apartmentId={id} scope="full" compact />
      </div>
      <p className="subtle">Tenant: {apartment.tenantLabel ?? "—"} · Landlord</p>
      <p className="subtle">MietProof applies depreciation (Zeitwert): an item that has used part of its lifespan is only worth the remaining part. All amounts are entered by the landlord and calculated by code, never by AI.</p>
      {latest && <p className="notice">Claim v{latest.version} sent {new Date(latest.sentAt).toLocaleString("de-AT")}{previous ? ` · Changed on ${new Date(latest.sentAt).toLocaleDateString("de-AT")}` : ""}</p>}
      <SavingsSummary role={role} totals={totals} />
      <details className="details-toggle">
        <summary>Legal details</summary>
        {deadline && <p>Landlord must claim in court by <strong>{deadline}</strong> (§ 1111 ABGB).</p>}
        <p className="subtle">{legalText.en.abgb1109}</p>
        <p className="subtle">{legalText.en.zeitwert}</p>
        <p className="subtle">{legalText.en.mrg16b}</p>
        <p className="subtle">{legalText.en.disclaimer}</p>
      </details>

      {isLandlord ? (
        <div className="item-list">
          {confirmedAll.length === 0 && <p className="notice notice-success">No confirmed damage. Only damages confirmed in Move-Out appear here. Normal wear (gewöhnliche Abnützung) costs €0.</p>}
          {confirmedAll.map((finding, index) => {
            const entry = entryOf(finding);
            const breakdown = breakdowns.get(finding.id);
            if (!breakdown) return null;
            return (
              <ZeitwertRow
                key={finding.id}
                finding={finding}
                number={index + 1}
                label={labelFor(finding)}
                beforeUrl={beforeFor(finding)}
                afterUrl={entry?.photoUrls.at(-1) ?? null}
                beforeDate={apartment.moveInLockedAt}
                afterDate={entry?.updatedAt}
                breakdown={breakdown}
                readOnly={false}
                onChange={(patch) => update(finding, patch)}
              />
            );
          })}
          {confirmedAll.length > 0 && (
            <section className="deduction-total" aria-label="Deposit deduction total">
              <p>Total deposit deduction (confirmed damages only): <strong>{rangeText(deductionTotal)}</strong> · fair maximum <strong>{`€${deductionTotal[1]}`}</strong></p>
              {deposit !== null
                ? <p>Deposit {`€${deposit}`} → to return to the tenant: <strong>{remaining ? rangeText(remaining) : "—"}</strong></p>
                : <p className="subtle">Enter the deposit (Kaution) in Property setup to see the amount to return. <a className="text-link" href={`/apartment/${id}/setup?step=unit`}>Property setup</a></p>}
              <p className="ai-disclaimer">{AI_DISCLAIMER}</p>
            </section>
          )}
          {damages.length > 0 && <button className="primary-button full-width" type="button" disabled={busy} onClick={() => void sendClaim()}>{busy ? "Sending…" : latest ? `Send updated claim (v${latest.version + 1})` : "Send claim to tenant"}</button>}
        </div>
      ) : (
        <div className="item-list">
          {!latest && <p className="notice">Your landlord has not sent a claim yet.</p>}
          {latest?.lines.map((line) => {
            const old = previous?.lines.find((l) => l.entryId === line.entryId);
            const changed = old && (old.quoteEur !== line.quoteEur || old.ageYears !== line.ageYears || old.lifespanYears !== line.lifespanYears);
            const mine = responses.find((r) => r.claimId === latest.id && r.lineKey === line.entryId);
            const draft = disputeDraft[line.entryId] ?? { comment: "", counter: "" };
            return (
              <article key={line.entryId} className="item-card">
                <h2>{line.label}</h2>
                {line.box && line.sourcePhotoUrl && (
                  <div className="claim-evidence">
                    <div className="pair-image">
                      <img src={line.sourcePhotoUrl} alt={`Move-Out photo: ${line.label}`} />
                      <span className="finding-box is-active" style={{ top: `${line.box[0] / 10}%`, left: `${line.box[1] / 10}%`, width: `${(line.box[3] - line.box[1]) / 10}%`, height: `${(line.box[2] - line.box[0]) / 10}%` }} />
                    </div>
                    {line.cropUrl && <figure className="damage-crop"><img src={line.cropUrl} alt={`Close-up: ${line.label}`} /><figcaption>Crop</figcaption></figure>}
                  </div>
                )}
                {line.costSourceDetail && <p className="subtle">Cost source: {line.costSourceDetail}</p>}
                <p>Claimed: {changed && <s className="subtle">{eur(old.quoteEur)}</s>} <strong>{eur(line.quoteEur)}</strong> · Age {line.ageYears} of {line.lifespanYears} years</p>
                <p>Maximum fair: <strong>{eur(line.maxFairEur)}</strong> <span className="subtle">({line.sourceName})</span></p>
                {mine && <p className="notice">{mine.response === "accepted" ? "You accepted this line." : `You disputed this line${mine.counterAmountEur != null ? ` (counter-offer ${eur(mine.counterAmountEur)})` : ""}.`}</p>}
                <div className="form-stack">
                  <label>Comment (for a dispute)<textarea maxLength={2000} value={draft.comment} onChange={(e) => setDisputeDraft((s) => ({ ...s, [line.entryId]: { ...draft, comment: e.target.value } }))} /></label>
                  <label>Counter-amount € (optional)<input type="number" min="0" step="0.01" value={draft.counter} onChange={(e) => setDisputeDraft((s) => ({ ...s, [line.entryId]: { ...draft, counter: e.target.value } }))} /></label>
                  <div className="dialog-actions">
                    <button className="secondary-button" type="button" disabled={busy} onClick={() => void respond(line.entryId, "disputed")}>Dispute</button>
                    <button className="primary-button" type="button" disabled={busy} onClick={() => void respond(line.entryId, "accepted")}>Accept</button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {error && <p className="notice notice-warning" role="alert">{error}</p>}
      {latest && <button className="secondary-button full-width create-letter" type="button" disabled={busy} onClick={() => void createLetter()}>{busy ? "Writing…" : isLandlord ? "Create claim letter" : "Create response letter"}</button>}
      {letter && <LetterPreview de={letter.de} en={letter.en} />}
      <a className="secondary-button full-width create-letter" href={`/apartment/${id}/report`}>Go to report</a>
    </main>
  );
}
