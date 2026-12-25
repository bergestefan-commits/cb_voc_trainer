-- F123: Meldungen der App (auto/test), übersprungene Units, progress.first_ok. Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/pfad-anpassung.sql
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
insert into public.decks (id, name, lang, lang_name) values ('x', 'X', 'it-IT', 'Italienisch');
insert into public.vocab (id, deck, unit, en, de) values ('x-1', 'x', '1', 'ciao', 'hallo');

do $$
declare
  ea uuid := 'a0000000-0000-0000-0000-000000000001'; ka uuid := 'a0000000-0000-0000-0000-000000000002';
  eb uuid := 'b0000000-0000-0000-0000-000000000001'; kb uuid := 'b0000000-0000-0000-0000-000000000002';
  lp uuid; r jsonb; n int;
begin
  insert into public.learning_paths (profile_id, template_id) values (ka, 'it-a1') returning id into lp;

  -- progress.first_ok: 0 und 1 gehen, 2 nicht; ein Kind schreibt seine eigenen Zeilen
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true); set local role authenticated;
  insert into public.progress (user_id, word_id, direction, box, right_count, wrong_count, last_seen, first_ok) values (ka, 'x-1', 'recognize', 1, 1, 0, now(), 1);
  begin update public.progress set first_ok = 2 where user_id = ka; raise exception 'FEHLT: first_ok = 2';
  exception when check_violation then null; end;
  reset role;

  -- Fremde, anon, ungültige Kombinationen
  perform set_config('request.jwt.claims', json_build_object('sub', kb, 'role', 'authenticated')::text, true); set local role authenticated;
  begin perform public.report_path_signal(lp, 'hard', 'auto', '{"rate":0.5}'); raise exception 'FEHLT: fremdes Kind'; exception when insufficient_privilege then null; end;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  begin perform public.report_path_signal(lp, 'hard', 'auto', null); raise exception 'FEHLT: fremde Eltern'; exception when insufficient_privilege then null; end;
  reset role;
  set local role anon;
  begin perform public.report_path_signal(lp, 'hard', 'auto', null); raise exception 'FEHLT: anon'; exception when insufficient_privilege then null; end;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true); set local role authenticated;
  begin perform public.report_path_signal(lp, 'easy', 'auto', null); raise exception 'FEHLT: auto + easy'; exception when invalid_parameter_value then null; end;
  begin perform public.report_path_signal(lp, 'hard', 'test', null); raise exception 'FEHLT: test + hard'; exception when invalid_parameter_value then null; end;
  begin perform public.report_path_signal(lp, 'hard', 'person', null); raise exception 'FEHLT: Quelle person'; exception when invalid_parameter_value then null; end;
  begin perform public.report_path_signal(lp, 'hard', 'auto', '[1]'::jsonb); raise exception 'FEHLT: info ist keine Map'; exception when invalid_parameter_value then null; end;
  begin perform public.report_path_signal(lp, 'hard', 'auto', jsonb_build_object('x', repeat('a', 2000))); raise exception 'FEHLT: info zu groß'; exception when invalid_parameter_value then null; end;
  -- gültige Meldung des Kindes
  r := public.report_path_signal(lp, 'hard', 'auto', '{"rate":0.5,"unit":"1"}'); if not (r->>'ok')::boolean then raise exception 'auto: %', r; end if;
  r := public.report_path_signal(lp, 'hard', 'auto', null); if (r->>'ok')::boolean or r->>'reason' <> 'pending' then raise exception 'zweite Meldung: %', r; end if;
  r := public.set_path_feedback(lp, 'easy'); if (r->>'ok')::boolean or r->>'reason' <> 'pending' then raise exception 'Knopf bei offener Meldung: %', r; end if;
  reset role;
  select count(*) into n from public.learning_paths where id = lp and feedback = 'hard' and feedback_source = 'auto' and feedback_info->>'unit' = '1'; if n <> 1 then raise exception 'Quelle/Info fehlen'; end if;

  -- Eltern entscheiden -> Ruhezeit gilt auch für die App
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  update public.learning_paths set feedback = null, feedback_handled_at = now() where id = lp;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.report_path_signal(lp, 'easy', 'test', '{"ok":13,"total":15}'); if (r->>'ok')::boolean or r->>'reason' <> 'cooldown' then raise exception 'Ruhezeit: %', r; end if;
  reset role;
  update public.learning_paths set feedback_handled_at = now() - interval '8 days' where id = lp;
  -- pausiert: keine Meldung der App
  update public.learning_paths set status = 'paused' where id = lp;
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.report_path_signal(lp, 'easy', 'test', null); if (r->>'ok')::boolean or r->>'reason' <> 'paused' then raise exception 'pausiert: %', r; end if;
  reset role;
  update public.learning_paths set status = 'active' where id = lp;
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.report_path_signal(lp, 'easy', 'test', '{"ok":13,"total":15}'); if not (r->>'ok')::boolean then raise exception 'test: %', r; end if;
  -- Kind kann die Liste der übersprungenen Units nicht selbst schreiben (RLS: nur Eltern)
  update public.learning_paths set skipped = '[{"deck":"x","unit":"2"}]' where id = lp;
  reset role;
  select count(*) into n from public.learning_paths where id = lp and skipped = '[]'; if n <> 1 then raise exception 'Kind hat skipped geschrieben'; end if;

  -- Eltern schreiben skipped; Form wird geprüft
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  update public.learning_paths set skipped = '[{"deck":"x","unit":"2"},{"deck":"x","unit":"3"}]', feedback = null, feedback_handled_at = now() where id = lp;
  begin update public.learning_paths set skipped = '[1]' where id = lp; raise exception 'FEHLT: skipped mit Zahl'; exception when check_violation then null; end;
  begin update public.learning_paths set skipped = '{"deck":"x"}' where id = lp; raise exception 'FEHLT: skipped kein Array'; exception when check_violation then null; end;
  begin update public.learning_paths set skipped = '[{"deck":"x"}]' where id = lp; raise exception 'FEHLT: skipped ohne Unit'; exception when check_violation then null; end;
  reset role;
  select count(*) into n from public.learning_paths where id = lp and jsonb_array_length(skipped) = 2; if n <> 1 then raise exception 'skipped der Eltern fehlt'; end if;
end $$;
rollback;
\echo pfad-anpassung.sql ok
