import { z } from "zod";
import { austrianLifespans } from "@/data/austrianLifespans";
import { repairCostReferences } from "@/data/repairCostReferences";
import { getApartment } from "@/lib/db/apartments";
import { getClaimsWithResponses } from "@/lib/db/claims";
import { getFindingsForEntries } from "@/lib/db/findings";
import { getEntries, getMetersKeys } from "@/lib/db/inspections";
import { getRooms } from "@/lib/engine/propertyLayout";
import { buildTimeline } from "@/lib/engine/timeline";
import { damageLine, totals } from "@/lib/engine/zeitwert";
import type { ReportDamage, ReportPayload, ZeitwertLine } from "@/types/mietproof";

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

    const damages: ReportDamage[] = findings
      .filter((f) => f.confirmed && !f.rejected && f.classification === "NEW_DAMAGE")
      .map((finding) => {
        const entry = moveOutEntries.find((e) => e.id === finding.entryId);
        const roomName = rooms.find((r) => r.slug === entry?.room)?.name ?? entry?.room ?? "";
        const label = `${roomName}: ${finding.damageLabel ?? finding.neutralDescription}${finding.locationDescription ? ` (${finding.locationDescription})` : ""}`;
        const before = [...inL, ...inT].find((m) => m.room === entry?.room && m.itemKey === entry?.itemKey && m.photoUrls.length > 0)
          ?? [...inL, ...inT].find((m) => m.room === entry?.room && m.itemKey === "overview" && m.photoUrls.length > 0);
        const claimLine = latestClaim?.lines.find((l) => l.entryId === finding.id) ?? null;
        const quote = finding.costSource === "estimate" ? repairCostReferences.find((r) => r.key === finding.costReferenceKey)?.amountEur ?? null : finding.quoteEur;
        const line: ZeitwertLine | null = claimLine ?? damageLine({ id: finding.id, label, confirmed: true, rejected: false, classification: finding.classification,
          quoteEur: quote, ageYears: finding.ageYears, lifespanKey: finding.lifespanKey, customLifespanYears: finding.customLifespanYears }, austrianLifespans);
        const response = latestClaim ? claimData.responses.find((r) => r.claimId === latestClaim.id && r.lineKey === finding.id) ?? null : null;
        return {
          finding,
          label,
          submittedBy: entry?.submittedBy ?? "landlord",
          beforeUrl: before?.photoUrls[0] ?? null,
          afterUrl: finding.sourcePhotoUrl ?? entry?.photoUrls.at(-1) ?? null,
          afterSha256: finding.sourceSha256 ?? (entry && finding.sourcePhotoUrl ? entry.photoMeta[finding.sourcePhotoUrl]?.sha256 ?? null : null),
          line,
          costSourceDetail: claimLine?.costSourceDetail ?? (finding.costSource === "estimate" ? "Estimate (reference table)" : finding.quoteEur != null ? "Contractor quote" : null),
          response,
        };
      });

    const lines = damages.flatMap((d) => (d.line ? [d.line] : []));
    const payload: ReportPayload = {
      apartment,
      moveInEntries,
      moveOutEntries,
      moveInKeys,
      moveOutKeys,
      lines,
      totals: totals(lines),
      damages,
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
