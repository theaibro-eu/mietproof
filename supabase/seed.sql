-- Minimal SQL fallback for the demo flat (no photos, no hashes).
-- Preferred: `npx tsx scripts/seed-demo.ts`, which uploads photos and computes real SHA-256 hashes.
insert into apartments (id, label, address)
values ('00000000-0000-4000-8000-000000000001', 'Demo flat Klagenfurt', 'Demo-Gasse 1, 9020 Klagenfurt')
on conflict (id) do nothing;

insert into entries (apartment_id, phase, room, item_key, classification, ai_classification, ai_description, confirmed, lifespan_key, repair_quote_eur, item_age_years, note)
values
  ('00000000-0000-4000-8000-000000000001', 'move_out', 'living-room', 'walls', 'NORMAL_WEAR', 'NORMAL_WEAR', 'Several small drill holes from picture hooks.', true, 'wall_paint', null, null, 'Drill holes from pictures'),
  ('00000000-0000-4000-8000-000000000001', 'move_out', 'bathroom', 'washbasin', 'NEW_DAMAGE', 'NEW_DAMAGE', 'Crack in the washbasin bowl, not visible at Move-In.', true, 'washbasin', 320, 10, null),
  ('00000000-0000-4000-8000-000000000001', 'move_out', 'bedroom', 'door', 'NEW_DAMAGE', 'NEW_DAMAGE', 'Deep scratches on the lower door panel.', true, 'interior_door', 450, 24, null),
  ('00000000-0000-4000-8000-000000000001', 'move_out', 'kitchen', 'worktop', 'PRE_EXISTING', 'PRE_EXISTING', 'Stain on the worktop, already visible at Move-In.', true, null, null, null, null)
on conflict (apartment_id, phase, room, item_key) do nothing;
