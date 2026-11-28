create table if not exists claims (
  id uuid primary key default gen_random_uuid(),
  tenancy_id uuid not null references apartments(id) on delete cascade,
  version integer not null check (version > 0),
  lines jsonb not null,
  totals jsonb not null,
  sent_at timestamptz not null default now(),
  hash text not null,
  unique (tenancy_id, version)
);

create table if not exists claim_responses (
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

notify pgrst, 'reload schema';
