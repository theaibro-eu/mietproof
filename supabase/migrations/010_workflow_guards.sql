-- 010: tenant approval record, server-side workflow guards, "no Move-In baseline" classification, web cost estimates.
-- Idempotent: safe to run more than once.

-- C1: record which landlord report the tenant approved.
alter table apartments add column if not exists move_in_approval_hash text;

-- E: stored repair cost estimate per finding (origin, sources, totals computed in code).
alter table findings add column if not exists cost_estimate jsonb;

-- D: fourth classification for damages that have no Move-In reference photo.
alter table findings drop constraint if exists findings_classification_check;
alter table findings add constraint findings_classification_check
  check (classification in ('PRE_EXISTING','NORMAL_WEAR','NEW_DAMAGE','NO_MOVE_IN_BASELINE'));
alter table findings drop constraint if exists findings_ai_classification_check;
alter table findings add constraint findings_ai_classification_check
  check (ai_classification in ('PRE_EXISTING','NORMAL_WEAR','NEW_DAMAGE','NO_MOVE_IN_BASELINE'));
alter table entries drop constraint if exists entries_classification_check;
alter table entries add constraint entries_classification_check
  check (classification in ('PRE_EXISTING','NORMAL_WEAR','NEW_DAMAGE','NO_MOVE_IN_BASELINE'));
alter table entries drop constraint if exists entries_ai_classification_check;
alter table entries add constraint entries_ai_classification_check
  check (ai_classification in ('PRE_EXISTING','NORMAL_WEAR','NEW_DAMAGE','NO_MOVE_IN_BASELINE'));

-- C: workflow guards on evidence rows, enforced in the database for every client.
create or replace function mietproof_guard_entry() returns trigger
language plpgsql as $$
declare
  r entries%rowtype;
  a apartments%rowtype;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  select * into a from apartments where id = r.apartment_id;
  if not found then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  if r.phase = 'move_in' and r.submitted_by = 'tenant' and a.mode = 'shared' and a.tenant_confirmed_at is not null then
    raise exception 'MIETPROOF_LOCKED: The tenant approved the landlord''s Move-In report. Tenant Move-In evidence is closed.';
  end if;

  if r.phase = 'move_out' then
    if a.move_out_locked_at is not null then
      raise exception 'MIETPROOF_LOCKED: The Move-Out report is final and cannot be changed.';
    end if;
    if a.mode = 'shared' and r.submitted_by = 'landlord' and a.tenant_move_out_submitted_at is null then
      raise exception 'MIETPROOF_LOCKED: The landlord can add Move-Out evidence only after the tenant has submitted their Move-Out report.';
    end if;
    if a.mode = 'shared' and r.submitted_by = 'tenant' and a.tenant_move_out_submitted_at is not null then
      raise exception 'MIETPROOF_LOCKED: The tenant''s Move-Out report was already submitted.';
    end if;
  end if;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger if exists mietproof_guard_entry on entries;
create trigger mietproof_guard_entry
  before insert or update or delete on entries
  for each row execute function mietproof_guard_entry();

notify pgrst, 'reload schema';
