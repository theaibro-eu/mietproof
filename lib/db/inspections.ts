import { assertPhaseUnlocked } from "@/lib/db/apartments";
import { getSupabaseClient } from "@/lib/db/supabase";
import type { Author, Classification, Entry, MetersKeys, Phase, PhotoMeta } from "@/types/mietproof";

interface EntryRow {
  id: string;
  apartment_id: string;
  phase: Phase;
  room: string;
  item_key: string;
  photo_url: string | null;
  photo_urls?: string[] | null;
  video_url: string | null;
  video_thumb_url: string | null;
  check_ok: boolean | null;
  note: string | null;
  ai_classification: Classification | null;
  ai_description: string | null;
  ai_reasoning: string | null;
  classification: Classification | null;
  confirmed: boolean;
  lifespan_key: string | null;
  repair_quote_eur: number | null;
  item_age_years: number | null;
  submitted_by?: Author | null;
  ai_cost_min?: number | null;
  ai_cost_max?: number | null;
  file_sha256?: string | null;
  photo_meta?: Record<string, PhotoMeta> | null;
  updated_at: string;
}

interface MetersKeysRow {
  apartment_id: string;
  phase: Phase;
  keys_count: number | null;
  keys_confirmed: boolean;
}

export type EntryUpsert = Pick<Entry, "apartmentId" | "phase" | "room" | "itemKey" | "submittedBy"> &
  Partial<Omit<Entry, "apartmentId" | "phase" | "room" | "itemKey" | "submittedBy" | "id" | "updatedAt">>;

export async function getEntries(apartmentId: string, phase: Phase, by: Author): Promise<Entry[]> {
  const { data, error } = await getSupabaseClient()
    .from("entries")
    .select("*")
    .eq("apartment_id", apartmentId)
    .eq("phase", phase)
    .eq("submitted_by", by)
    .order("room")
    .order("item_key");
  if (error) throw error;
  return (data as EntryRow[]).map(mapEntry);
}

export async function upsertEntry(entry: EntryUpsert): Promise<Entry> {
  await assertPhaseUnlocked(entry.apartmentId, entry.phase, entry.submittedBy);
  const payload: Record<string, string | number | boolean | null> = {
    apartment_id: entry.apartmentId,
    phase: entry.phase,
    room: entry.room,
    item_key: entry.itemKey,
    submitted_by: entry.submittedBy,
  };
  const fields: Array<[keyof EntryUpsert, string]> = [
    ["videoUrl", "video_url"],
    ["videoThumbUrl", "video_thumb_url"],
    ["checkOk", "check_ok"],
    ["note", "note"],
    ["aiClassification", "ai_classification"],
    ["aiDescription", "ai_description"],
    ["aiReasoning", "ai_reasoning"],
    ["classification", "classification"],
    ["confirmed", "confirmed"],
    ["lifespanKey", "lifespan_key"],
    ["repairQuoteEur", "repair_quote_eur"],
    ["itemAgeYears", "item_age_years"],
    ["aiCostMin", "ai_cost_min"],
    ["aiCostMax", "ai_cost_max"],
  ];
  for (const [source, target] of fields) {
    const value = entry[source];
    if (value !== undefined) payload[target] = value as string | number | boolean | null;
  }
  const record: Record<string, unknown> = payload;
  if (entry.photoUrls !== undefined) {
    record.photo_urls = entry.photoUrls;
    record.photo_url = entry.photoUrls[0] ?? null;
  } else if (entry.photoUrl !== undefined) {
    record.photo_url = entry.photoUrl;
    record.photo_urls = entry.photoUrl ? [entry.photoUrl] : [];
  }
  if (entry.photoMeta !== undefined) {
    const urls = (record.photo_urls as string[] | undefined) ?? Object.keys(entry.photoMeta);
    const kept = Object.fromEntries(Object.entries(entry.photoMeta).filter(([url]) => urls.includes(url)));
    record.photo_meta = kept;
    const last = urls.at(-1);
    record.file_sha256 = last ? kept[last]?.sha256 ?? null : null;
  }

  const supabase = getSupabaseClient();
  let result = await supabase
    .from("entries")
    .upsert(record, { onConflict: "apartment_id,phase,room,item_key,submitted_by" })
    .select("*")
    .single();
  if (result.error && "photo_meta" in record && (result.error.code === "PGRST204" || /photo_meta/.test(result.error.message))) {
    // Pre-008 databases have no photo_meta column; keep saving the photo itself.
    delete record.photo_meta;
    result = await supabase.from("entries").upsert(record, { onConflict: "apartment_id,phase,room,item_key,submitted_by" }).select("*").single();
  }
  if (result.error) throw result.error;
  return mapEntry(result.data as EntryRow);
}

