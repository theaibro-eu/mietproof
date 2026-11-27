-- Run once in the Supabase SQL editor (safe to run again).
-- Requires 002_property_layout.sql.

alter table apartments
  add column if not exists property_type text,
  add column if not exists property_details jsonb not null default '{}'::jsonb,
  add column if not exists rooms jsonb not null default '[]'::jsonb,
  add column if not exists invite_code text,
  add column if not exists tenant_label text,
  add column if not exists unit_number text,
  add column if not exists room_number text,
  add column if not exists furniture jsonb not null default '{}'::jsonb,
  add column if not exists mode text not null default 'shared',
  add column if not exists owner_username text,
  add column if not exists tenant_confirmed_at timestamptz,
  add column if not exists merged_report jsonb;

create unique index if not exists apartments_invite_code_key on apartments (invite_code) where invite_code is not null;
alter table apartments drop constraint if exists apartments_mode_check;
alter table apartments add constraint apartments_mode_check check (mode in ('shared', 'independent'));

alter table entries
  add column if not exists photo_urls jsonb not null default '[]'::jsonb,
  add column if not exists submitted_by text not null default 'landlord',
  add column if not exists ai_cost_min numeric(10,2),
  add column if not exists ai_cost_max numeric(10,2);

alter table entries drop constraint if exists entries_submitted_by_check;
alter table entries add constraint entries_submitted_by_check check (submitted_by in ('landlord', 'tenant'));
alter table entries drop constraint if exists entries_apartment_id_phase_room_item_key_key;
alter table entries drop constraint if exists entries_unique_author;
alter table entries add constraint entries_unique_author unique (apartment_id, phase, room, item_key, submitted_by);

-- Lightweight demo accounts: bcrypt hashes, table closed to the public API, access only via the two functions below.
create table if not exists tenant_accounts (
  id uuid primary key default gen_random_uuid(),
  username text unique not null,
  password_hash text not null,
  created_at timestamptz not null default now()
);
alter table tenant_accounts enable row level security;

create or replace function register_tenant(p_username text, p_password text) returns text
language plpgsql security definer set search_path = public, extensions as $$
begin
  if p_username !~ '^[a-zA-Z0-9_.-]{3,32}$' or length(p_password) < 6 then
    raise exception 'invalid_credentials';
  end if;
  insert into tenant_accounts (username, password_hash) values (lower(p_username), crypt(p_password, gen_salt('bf')));
  return lower(p_username);
exception when unique_violation then
  raise exception 'username_taken';
end $$;

create or replace function login_tenant(p_username text, p_password text) returns boolean
language sql security definer set search_path = public, extensions as $$
  select exists (
    select 1 from tenant_accounts
    where username = lower(p_username) and password_hash = crypt(p_password, password_hash)
  );
$$;

revoke all on function register_tenant(text, text) from public;
revoke all on function login_tenant(text, text) from public;
grant execute on function register_tenant(text, text) to anon, authenticated;
grant execute on function login_tenant(text, text) to anon, authenticated;

notify pgrst, 'reload schema';
