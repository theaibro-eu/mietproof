create extension if not exists pgcrypto;

create table apartments (
  id uuid primary key default gen_random_uuid(),
  label text not null default 'My apartment',
  address text,
  created_at timestamptz not null default now(),
  move_in_locked_at timestamptz,
  move_in_hash text,
  move_out_locked_at timestamptz,
  move_out_hash text,
  final_pdf_hash text,
  property_type text,
  property_details jsonb not null default '{}'::jsonb,
  rooms jsonb not null default '[]'::jsonb,
  invite_code text unique,
  tenant_label text,
  tenant_email text,
  tenant_phone text,
  landlord_name text,
  tenant_move_out_submitted_at timestamptz,
  tenant_move_out_hash text,
  unit_number text,
  room_number text,
  furniture jsonb not null default '{}'::jsonb,
  mode text not null default 'shared' check (mode in ('shared','independent')),
  owner_username text,
  tenant_confirmed_at timestamptz,
  merged_report jsonb
);

create table entries (
  id uuid primary key default gen_random_uuid(),
  apartment_id uuid not null references apartments(id) on delete cascade,
  phase text not null check (phase in ('move_in','move_out')),
  room text not null,
  item_key text not null,
  photo_url text,
  photo_urls jsonb not null default '[]'::jsonb,
  video_url text,
  video_thumb_url text,
  check_ok boolean,
  note text,
  ai_classification text check (ai_classification in ('PRE_EXISTING','NORMAL_WEAR','NEW_DAMAGE')),
  ai_description text,
  ai_reasoning text,
  classification text check (classification in ('PRE_EXISTING','NORMAL_WEAR','NEW_DAMAGE')),
  confirmed boolean not null default false,
  lifespan_key text,
  repair_quote_eur numeric(10,2),
  item_age_years numeric(5,1),
  submitted_by text not null default 'landlord' check (submitted_by in ('landlord','tenant')),
  ai_cost_min numeric(10,2),
  ai_cost_max numeric(10,2),
  file_sha256 text,
  photo_meta jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint entries_unique_author unique (apartment_id, phase, room, item_key, submitted_by)
);

create table meters_keys (
  apartment_id uuid not null references apartments(id) on delete cascade,
  phase text not null check (phase in ('move_in','move_out')),
  electricity_kwh numeric, gas_m3 numeric, water_m3 numeric,
  keys_count int, keys_confirmed boolean not null default false,
  primary key (apartment_id, phase)
);

create table findings (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references entries(id) on delete cascade,
  category text not null check (category in ('CRACK','HOLE','SCRATCH','STAIN','BURN','WATER_DAMAGE','BROKEN_FIXTURE','MISSING_FIXTURE','PAINT_DAMAGE','OTHER')),
  surface text not null check (surface in ('wall','ceiling','floor','door','window','cabinet','furniture_inventory','sanitary','appliance','other')),
  box jsonb not null,
  ai_classification text not null check (ai_classification in ('PRE_EXISTING','NORMAL_WEAR','NEW_DAMAGE')),
  classification text not null check (classification in ('PRE_EXISTING','NORMAL_WEAR','NEW_DAMAGE')),
  confirmed boolean not null default false,
  neutral_description text not null,
  reasoning text not null,
  confidence text not null check (confidence in ('low','medium','high')),
  damage_label text,
  location_description text,
  severity text check (severity in ('minor','moderate','severe')),
  expert_suggestion text,
  item_category text,
  confidence_score numeric(4,3),
  source_photo_url text,
  source_sha256 text,
  video_timestamp numeric(8,2),
  crop_url text,
  crop_sha256 text,
  rejected boolean not null default false,
  quote_eur numeric(10,2),
  age_years numeric(5,1),
  lifespan_key text,
  custom_lifespan_years numeric(5,1),
  cost_source text check (cost_source in ('quote','estimate')),
  cost_reference_key text,
  estimated_size text,
  repair_plan jsonb,
  created_at timestamptz not null default now()
);

alter table apartments disable row level security;
alter table entries disable row level security;
alter table meters_keys disable row level security;
alter table findings disable row level security;

create table claims (
  id uuid primary key default gen_random_uuid(),
  tenancy_id uuid not null references apartments(id) on delete cascade,
  version integer not null check (version > 0),
  lines jsonb not null,
  totals jsonb not null,
  sent_at timestamptz not null default now(),
  hash text not null,
  unique (tenancy_id, version)
);

create table claim_responses (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null references claims(id) on delete cascade,
  line_key text not null,
  response text not null check (response in ('accepted', 'disputed')),
  comment text,
  counter_amount_eur numeric(10,2),
  responded_at timestamptz not null default now(),
  unique (claim_id, line_key)
);

alter table claims disable row level security;
alter table claim_responses disable row level security;

insert into storage.buckets (id, name, public) values ('media','media', true)
on conflict (id) do nothing;
create policy "demo read media" on storage.objects for select to anon using (bucket_id = 'media');
create policy "demo upload media" on storage.objects for insert to anon with check (bucket_id = 'media');

-- Tenant demo accounts and their login functions: run supabase/migrations/003_roles_codes_accounts.sql next.
-- Workflow guards, approval hash, NO_MOVE_IN_BASELINE and cost estimates: run supabase/migrations/010_workflow_guards.sql.
-- Landlord/tenant chat: run supabase/migrations/011_handover_messages.sql.