import { z } from "zod";
import { getAiClient, logAiError, MODEL } from "@/lib/ai/client";
import { benchmarkFor } from "@/lib/austrianBenchmarks";
import { resolveEstimate, type WebCostValues } from "@/lib/costing";
import type { CostSourceLink, RepairCostEstimate, Trade } from "@/types/mietproof";

const TIMEOUT_MS = 15_000;
const CACHE_MS = 24 * 60 * 60 * 1000;

const webCostSchema = z.object({
  trade: z.string(),
  labor_hours: z.number(),
  hourly_rate_eur: z.number(),
  callout_fee_eur: z.number(),
  materials_cost_eur: z.number(),
  materials_list: z.array(z.string()),
  diy_cost_eur: z.number(),
});

const WEB_COST_JSON_SCHEMA = {
  type: "object",
  properties: {
    trade: { type: "string" },
    labor_hours: { type: "number" },
    hourly_rate_eur: { type: "number", description: "Gross hourly rate in EUR incl. 20% VAT. 0 if not in the notes." },
    callout_fee_eur: { type: "number", description: "Anfahrt / call-out fee in EUR incl. VAT. 0 if not in the notes." },
    materials_cost_eur: { type: "number", description: "Total materials cost in EUR for this repair. 0 if not in the notes." },
    materials_list: { type: "array", items: { type: "string" } },
    diy_cost_eur: { type: "number" },
  },
  required: ["trade", "labor_hours", "hourly_rate_eur", "callout_fee_eur", "materials_cost_eur", "materials_list", "diy_cost_eur"],
};

const SEARCH_INSTRUCTION = "You research current Austrian tradesperson prices. Report only figures you find on the web pages you search, in EUR including 20% VAT, and say where each figure comes from. Do not invent numbers.";
const EXTRACT_INSTRUCTION = "Extract repair cost figures from the research notes. Use only numbers that appear in the notes. Use 0 for any figure that is not in the notes.";

export interface EstimateRequest {
  trade: Trade;
  itemCategory: string;
  laborHours: number | null;
  title: string;
  estimatedSize: string;
  materialsNeeded: string[];
}

interface CachedWeb { at: number; web: WebCostValues | null; sources: CostSourceLink[] }
const cache = new Map<string, CachedWeb>();

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`Timed out after ${ms} ms`)), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function twice<T>(run: () => Promise<T>): Promise<T> {
  try { return await run(); } catch { return run(); }
}

async function searchWeb(req: EstimateRequest): Promise<{ notes: string; sources: CostSourceLink[] }> {
  const bench = benchmarkFor(req.trade);
  const prompt = `Find current typical prices in Austria for a ${bench?.key ?? req.trade} (${req.trade}) to repair: ${req.title}${req.estimatedSize ? `, ${req.estimatedSize}` : ""}.
I need: the gross hourly rate (Stundensatz), the call-out fee (Anfahrt / Anfahrtspauschale), and material costs for: ${req.materialsNeeded.join(", ") || "typical materials for this repair"}.`;
  const res = await getAiClient().models.generateContent({
    model: MODEL,
    contents: prompt,
    config: { systemInstruction: SEARCH_INSTRUCTION, tools: [{ googleSearch: {} }], temperature: 0.2 },
  });
  const chunks = res.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const sources: CostSourceLink[] = [];
  for (const chunk of chunks) {
    const uri = chunk.web?.uri;
    if (!uri || seen.has(uri)) continue;
    seen.add(uri);
    sources.push({ uri, title: chunk.web?.title ?? chunk.web?.domain ?? uri });
  }
  return { notes: res.text ?? "", sources };
}

async function extractValues(req: EstimateRequest, notes: string): Promise<WebCostValues> {
  const res = await getAiClient().models.generateContent({
    model: MODEL,
    contents: `Repair: ${req.title}${req.estimatedSize ? ` (${req.estimatedSize})` : ""}. Trade: ${req.trade}. Estimated labour: ${req.laborHours ?? "unknown"} hours.\n\nResearch notes:\n${notes.slice(0, 6000)}`,
    config: { systemInstruction: EXTRACT_INSTRUCTION, responseMimeType: "application/json", responseJsonSchema: WEB_COST_JSON_SCHEMA, temperature: 0 },
  });
  return webCostSchema.parse(JSON.parse(res.text ?? ""));
}

async function webValues(req: EstimateRequest): Promise<CachedWeb> {
  const key = `${req.trade}|${req.itemCategory}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit;
  const { notes, sources } = await twice(() => searchWeb(req));
  const web = notes.trim() ? await twice(() => extractValues(req, notes)) : null;
  const entry = { at: Date.now(), web, sources };
  cache.set(key, entry);
  return entry;
}

/** Web estimate with cited sources when it passes validation; otherwise the unverified benchmark. Never throws. */
export async function estimateRepairCost(req: EstimateRequest): Promise<{ estimate: RepairCostEstimate | null; webError?: string }> {
  try {
    const { web, sources } = await withTimeout(webValues(req), TIMEOUT_MS);
    return { estimate: resolveEstimate({ trade: req.trade, laborHours: req.laborHours, web, sources }) };
  } catch (error) {
    const webError = logAiError("Repair cost web estimate", error);
    return { estimate: resolveEstimate({ trade: req.trade, laborHours: req.laborHours, web: null, sources: [] }), ...(process.env.NODE_ENV !== "production" ? { webError } : {}) };
  }
}
