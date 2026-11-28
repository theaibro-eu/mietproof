-- Damage pinpointing, per-damage settlement fields and per-photo evidence metadata.
alter table findings add column if not exists damage_label text;
alter table findings add column if not exists location_description text;
alter table findings add column if not exists severity text check (severity in ('minor','moderate','severe'));
alter table findings add column if not exists expert_suggestion text;
alter table findings add column if not exists item_category text;
alter table findings add column if not exists confidence_score numeric(4,3);
alter table findings add column if not exists source_photo_url text;
alter table findings add column if not exists source_sha256 text;
alter table findings add column if not exists video_timestamp numeric(8,2);
alter table findings add column if not exists crop_url text;
alter table findings add column if not exists crop_sha256 text;
alter table findings add column if not exists rejected boolean not null default false;
alter table findings add column if not exists quote_eur numeric(10,2);
alter table findings add column if not exists age_years numeric(5,1);
alter table findings add column if not exists lifespan_key text;
alter table findings add column if not exists custom_lifespan_years numeric(5,1);
alter table findings add column if not exists cost_source text check (cost_source in ('quote','estimate'));
alter table findings add column if not exists cost_reference_key text;

-- Per photo: { "<url>": { "sha256": "...", "uploadedAt": "<iso>" } }
alter table entries add column if not exists photo_meta jsonb not null default '{}'::jsonb;

notify pgrst, 'reload schema';
