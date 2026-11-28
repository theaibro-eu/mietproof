"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useParams } from "next/navigation";
import { LetterPreview } from "@/components/settlement/LetterPreview";
import { SavingsSummary } from "@/components/settlement/SavingsSummary";
import { ZeitwertRow } from "@/components/settlement/ZeitwertRow";
import { austrianLifespans } from "@/data/austrianLifespans";
import { getApartment } from "@/lib/db/apartments";
import { getEntries, updateSettlementFields } from "@/lib/db/inspections";
import { buildLetter } from "@/lib/engine/letterBody";
import { computeLines, totals as sumTotals } from "@/lib/engine/zeitwert";
import { primaryAuthor } from "@/lib/engine/roles";
import { legalText } from "@/data/legalText";
import { getRole, subscribeSession } from "@/lib/session/role";
import { getRooms, itemLabel } from "@/lib/engine/propertyLayout";
import type { Apartment, ClaimResponse, ClaimSnapshot, Entry, Role, ZeitwertLine } from "@/types/mietproof";

const eur = (n: number) => new Intl.NumberFormat("de-AT", { style: "currency", currency: "EUR" }).format(n);

export function SettlementScreen() {
  const { id } = useParams<{ id: string }>();
  const [apartment, setApartment] = useState<Apartment | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [moveIn, setMoveIn] = useState<Entry[]>([]);
  const [customYears, setCustomYears] = useState<Record<string, string>>({});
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
      const by = primaryAuthor(a);
      const [out, inn] = await Promise.all([getEntries(id, "move_out", by), getEntries(id, "move_in", by)]);
      if (!active) return;
      setApartment(a);
      setEntries(out);
      setMoveIn(inn);
      await loadClaims().catch(() => undefined);
    }).catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Could not load settlement."); });
    return () => { active = false; };
  }, [id, loadClaims]);

  const damage = entries.filter((e) => e.confirmed && e.classification === "NEW_DAMAGE");
  const rooms = useMemo(() => (apartment ? getRooms(apartment) : []), [apartment]);
  const labelFor = useCallback((e: Entry) => {
    const room = rooms.find((r) => r.slug === e.room)?.name ?? e.room;
    const item = itemLabel(rooms, e.room, e.itemKey);
    const what = e.aiDescription ? e.aiDescription.split(/[.;]/)[0] : null;
    return `${room}${item && item !== room ? ` · ${item}` : ""}${what ? `: ${what}` : ""}`;
  }, [rooms]);

  const draftLines = useMemo<ZeitwertLine[]>(() => damage.flatMap((entry) => {
    const base = austrianLifespans.find((l) => l.key === entry.lifespanKey);
    if (!base) return [];
    const years = base.years ?? Number(customYears[entry.id] || NaN);
    if (!Number.isFinite(years) || years <= 0) return [];
    try { return computeLines([entry], [{ ...base, years }], { [entry.itemKey]: labelFor(entry) }); } catch { return []; }
  }), [damage, customYears, labelFor]);

  const latest = claims.at(-1) ?? null;
  const previous = claims.length > 1 ? claims[claims.length - 2] : null;
  const shownLines = isLandlord ? draftLines : latest?.lines ?? [];
  const totals = isLandlord ? sumTotals(draftLines) : latest?.totals ?? sumTotals([]);

  function update(entry: Entry, patch: Partial<Pick<Entry, "repairQuoteEur" | "itemAgeYears" | "lifespanKey">>) {
    if (!isLandlord) return;
    setEntries((all) => all.map((e) => (e.id === entry.id ? { ...e, ...patch } : e)));
    const prev = timers.current.get(entry.id);
    if (prev) window.clearTimeout(prev);
    timers.current.set(entry.id, window.setTimeout(() => {
      void updateSettlementFields(entry.id, patch).catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not save."));
    }, 600));
  }
  const num = (raw: string) => (raw === "" ? null : Math.max(0, Number(raw)));

  const deadline = apartment?.moveOutLockedAt
    ? (() => { const d = new Date(apartment.moveOutLockedAt); d.setFullYear(d.getFullYear() + 1); return d.toLocaleDateString("de-AT"); })()
    : null;

  async function sendClaim() {
    setBusy(true);
    setError("");
    try {
      const lines = damage.map((e) => {
        const base = austrianLifespans.find((l) => l.key === e.lifespanKey);
        return {
          entryId: e.id, label: labelFor(e), quoteEur: e.repairQuoteEur ?? NaN, ageYears: e.itemAgeYears ?? NaN,
          lifespanKey: e.lifespanKey ?? "", customLifespanYears: base?.years === null ? Number(customYears[e.id] || 0) || null : null,
        };
      });
      if (lines.some((l) => !Number.isFinite(l.quoteEur) || !Number.isFinite(l.ageYears) || !l.lifespanKey)) throw new Error("Enter quote, item age and lifespan for every damage before sending.");
      const res = await fetch(`/api/claims/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lines }) });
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
      const parties = { tenantName: apartment.tenantLabel, landlordName: apartment.landlordName };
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
      <h1 className="page-title">{isLandlord ? "Prepare claim" : "Review the claim"}</h1>
      <p className="subtle">Tenant: {apartment.tenantLabel ?? "—"} · Landlord: {apartment.landlordName ?? "—"}</p>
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
          {damage.length === 0 && <p className="notice notice-success">No new damage confirmed. Normal wear (gewöhnliche Abnützung) costs €0.</p>}
          {damage.map((entry) => (
            <ZeitwertRow
              key={entry.id}
              entry={entry}
              label={labelFor(entry)}
              beforeUrl={moveIn.find((m) => m.room === entry.room && m.itemKey === entry.itemKey)?.photoUrls[0] ?? moveIn.find((m) => m.room === entry.room)?.photoUrls[0] ?? null}
              customYears={customYears[entry.id] ?? ""}
              line={draftLines.find((l) => l.entryId === entry.id) ?? null}
              fairRange={null}
              readOnly={false}
              onQuote={(v) => update(entry, { repairQuoteEur: num(v) })}
              onAge={(v) => update(entry, { itemAgeYears: num(v) })}
              onLifespanKey={(key) => update(entry, { lifespanKey: key })}
              onCustomYears={(v) => setCustomYears((s) => ({ ...s, [entry.id]: v }))}
            />
          ))}
          {damage.length > 0 && <button className="primary-button full-width" type="button" disabled={busy} onClick={() => void sendClaim()}>{busy ? "Sending…" : latest ? `Send updated claim (v${latest.version + 1})` : "Send claim to tenant"}</button>}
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
      {shownLines.length === 0 && !latest && !isLandlord ? null : null}
      <a className="secondary-button full-width create-letter" href={`/apartment/${id}/report`}>Go to report</a>
    </main>
  );
}