export async function getMetersKeys(apartmentId: string, phase: Phase): Promise<MetersKeys | null> {
  const { data, error } = await getSupabaseClient()
    .from("meters_keys")
    .select("*")
    .eq("apartment_id", apartmentId)
    .eq("phase", phase)
    .maybeSingle();
  if (error) throw error;
  return data ? mapMetersKeys(data as MetersKeysRow) : null;
}

export async function upsertMetersKeys(value: MetersKeys): Promise<MetersKeys> {
  await assertPhaseUnlocked(value.apartmentId, value.phase, null);
  const { data, error } = await getSupabaseClient()
    .from("meters_keys")
    .upsert({
      apartment_id: value.apartmentId,
      phase: value.phase,
      keys_count: value.keysCount,
      keys_confirmed: value.keysConfirmed,
    }, { onConflict: "apartment_id,phase" })
    .select("*")
    .single();
  if (error) throw error;
  return mapMetersKeys(data as MetersKeysRow);
}

export async function confirmClassification(entryId: string, classification: Classification): Promise<void> {
  const { data, error } = await getSupabaseClient()
    .from("entries")
    .select("apartment_id,phase")
    .eq("id", entryId)
    .single();
  if (error) throw error;
  await assertPhaseUnlocked(data.apartment_id as string, data.phase as Phase, null);
  const result = await getSupabaseClient()
    .from("entries")
    .update({ classification, confirmed: true })
    .eq("id", entryId);
  if (result.error) throw result.error;
}

export async function updateSettlementFields(
  entryId: string,
  fields: { repairQuoteEur?: number | null; itemAgeYears?: number | null; lifespanKey?: string | null },
): Promise<void> {
  const payload: Record<string, number | string | null> = {};
  if (fields.repairQuoteEur !== undefined) payload.repair_quote_eur = fields.repairQuoteEur;
  if (fields.itemAgeYears !== undefined) payload.item_age_years = fields.itemAgeYears;
  if (fields.lifespanKey !== undefined) payload.lifespan_key = fields.lifespanKey;
  const { error } = await getSupabaseClient().from("entries").update(payload).eq("id", entryId);
  if (error) throw error;
}

export async function acceptAll(
  apartmentId: string,
  by: Author,
  suggestions: Record<string, { classification: Classification; neutralDescription: string; reasoning: string; lifespanKey?: string | null }>,
): Promise<void> {
  const entries = await getEntries(apartmentId, "move_out", by);
  for (const entry of entries) {
    const suggestion = suggestions[`${entry.room}/${entry.itemKey}`];
    if (suggestion) {
      await upsertEntry({
        apartmentId,
        phase: "move_out",
        submittedBy: by,
        room: entry.room,
        itemKey: entry.itemKey,
        aiClassification: suggestion.classification,
        aiDescription: suggestion.neutralDescription,
        aiReasoning: suggestion.reasoning,
        classification: suggestion.classification,
        confirmed: true,
        ...(suggestion.lifespanKey && !entry.lifespanKey ? { lifespanKey: suggestion.lifespanKey } : {}),
      });
    } else if (entry.classification && !entry.confirmed) {
      await upsertEntry({ apartmentId, phase: "move_out", submittedBy: by, room: entry.room, itemKey: entry.itemKey, confirmed: true });
    }
  }
}

function mapEntry(row: EntryRow): Entry {
  return {
    id: row.id,
    apartmentId: row.apartment_id,
    phase: row.phase,
    room: row.room,
    itemKey: row.item_key,
    photoUrl: row.photo_url,
    photoUrls: Array.isArray(row.photo_urls) && row.photo_urls.length > 0 ? row.photo_urls : row.photo_url ? [row.photo_url] : [],
    videoUrl: row.video_url,
    videoThumbUrl: row.video_thumb_url,
    checkOk: row.check_ok,
    note: row.note,
    aiClassification: row.ai_classification,
    aiDescription: row.ai_description,
    aiReasoning: row.ai_reasoning,
    classification: row.classification,
    confirmed: row.confirmed,
    lifespanKey: row.lifespan_key,
    repairQuoteEur: row.repair_quote_eur,
    itemAgeYears: row.item_age_years,
    submittedBy: row.submitted_by ?? "landlord",
    aiCostMin: row.ai_cost_min == null ? null : Number(row.ai_cost_min),
    aiCostMax: row.ai_cost_max == null ? null : Number(row.ai_cost_max),
    fileSha256: row.file_sha256 ?? null,
    photoMeta: row.photo_meta && typeof row.photo_meta === "object" ? row.photo_meta : {},
    updatedAt: row.updated_at,
  };
}

function mapMetersKeys(row: MetersKeysRow): MetersKeys {
  return {
    apartmentId: row.apartment_id,
    phase: row.phase,
    keysCount: row.keys_count,
    keysConfirmed: row.keys_confirmed,
  };
}