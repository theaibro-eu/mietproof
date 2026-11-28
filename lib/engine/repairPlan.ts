import { isValidLaborHours } from "@/lib/costing";
import type { RepairPlan } from "@/types/mietproof";

const TRADES = ["painter", "plumber", "carpenter", "electrician", "flooring", "cleaning", "other"] as const;
const UNITS = ["m2", "m", "piece", "hour"] as const;

const strings = (value: unknown, max = 12) => (Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && v.trim().length > 0).map((v) => v.trim().slice(0, 200)).slice(0, max) : []);

/** Rejects plans with labor hours outside 0.25–40 or unknown trade/unit; returns null so the user enters the repair manually. */
export function normalizeRepairPlan(raw: unknown): RepairPlan | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  const hours = typeof p.estimated_labor_hours === "number" ? p.estimated_labor_hours : NaN;
  const quantity = typeof p.quantity === "number" ? p.quantity : NaN;
  if (!isValidLaborHours(hours) || !Number.isFinite(quantity) || quantity < 0) return null;
  if (!TRADES.includes(p.trade as (typeof TRADES)[number]) || !UNITS.includes(p.unit as (typeof UNITS)[number])) return null;
  const steps = strings(p.what_is_required);
  if (steps.length === 0) return null;
  return {
    whatIsRequired: steps,
    materialsNeeded: strings(p.materials_needed),
    trade: p.trade as RepairPlan["trade"],
    estimatedLaborHours: hours,
    quantity,
    unit: p.unit as RepairPlan["unit"],
  };
}

export function normalizeItemCategory(raw: unknown, allowed: readonly string[]): string {
  return typeof raw === "string" && allowed.includes(raw) ? raw : "other";
}
