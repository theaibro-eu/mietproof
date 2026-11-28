-- Repair breakdown from the AI (no prices; costs are computed from cited rates in code).
alter table findings add column if not exists estimated_size text;
alter table findings add column if not exists repair_plan jsonb;

notify pgrst, 'reload schema';
