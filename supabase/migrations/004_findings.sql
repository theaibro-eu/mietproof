create table if not exists findings (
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
  created_at timestamptz not null default now()
);

alter table findings disable row level security;
create index if not exists findings_entry_id_created_at_idx on findings (entry_id, created_at);