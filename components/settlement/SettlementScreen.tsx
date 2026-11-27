"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useParams } from "next/navigation";
import { LetterPreview } from "@/components/settlement/LetterPreview";
import { SavingsSummary } from "@/components/settlement/SavingsSummary";
import { ZeitwertRow } from "@/components/settlement/ZeitwertRow";
import { austrianLifespans } from "@/data/austrianLifespans";
import { getApartment } from "@/lib/db/apartments";
import { getEntries, updateSettlementFields } from "@/lib/db/inspections";
import { buildLetter } from "@/lib/engine/letterBody";
import { computeLines, maxFairDeduction, totals as sumTotals } from "@/lib/engine/zeitwert";
import { primaryAuthor } from "@/lib/engine/roles";
import { legalText } from "@/data/legalText";
import { getRole, subscribeSession } from "@/lib/session/role";
import { getRooms, itemLabel } from "@/lib/engine/propertyLayout";
import type { Apartment, Entry, Role, ZeitwertLine } from "@/types/mietproof";

export function SettlementScreen() {
  const { id } = useParams<{ id: string }>();
  const [apartment, setApartment] = useState<Apartment | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [moveIn, setMoveIn] = useState<Entry[]>([]);
  const [customYears, setCustomYears] = useState<Record<string, string>>({});
  const role = useSyncExternalStore(subscribeSession, getRole, () => "tenant" as Role);
  const [letter, setLetter] = useState<{ de: string; en: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const timers = useRef(new Map<string, number>());

  useEffect(() => {
    let active = true;
    void getApartment(id).then(async (a) => {
      const by = primaryAuthor(a);
      const [out, inn] = await Promise.all([getEntries(id, "move_out", by), getEntries(id, "move_in", by)]);
      if (!active) return;
      // Prefill the demand with the middle of the AI estimate; the user can overwrite it.
      const prefilled = out.map((e) => {
        if (e.classification !== "NEW_DAMAGE" || e.repairQuoteEur !== null || e.aiCostMin === null || e.aiCostMax === null) return e;
        const mid = Math.round((Math.min(e.aiCostMin, e.aiCostMax) + Math.max(e.aiCostMin, e.aiCostMax)) / 2);
        void updateSettlementFields(e.id, { repairQuoteEur: mid }).catch(() => undefined);
        return { ...e, repairQuoteEur: mid };
      });
      setApartment(a);
      setEntries(prefilled);
      setMoveIn(inn);
    }).catch((e: unknown) => { if (active) setError(e instanceof Error ? e.message : "Could not load settlement."); });
    return () => { active = false; };
  }, [id]);

  const damage = entries.filter((e) => e.confirmed && e.classification === "NEW_DAMAGE");
  const rooms = useMemo(() => (apartment ? getRooms(apartment) : []), [apartment]);

  const lines = useMemo<ZeitwertLine[]>(() => damage.flatMap((entry) => {
    const base = austrianLifespans.find((l) => l.key === entry.lifespanKey);
    if (!base) return [];
    const years = base.years ?? Number(customYears[entry.id] || NaN);
    if (!Number.isFinite(years) || years <= 0) return [];
    try {
      return computeLines([entry], [{ ...base, years }], { [entry.itemKey]: itemLabel(rooms, entry.room, entry.itemKey) });
    } catch {
      return [];
    }
  }), [damage, customYears, rooms]);
  const totals = sumTotals(lines);

  const yearsFor = (entry: Entry): number | null => {
    const base = austrianLifespans.find((l) => l.key === entry.lifespanKey);
    const years = base ? base.years ?? Number(customYears[entry.id] || NaN) : NaN;
    return Number.isFinite(years) && years > 0 ? years : null;
  };
  const fairRange = (entry: Entry): [number, number] | null => {
    const years = yearsFor(entry);
    if (years === null || entry.itemAgeYears === null || entry.aiCostMin === null || entry.aiCostMax === null) return null;
    const lo = Math.min(entry.aiCostMin, entry.aiCostMax);
    const hi = Math.max(entry.aiCostMin, entry.aiCostMax);
    return [maxFairDeduction(lo, entry.itemAgeYears, years), maxFairDeduction(hi, entry.itemAgeYears, years)];
  };
  const estimated = damage.reduce<[number, number] | null>((acc, e) => (e.aiCostMin !== null && e.aiCostMax !== null
    ? [(acc?.[0] ?? 0) + Math.min(e.aiCostMin, e.aiCostMax), (acc?.[1] ?? 0) + Math.max(e.aiCostMin, e.aiCostMax)] : acc), null);
  const fairTotal = damage.reduce<[number, number] | null>((acc, e) => { const r = fairRange(e); return r ? [(acc?.[0] ?? 0) + r[0], (acc?.[1] ?? 0) + r[1]] : acc; }, null);
  const eur = (n: number) => new Intl.NumberFormat("de-AT", { style: "currency", currency: "EUR" }).format(n);

  function update(entry: Entry, patch: Partial<Pick<Entry, "repairQuoteEur" | "itemAgeYears" | "lifespanKey">>) {
    setEntries((all) => all.map((e) => (e.id === entry.id ? { ...e, ...patch } : e)));
    setLetter(null);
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

  async function createLetter() {
    if (!apartment) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/ai/letter", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role, apartmentLabel: apartment.label }) });
      const prose = (await res.json()) as { de: { intro: string; closing: string }; en: { intro: string; closing: string }; error?: string };
      if (!res.ok) throw new Error(prose.error ?? "Could not create the letter.");
      setLetter({
        de: buildLetter("de", role, apartment.label, prose.de, lines, totals, deadline),
        en: buildLetter("en", role, apartment.label, prose.en, lines, totals, deadline),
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
      <p className="section-kicker">COST-TO-COST SETTLEMENT</p>
      <h1 className="page-title">{apartment.mode === "independent" ? "Is your landlord charging fairly?" : "Fair deduction"}</h1>
      <p className="subtle">The AI estimates repair costs. MietProof then applies depreciation (Zeitwert): an item that has used part of its lifespan is only worth the remaining part.</p>
      {(estimated || fairTotal) && (
        <section className="savings">
          {estimated && <div><span>AI repair estimate</span><strong>{eur(estimated[0])} – {eur(estimated[1])}</strong></div>}
          {fairTotal && <div className="savings-main"><span>Expected fair deduction</span><strong>{eur(fairTotal[0])} – {eur(fairTotal[1])}</strong></div>}
        </section>
      )}
      <SavingsSummary role={role} totals={totals} />
      <details className="details-toggle">
        <summary>Legal details</summary>
        {deadline && <p>Landlord must claim in court by <strong>{deadline}</strong> (§ 1111 ABGB).</p>}
        <p className="subtle">{legalText.en.abgb1109}</p>
        <p className="subtle">{legalText.en.zeitwert}</p>
        <p className="subtle">{legalText.en.mrg16b}</p>
        <p className="subtle">{legalText.en.disclaimer}</p>
      </details>
      <div className="item-list">
        {damage.length === 0 && <p className="notice notice-success">No new damage confirmed. Normal wear (gewöhnliche Abnützung) costs €0.</p>}
        {damage.map((entry) => (
          <ZeitwertRow
            key={entry.id}
            entry={entry}
            label={itemLabel(rooms, entry.room, entry.itemKey)}
            beforeUrl={moveIn.find((m) => m.room === entry.room && m.itemKey === entry.itemKey)?.photoUrls[0] ?? null}
            customYears={customYears[entry.id] ?? ""}
            line={lines.find((l) => l.entryId === entry.id) ?? null}
            fairRange={fairRange(entry)}
            readOnly={false}
            onQuote={(v) => update(entry, { repairQuoteEur: num(v) })}
            onAge={(v) => update(entry, { itemAgeYears: num(v) })}
            onLifespanKey={(key) => update(entry, { lifespanKey: key })}
            onCustomYears={(v) => { setCustomYears((s) => ({ ...s, [entry.id]: v })); setLetter(null); }}
          />
        ))}
      </div>
      {error && <p className="notice notice-warning" role="alert">{error}</p>}
      <button className="primary-button full-width create-letter" type="button" disabled={busy} onClick={() => void createLetter()}>{busy ? "Writing…" : "Create letter"}</button>
      {letter && <LetterPreview de={letter.de} en={letter.en} />}
      <a className="secondary-button full-width create-letter" href={`/apartment/${id}/report`}>Go to report</a>
    </main>
  );
}
