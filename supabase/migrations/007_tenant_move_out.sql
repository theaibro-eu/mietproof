alter table entries add column if not exists file_sha256 text;
alter table apartments add column if not exists tenant_move_out_submitted_at timestamptz;
alter table apartments add column if not exists tenant_move_out_hash text;

notify pgrst, 'reload schema';
