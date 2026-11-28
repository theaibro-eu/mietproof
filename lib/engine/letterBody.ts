import { legalText } from "@/data/legalText";
import type { Role, ZeitwertLine } from "@/types/mietproof";

const eur = (value: number) => `EUR ${value.toFixed(2).replace(".", ",")}`;

export function buildLetter(
  lang: "de" | "en",
  role: Role,
  apartmentLabel: string,
  prose: { intro: string; closing: string },
  lines: ZeitwertLine[],
  totals: { demandEur: number; maxFairEur: number; savedEur: number },
  claimDeadline: string | null,
  parties: { tenantName: string | null; landlordName: string | null },
): string {
  const t = legalText[lang];
  const de = lang === "de";
  const heading = de ? `Betreff: Kautionsabrechnung – ${apartmentLabel}` : `Subject: Deposit settlement – ${apartmentLabel}`;
  const items = lines.length
    ? lines.map((line) => de
      ? `- ${line.label}: Forderung ${eur(line.quoteEur)}, Alter ${line.ageYears} von ${line.lifespanYears} Jahren, höchstens ${eur(line.maxFairEur)} (Quelle: ${line.sourceName}${line.sourceUrl ? `, ${line.sourceUrl}` : ""})`
      : `- ${line.label}: demand ${eur(line.quoteEur)}, age ${line.ageYears} of ${line.lifespanYears} years, at most ${eur(line.maxFairEur)} (source: ${line.sourceName}${line.sourceUrl ? `, ${line.sourceUrl}` : ""})`).join("\n")
    : de ? "- Keine neuen Schäden festgestellt." : "- No new damage recorded.";
  const total = de
    ? `Gesamtforderung: ${eur(totals.demandEur)}\nHöchstens berechtigter Abzug (Zeitwert): ${eur(totals.maxFairEur)}`
    : `Total demand: ${eur(totals.demandEur)}\nMaximum fair deduction (depreciated value): ${eur(totals.maxFairEur)}`;
  const roleLine = role === "tenant"
    ? de ? "Ich ersuche um Rückzahlung der Kaution abzüglich höchstens des oben genannten Betrags." : "I ask that the deposit be returned, less at most the amount above."
    : de ? "Ich mache höchstens den oben genannten Betrag geltend und zahle den Rest der Kaution zurück." : "I claim at most the amount above and will return the rest of the deposit.";
  const deadline = claimDeadline ? (de ? `Frist gemäß § 1111 ABGB: ${claimDeadline}` : `Deadline under § 1111 ABGB: ${claimDeadline}`) : "";
  const names = [
    parties.tenantName ? `${de ? "Mieter" : "Tenant"}: ${parties.tenantName}` : "",
    parties.landlordName ? `${de ? "Vermieter" : "Landlord"}: ${parties.landlordName}` : "",
  ].filter(Boolean);

  return [
    heading, ...names, "", prose.intro, "",
    de ? "Aufstellung:" : "Items:", items, "", total, "", roleLine, "",
    t.abgb1109, t.abgb1111, t.mrg16b, t.normalWear, t.zeitwert, deadline, t.dispute, "",
    prose.closing, "", t.disclaimer,
  ].filter((line, index, all) => !(line === "" && all[index - 1] === "")).join("\n");
}
