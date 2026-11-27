import { getSupabaseClient } from "@/lib/db/supabase";
import type { Apartment, Phase } from "@/types/mietproof";

interface ApartmentRow {
  id: string;
  label: string;
  address: string | null;
  created_at: string;
  move_in_locked_at: string | null;
  move_in_hash: string | null;
  move_out_locked_at: string | null;
  move_out_hash: string | null;
  final_pdf_hash: string | null;
}

export class PhaseLockedError extends Error {
  constructor(phase: Phase) {
    super(`${phase === "move_in" ? "Move-In" : "Move-Out"} is locked and cannot be changed.`);
    this.name = "PhaseLockedError";
  }
}

export async function createApartment(label = "My apartment"): Promise<Apartment> {
  const { data, error } = await getSupabaseClient()
    .from("apartments")
    .insert({ label })
    .select("*")
    .single();
  if (error) throw error;
  return mapApartment(data as ApartmentRow);
}

export async function getApartment(id: string): Promise<Apartment> {
  const { data, error } = await getSupabaseClient()
    .from("apartments")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Apartment not found.");
  return mapApartment(data as ApartmentRow);
}

export async function assertPhaseUnlocked(id: string, phase: Phase): Promise<void> {
  const apartment = await getApartment(id);
  if (phase === "move_in" ? apartment.moveInLockedAt : apartment.moveOutLockedAt) {
    throw new PhaseLockedError(phase);
  }
}

export async function lockPhase(
  id: string,
  phase: Phase,
  hash: string,
  lockedAt: string,
): Promise<Apartment> {
  const supabase = getSupabaseClient();
  const result = phase === "move_in"
    ? await supabase.from("apartments").update({ move_in_locked_at: lockedAt, move_in_hash: hash }).eq("id", id).is("move_in_locked_at", null).select("*").maybeSingle()
    : await supabase.from("apartments").update({ move_out_locked_at: lockedAt, move_out_hash: hash }).eq("id", id).is("move_out_locked_at", null).select("*").maybeSingle();
  if (result.error) throw result.error;
  if (!result.data) throw new PhaseLockedError(phase);
  return mapApartment(result.data as ApartmentRow);
}

export async function saveFinalPdfHash(id: string, hash: string): Promise<void> {
  const { error } = await getSupabaseClient().from("apartments").update({ final_pdf_hash: hash }).eq("id", id);
  if (error) throw error;
}

function mapApartment(row: ApartmentRow): Apartment {
  return {
    id: row.id,
    label: row.label,
    address: row.address,
    createdAt: row.created_at,
    moveInLockedAt: row.move_in_locked_at,
    moveInHash: row.move_in_hash,
    moveOutLockedAt: row.move_out_locked_at,
    moveOutHash: row.move_out_hash,
    finalPdfHash: row.final_pdf_hash,
  };
}