import { getSupabaseClient } from "@/lib/db/supabase";
import type { ClaimLine, ClaimResponse, ClaimSnapshot } from "@/types/mietproof";

interface ClaimRow { id: string; tenancy_id: string; version: number; lines: ClaimLine[]; totals: ClaimSnapshot["totals"]; sent_at: string; hash: string }
interface ResponseRow { id: string; claim_id: string; line_key: string; response: "accepted" | "disputed"; comment: string | null; counter_amount_eur: number | null; responded_at: string }

export async function getClaimsWithResponses(tenancyId: string): Promise<{ claims: ClaimSnapshot[]; responses: ClaimResponse[] }> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.from("claims").select("*").eq("tenancy_id", tenancyId).order("version");
  if (error) {
    if (error.code === "PGRST205") return { claims: [], responses: [] };
    throw error;
  }
  const claims = (data as ClaimRow[]).map((r) => ({ id: r.id, tenancyId: r.tenancy_id, version: r.version, lines: r.lines, totals: r.totals, sentAt: r.sent_at, hash: r.hash }));
  if (claims.length === 0) return { claims, responses: [] };
  const res = await supabase.from("claim_responses").select("*").in("claim_id", claims.map((c) => c.id));
  if (res.error) throw res.error;
  const responses = (res.data as ResponseRow[]).map((r) => ({ id: r.id, claimId: r.claim_id, lineKey: r.line_key, response: r.response, comment: r.comment, counterAmountEur: r.counter_amount_eur == null ? null : Number(r.counter_amount_eur), respondedAt: r.responded_at }));
  return { claims, responses };
}
