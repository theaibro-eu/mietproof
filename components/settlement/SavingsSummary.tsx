import type { Role } from "@/types/mietproof";

const eur = (value: number) => new Intl.NumberFormat("de-AT", { style: "currency", currency: "EUR" }).format(value);

export function SavingsSummary({ role, totals }: { role: Role; totals: { demandEur: number; maxFairEur: number; savedEur: number } }) {
  return (
    <section className="savings">
      <div><span>Demand</span><strong>{eur(totals.demandEur)}</strong></div>
      <div className="savings-main"><span>{role === "tenant" ? "Maximum you should pay" : "Maximum you can legally claim"}</span><strong>{eur(totals.maxFairEur)}</strong></div>
      <div><span>Saved</span><strong>{eur(totals.savedEur)}</strong></div>
    </section>
  );
}
