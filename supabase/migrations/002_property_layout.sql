-- Run once in the Supabase SQL editor (safe to run again).
alter table apartments
  add column if not exists property_type text,
  add column if not exists property_details jsonb not null default '{}'::jsonb,
  add column if not exists rooms jsonb not null default '[]'::jsonb;

alter table entries
  add column if not exists photo_urls jsonb not null default '[]'::jsonb;

update entries
set photo_urls = jsonb_build_array(photo_url)
where photo_url is not null and photo_urls = '[]'::jsonb;

notify pgrst, 'reload schema';
