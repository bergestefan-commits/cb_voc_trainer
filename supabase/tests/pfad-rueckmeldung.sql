-- F122: Rückmeldung „zu leicht / zu schwer“ (Rechte, Ruhezeit). Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/pfad-rueckmeldung.sql
begin;
insert into public.accounts (id, name, type, plan) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'Familie A', 'family', 'beta'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'Familie B', 'family', 'beta');
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'eltern_a@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('a0000000-0000-0000-0000-000000000002', 'kind_a@test.local',   '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000001', 'eltern_b@test.local', '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000002', 'kind_b@test.local',   '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}');
update public.profiles set role = 'parent' where username in ('eltern_a', 'eltern_b');
insert into public.path_templates (id, title, lang, level, goal, steps) values ('it-a1', 'A1', 'it', 'A1', 'reise', '[{"deck":"x","unit":"1"}]');

do $$
declare
  ea uuid := 'a0000000-0000-0000-0000-000000000001'; ka uuid := 'a0000000-0000-0000-0000-000000000002';
  eb uuid := 'b0000000-0000-0000-0000-000000000001'; kb uuid := 'b0000000-0000-0000-0000-000000000002';
  lp uuid; r jsonb; n int;
begin
  insert into public.learning_paths (profile_id, template_id) values (ka, 'it-a1') returning id into lp;
  -- Fremde und anon dürfen nicht
  perform set_config('request.jwt.claims', json_build_object('sub', kb, 'role', 'authenticated')::text, true); set local role authenticated;
  begin perform public.set_path_feedback(lp, 'hard'); raise exception 'FEHLT: fremdes Kind meldet'; exception when insufficient_privilege then null; end;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  begin perform public.set_path_feedback(lp, 'hard'); raise exception 'FEHLT: fremde Eltern melden'; exception when insufficient_privilege then null; end;
  reset role;
  set local role anon;
  begin perform public.set_path_feedback(lp, 'hard'); raise exception 'FEHLT: anon meldet'; exception when insufficient_privilege then null; end;
  reset role;
  -- Das Kind meldet; ungültige Werte gehen nicht
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true); set local role authenticated;
  begin perform public.set_path_feedback(lp, 'mittel'); raise exception 'FEHLT: ungültiger Wert'; exception when invalid_parameter_value then null; end;
  begin perform public.set_path_feedback(lp, null); raise exception 'FEHLT: leerer Wert'; exception when invalid_parameter_value then null; end;
  r := public.set_path_feedback(lp, 'hard'); if not (r->>'ok')::boolean then raise exception 'Meldung: %', r; end if;
  r := public.set_path_feedback(lp, 'easy'); if (r->>'ok')::boolean or r->>'reason' <> 'pending' then raise exception 'zweite Meldung: %', r; end if;
  -- Kinder dürfen die Spalten nicht selbst schreiben oder löschen (RLS: nur Eltern)
  update public.learning_paths set feedback = null where id = lp;
  reset role;
  select count(*) into n from public.learning_paths where id = lp and feedback = 'hard' and feedback_at is not null; if n <> 1 then raise exception 'Kind hat die Meldung verändert oder sie fehlt'; end if;
  -- Eltern entscheiden (Ablehnen = Meldung löschen, Zeitpunkt merken) -> Ruhezeit
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  update public.learning_paths set feedback = null, feedback_handled_at = now() where id = lp;
  reset role;
  select count(*) into n from public.learning_paths where id = lp and feedback is null and feedback_handled_at is not null; if n <> 1 then raise exception 'Eltern konnten nicht entscheiden'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.set_path_feedback(lp, 'hard'); if (r->>'ok')::boolean or r->>'reason' <> 'cooldown' then raise exception 'Ruhezeit: %', r; end if;
  reset role;
  -- nach 8 Tagen geht es wieder; Eltern dürfen für ihr Kind melden
  update public.learning_paths set feedback_handled_at = now() - interval '8 days' where id = lp;
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.set_path_feedback(lp, 'easy'); if not (r->>'ok')::boolean then raise exception 'nach Ruhezeit: %', r; end if;
  reset role;
  select count(*) into n from public.learning_paths where id = lp and feedback = 'easy'; if n <> 1 then raise exception 'easy fehlt'; end if;
  -- beendeter Pfad
  update public.learning_paths set status = 'ended' where id = lp;
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.set_path_feedback(lp, 'hard'); if (r->>'ok')::boolean or r->>'reason' <> 'not_active' then raise exception 'beendet: %', r; end if;
  reset role;
end $$;
rollback;
\echo pfad-rueckmeldung.sql ok
