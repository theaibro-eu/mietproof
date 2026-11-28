import { getSupabaseClient } from "@/lib/db/supabase";
import { emptyDetails } from "@/lib/engine/propertyLayout";
import { generateInviteCode, primaryAuthor } from "@/lib/engine/roles";
import type { Apartment, ApartmentMode, Author, Furniture, MergedReport, Phase, PropertyDetails, PropertyRoom, PropertyType } from "@/types/mietproof";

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
  property_type?: PropertyType | null;
  property_details?: Partial<PropertyDetails> | null;
  rooms?: PropertyRoom[] | null;
  invite_code?: string | null;
  tenant_label?: string | null;
  tenant_email?: string | null;
  tenant_phone?: string | null;
  landlord_name?: string | null;
  tenant_move_out_submitted_at?: string | null;
  tenant_move_out_hash?: string | null;
  unit_number?: string | null;
  room_number?: string | null;
  furniture?: Partial<Furniture> | null;
  mode?: ApartmentMode | null;
  owner_username?: string | null;
  tenant_confirmed_at?: string | null;
  merged_report?: MergedReport | null;
}

export class MigrationNeededError extends Error {
  constructor() {
    super("Database update needed: run supabase/migrations/002_property_layout.sql in the Supabase SQL editor.");
    this.name = "MigrationNeededError";
  }
}

export class PhaseLockedError extends Error {
  constructor(phase: Phase) {
    super(`${phase === "move_in" ? "Move-In" : "Move-Out"} is locked and cannot be changed.`);
    this.name = "PhaseLockedError";
  }
}

export async function createApartment(
  options: { label?: string; mode?: ApartmentMode; tenantLabel?: string; tenantEmail?: string | null; tenantPhone?: string | null; ownerUsername?: string | null; withInviteCode?: boolean } = {},
): Promise<Apartment> {
  const base: Record<string, unknown> = { label: options.label ?? "My apartment" };
  if (options.mode) base.mode = options.mode;
  if (options.tenantLabel) base.tenant_label = options.tenantLabel;
  if (options.tenantEmail) base.tenant_email = options.tenantEmail;
  if (options.tenantPhone) base.tenant_phone = options.tenantPhone;
  if (options.ownerUsername) base.owner_username = options.ownerUsername;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const row = options.withInviteCode ? { ...base, invite_code: generateInviteCode() } : base;
    const { data, error } = await getSupabaseClient().from("apartments").insert(row).select("*").single();
    if (!error) return mapApartment(data as ApartmentRow);
    if (error.code === "23505" && options.withInviteCode) continue;
    if (error.code === "PGRST204" || /column/i.test(error.message)) throw new MigrationNeededError();
    throw error;
  }
  throw new Error("Could not generate a unique invite code. Please try again.");
}

export async function findByInviteCode(code: string): Promise<Apartment | null> {
  const { data, error } = await getSupabaseClient().from("apartments").select("*").eq("invite_code", code).maybeSingle();
  if (error) throw error;
  return data ? mapApartment(data as ApartmentRow) : null;
}

export async function listApartments(ids: string[]): Promise<Apartment[]> {
  if (ids.length === 0) return [];
  const { data, error } = await getSupabaseClient().from("apartments").select("*").in("id", ids).order("created_at");
  if (error) throw error;
  return (data as ApartmentRow[]).map(mapApartment);
}

export async function listByOwner(username: string): Promise<Apartment[]> {
  const { data, error } = await getSupabaseClient().from("apartments").select("*").eq("owner_username", username).order("created_at");
  if (error) throw error;
  return (data as ApartmentRow[]).map(mapApartment);
}

export async function confirmAsTenant(id: string): Promise<void> {
  const { error } = await getSupabaseClient().from("apartments").update({ tenant_confirmed_at: new Date().toISOString() }).eq("id", id);
  if (error) throw error;
}

export async function saveMergedReport(id: string, report: MergedReport): Promise<void> {
  const { error } = await getSupabaseClient().from("apartments").update({ merged_report: report }).eq("id", id);
  if (error) throw error;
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

/** Locks only protect the official report; a counter-report by the other party stays editable. */
export async function assertPhaseUnlocked(id: string, phase: Phase, author: Author | null): Promise<void> {
  const apartment = await getApartment(id);
  if (author && author !== primaryAuthor(apartment)) return;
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

export async function updatePropertySetup(
  id: string,
  setup: {
    propertyType?: PropertyType | null;
    propertyDetails?: PropertyDetails;
    rooms?: PropertyRoom[];
    label?: string;
    address?: string | null;
    landlordName?: string | null;
    unitNumber?: string | null;
    roomNumber?: string | null;
    furniture?: Furniture;
  },
): Promise<Apartment> {
  const payload: Record<string, unknown> = {};
  if (setup.unitNumber !== undefined) payload.unit_number = setup.unitNumber;
  if (setup.roomNumber !== undefined) payload.room_number = setup.roomNumber;
  if (setup.furniture !== undefined) payload.furniture = setup.furniture;
  if (setup.propertyType !== undefined) payload.property_type = setup.propertyType;
  if (setup.propertyDetails !== undefined) payload.property_details = setup.propertyDetails;
  if (setup.rooms !== undefined) payload.rooms = setup.rooms;
  if (setup.label !== undefined) payload.label = setup.label;
  if (setup.address !== undefined) payload.address = setup.address;
  if (setup.landlordName !== undefined) payload.landlord_name = setup.landlordName;
  const { data, error } = await getSupabaseClient().from("apartments").update(payload).eq("id", id).select("*").single();
  if (error) {
    if (error.code === "PGRST204" || /column/i.test(error.message)) throw new MigrationNeededError();
    throw error;
  }
  return mapApartment(data as ApartmentRow);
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
    propertyType: row.property_type ?? null,
    propertyDetails: { ...emptyDetails(), ...(row.property_details ?? {}) },
    rooms: Array.isArray(row.rooms) ? row.rooms : [],
    inviteCode: row.invite_code ?? null,
    tenantLabel: row.tenant_label ?? null,
    tenantEmail: row.tenant_email ?? null,
    tenantPhone: row.tenant_phone ?? null,
    landlordName: row.landlord_name ?? null,
    tenantMoveOutSubmittedAt: row.tenant_move_out_submitted_at ?? null,
    tenantMoveOutHash: row.tenant_move_out_hash ?? null,
    unitNumber: row.unit_number ?? null,
    roomNumber: row.room_number ?? null,
    furniture: { furnished: null, items: [], ...(row.furniture ?? {}) },
    mode: row.mode === "independent" ? "independent" : "shared",
    ownerUsername: row.owner_username ?? null,
    tenantConfirmedAt: row.tenant_confirmed_at ?? null,
    mergedReport: row.merged_report ?? null,
  };
}