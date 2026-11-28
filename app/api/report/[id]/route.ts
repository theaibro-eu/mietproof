import { z } from "zod";
import { atRates } from "@/data/atRates";
import { austrianLifespans } from "@/data/austrianLifespans";
import { getApartment } from "@/lib/db/apartments";
import { getClaimsWithResponses } from "@/lib/db/claims";
import { getFindingsForEntries } from "@/lib/db/findings";
import { getEntries, getMetersKeys } from "@/lib/db/inspections";
import { breakdownFor, breakdownToLine, remainingDeposit, totalDeduction } from "@/lib/costing";
import { getRooms } from "@/lib/engine/propertyLayout";
import { buildTimeline } from "@/lib/engine/timeline";
import { totals } from "@/lib/engine/zeitwert";
import type { ReportDamage, ReportPayload, ReportSource } from "@/types/mietproof";

export const maxDuration = 30;

const idSchema = z.string().uuid();

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return Response.json({ error: "Invalid apartment id." }, { status: 400 });
  try {
    const apartment = await getApartment(parsed.data);
    const [inL, inT, outL, outT, moveInKeys, moveOutKeys, claimData] = await Promise.all([
      getEntries(parsed.data, "move_in", "landlord"),
      getEntries(parsed.data, "move_in", "tenant"),
      getEntries(parsed.data, "move_out", "landlord"),
      getEntries(parsed.data, "move_out", "tenant"),
      getMetersKeys(parsed.data, "move_in"),
      getMetersKeys(parsed.data, "move_out"),
      getClaimsWithResponses(parsed.data),
    ]);
    const moveInEntries = apartment.mode === "independent" ? inT : inL;
    const moveOutEntries = [...outL, ...outT];
    const findings = await getFindingsForEntries(moveOutEntries.map((e) => e.id));
    const rooms = getRooms(apartment);
    const latestClaim = claimData.claims.at(-1) ?? null;

    const itemYears = apartment.propertyDetails.itemYears;
    const sources = new Map<string, ReportSource>();

    const damages: ReportDamage[] = findings
      .filter((f) => f.confirmed && !f.rejected)
      .map((finding) => {
        const entry = moveOutEntries.find((e) => e.id === finding.entryId);
        const roomName = rooms.find((r) => r.slug === entry?.room)?.name ?? entry?.room ?? "";
        const label = `${roomName}: ${finding.damageLabel ?? finding.neutralDescription}${finding.locationDescription ? ` (${finding.locationDescription})` : ""}`;
        const before = [...inL, ...inT].find((m) => m.room === entry?.room && m.itemKey === entry?.itemKey && m.photoUrls.length > 0)
          ?? [...inL, ...inT].find((m) => m.room === entry?.room && m.itemKey === "overview" && m.photoUrls.length > 0);
        const claimLine = latestClaim?.lines.find((l) => l.entryId === finding.id) ?? null;
        const breakdown = breakdownFor(finding, { rates: atRates, lifespans: austrianLifespans, itemYears });
        if (breakdown.lifespan && breakdown.deduction.classification === "new_damage") {
          const l = breakdown.lifespan;
          sources.set(`lifespan:${l.key}`, { kind: "Lifespan", label: `${l.label}: ${l.years ?? "entered by user"}${l.years ? " years" : ""}`, sourceName: l.sourceName, sourceUrl: l.sourceUrl, sourceDate: l.sourceDate });
        }
        if (breakdown.cost?.kind === "estimate" && breakdown.estimate) {
          const e = breakdown.estimate;
          sources.set(`rate:${e.sourceUrl}`, { kind: "Rate", label: `${finding.repairPlan?.trade ?? "trade"}: €${e.hourly[0]}–€${e.hourly[1]}/h, callout €${e.callout}`, sourceName: e.sourceName, sourceUrl: e.sourceUrl, sourceDate: e.sourceDate });
        }
        const response = latestClaim ? claimData.responses.find((r) => r.claimId === latestClaim.id && r.lineKey === finding.id) ?? null : null;
        return {
          finding,
          label,
          submittedBy: entry?.submittedBy ?? "landlord",
          beforeUrl: before?.photoUrls[0] ?? null,
          afterUrl: finding.sourcePhotoUrl ?? entry?.photoUrls.at(-1) ?? null,
          afterSha256: finding.sourceSha256 ?? (entry && finding.sourcePhotoUrl ? entry.photoMeta[finding.sourcePhotoUrl]?.sha256 ?? null : null),
          line: claimLine ?? breakdownToLine(finding.id, label, breakdown),
          costSourceDetail: breakdown.cost?.label ?? (breakdown.deduction.classification === "new_damage" ? "Enter a quote" : null),
          deductionRange: breakdown.deduction.range,
          deductionReason: breakdown.deduction.reason,
          deductionSteps: breakdown.deduction.steps,
          response,
        };
      });

    const lines = damages.flatMap((d) => (d.line ? [d.line] : []));
    const deductionTotal = totalDeduction(damages.map((d) => ({ confirmed: true, deduction: { classification: "new_damage", range: d.deductionRange, fairMax: d.deductionRange[1], reason: "", steps: [], needs: "nothing" } })));
    const depositEur = apartment.propertyDetails.depositEur ?? null;
    const payload: ReportPayload = {
      apartment,
      moveInEntries,
      moveOutEntries,
      moveInKeys,
      moveOutKeys,
      lines,
      totals: totals(lines),
      damages,
      deductionTotal,
      depositEur,
      remainingDeposit: remainingDeposit(depositEur, deductionTotal),
      sources: [...sources.values()],
      claims: claimData.claims,
      responses: claimData.responses,
      timeline: buildTimeline(apartment, claimData.claims, claimData.responses),
      generatedAt: new Date().toISOString(),
    };
    return Response.json(payload);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not build the report.";
    return Response.json({ error: message }, { status: message === "Apartment not found." ? 404 : 500 });
  }
}
