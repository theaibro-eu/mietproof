-- 011: landlord ↔ tenant chat for shared handovers. Idempotent.
create table if not exists handover_messages (
  id uuid primary key default gen_random_uuid(),
  apartment_id uuid references apartments(id) on delete cascade,
  sender_role text not null check (sender_role in ('landlord','tenant')),
  topic text check (topic in ('maintenance','heating_water','appliance','general')),
  message text not null check (char_length(message) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists handover_messages_apartment_idx on handover_messages(apartment_id, created_at);

-- Same demo level as the other tables (see supabase/schema.sql).
alter table handover_messages disable row level security;

notify pgrst, 'reload schema';
