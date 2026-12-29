-- Einstufungstest (F103): report_placement, decide_placement, Rechte, Tarif, Kette. Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/einstufung.sql
begin;

insert into public.accounts (id, name, type, plan) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'Familie A', 'family', 'beta'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'Familie B', 'family', 'beta'),
  ('cccccccc-0000-0000-0000-00000000000c', 'Familie C (gratis)', 'family', 'free'),
  ('eeeeeeee-0000-0000-0000-00000000000e', 'Betreiber', 'family', 'beta');
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'eltern_a@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('a0000000-0000-0000-0000-000000000002', 'kind_a@test.local',   '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000001', 'eltern_b@test.local', '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000002', 'kind_b@test.local',   '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}'),
  ('c0000000-0000-0000-0000-000000000002', 'kind_c@test.local',   '{"account_id":"cccccccc-0000-0000-0000-00000000000c","role":"kid"}'),
  ('e0000000-0000-0000-0000-000000000001', 'betreiber@test.local','{"account_id":"eeeeeeee-0000-0000-0000-00000000000e","role":"kid"}');
update public.profiles set role = 'parent' where username in ('eltern_a', 'eltern_b', 'betreiber');
update public.profiles set is_operator = true where username = 'betreiber';
insert into public.decks (id, name, lang, lang_name, owner_account, share_status) values
  ('c-it', 'Italienisch', 'it-IT', 'Italienisch', 'eeeeeeee-0000-0000-0000-00000000000e', 'approved');

do $$
declare
  ea uuid := 'a0000000-0000-0000-0000-000000000001'; ka uuid := 'a0000000-0000-0000-0000-000000000002';
  eb uuid := 'b0000000-0000-0000-0000-000000000001'; kb uuid := 'b0000000-0000-0000-0000-000000000002';
  kc uuid := 'c0000000-0000-0000-0000-000000000002'; op uuid := 'e0000000-0000-0000-0000-000000000001';
  r jsonb; n int; t text; lpa uuid; lpb uuid; lpc uuid; lpe uuid; pid uuid; pid2 uuid;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  insert into public.path_templates (id, title, lang, level, goal, steps) values
    ('it-a1', 'Italienisch A1', 'it', 'A1', 'reise', '[{"deck":"c-it","unit":"1"}]'),
    ('it-a2', 'Italienisch A2', 'it', 'A2', 'reise', '[{"deck":"c-it","unit":"2"}]'),
    ('it-b1', 'Italienisch B1', 'it', 'B1', 'reise', '[{"deck":"c-it","unit":"3"}]'),
    ('it-b2', 'Italienisch B2', 'it', 'B2', 'reise', '[{"deck":"c-it","unit":"4"}]'),
    ('it-solo', 'Italienisch allein', 'it', 'A1', 'reise', '[{"deck":"c-it","unit":"5"}]');
  update public.path_templates set next_id = 'it-a2' where id = 'it-a1';
  update public.path_templates set next_id = 'it-b1' where id = 'it-a2';
  update public.path_templates set next_id = 'it-b2' where id = 'it-b1';
  reset role;

  insert into public.learning_paths (profile_id, template_id, target_date, tempo) values (ka, 'it-a1', current_date + 40, 'intensiv') returning id into lpa;
  insert into public.learning_paths (profile_id, template_id) values (kb, 'it-solo') returning id into lpb;
  insert into public.learning_paths (profile_id, template_id) values (kc, 'it-a1') returning id into lpc;
  insert into public.learning_paths (profile_id, template_id) values (ea, 'it-a1') returning id into lpe;

  -- Kind A: A1 und A2 bestanden, B1 nicht -> Vorschlag B1
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.report_placement(lpa, '{"blocks":[{"template":"it-a2","ok":7,"total":8},{"template":"it-b1","ok":3,"total":8},{"template":"it-a1","ok":8,"total":8}]}');
  if not (r->>'ok')::boolean or r->>'status' <> 'open' or r->>'suggested' <> 'it-b1' then raise exception 'Vorschlag B1: %', r; end if;
  pid := (r->>'id')::uuid;
  r := public.report_placement(lpa, '{"blocks":[{"template":"it-a1","ok":8,"total":8}]}');
  if (r->>'ok')::boolean or r->>'reason' <> 'already' then raise exception 'zweiter Test: %', r; end if;
  -- das Kind darf nicht selbst entscheiden
  begin perform public.decide_placement(pid, true); raise exception 'FEHLT: Kind entscheidet selbst';
  exception when insufficient_privilege then null; end;
  select count(*) into n from public.placements where profile_id = ka; if n <> 1 then raise exception 'Kind sieht seinen Test nicht'; end if;
  reset role;
  -- Fremde: weder melden noch entscheiden noch lesen
  perform set_config('request.jwt.claims', json_build_object('sub', kb, 'role', 'authenticated')::text, true); set local role authenticated;
  begin perform public.report_placement(lpa, '{"blocks":[{"template":"it-a1","ok":8,"total":8}]}'); raise exception 'FEHLT: fremdes Kind meldet';
  exception when insufficient_privilege then null; end;
  select count(*) into n from public.placements where profile_id = ka; if n <> 0 then raise exception 'Fremde Familie liest den Test'; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  begin perform public.decide_placement(pid, true); raise exception 'FEHLT: fremde Eltern entscheiden';
  exception when insufficient_privilege then null; end;
  reset role;
  set local role anon;
  begin perform public.decide_placement(pid, true); raise exception 'FEHLT: anon entscheidet';
  exception when insufficient_privilege then null; end;
  reset role;
  -- Schreiben direkt in die Tabelle geht nicht
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true); set local role authenticated;
  begin update public.placements set status = 'taken' where id = pid; get diagnostics n = row_count; if n <> 0 then raise exception 'FEHLT: direktes Update'; end if;
  exception when insufficient_privilege then null; end;
  reset role;

  -- Eltern A übernehmen: alter Pfad beendet, B1 gestartet mit Tempo und Datum, Set zugewiesen
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.decide_placement(pid, true);
  if not (r->>'ok')::boolean then raise exception 'übernehmen: %', r; end if;
  r := public.decide_placement(pid, true); if (r->>'ok')::boolean or r->>'reason' <> 'not_open' then raise exception 'doppelt: %', r; end if;
  reset role;
  select status into t from public.learning_paths where id = lpa; if t <> 'ended' then raise exception 'alter Pfad nicht beendet'; end if;
  select count(*) into n from public.learning_paths where profile_id = ka and status <> 'ended'; if n <> 1 then raise exception 'mehr als ein offener Pfad'; end if;
  select count(*) into n from public.learning_paths where profile_id = ka and template_id = 'it-b1' and status = 'active' and tempo = 'intensiv' and target_date = current_date + 40 and review_templates = '{}';
  if n <> 1 then raise exception 'neuer Pfad hat Tempo, Datum oder Wiederholung nicht'; end if;
  select count(*) into n from public.deck_access where user_id = ka and deck_id = 'c-it'; if n <> 1 then raise exception 'Set nicht zugewiesen'; end if;
  select status into t from public.placements where id = pid; if t <> 'taken' then raise exception 'Status %', t; end if;

  -- nichts bestanden: Vorschlag = am Anfang bleiben (same), keine Entscheidung nötig
  perform set_config('request.jwt.claims', json_build_object('sub', kb, 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.report_placement(lpb, '{"blocks":[{"template":"it-solo","ok":8,"total":8}]}');
  if (r->>'ok')::boolean or r->>'reason' <> 'no_chain' then raise exception 'ohne Kette: %', r; end if;
  reset role;

  -- Erwachsene (Eltern-Rolle) entscheiden selbst; Ergebnis nichts bestanden = same; ungültige Zahlen werden abgelehnt
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  begin perform public.report_placement(lpe, '{"blocks":[{"template":"it-a1","ok":9,"total":8}]}'); raise exception 'FEHLT: ok > total';
  exception when invalid_parameter_value then null; end;
  begin perform public.report_placement(lpe, '{"blocks":[{"template":"it-a1","ok":1,"total":9}]}'); raise exception 'FEHLT: mehr als 8 Wörter';
  exception when invalid_parameter_value then null; end;
  begin perform public.report_placement(lpe, '{"blocks":[{"template":"es-x","ok":1,"total":8}]}'); raise exception 'FEHLT: Pfad nicht in der Kette';
  exception when invalid_parameter_value then null; end;
  begin perform public.report_placement(lpe, '{"blocks":[]}'); raise exception 'FEHLT: kein Block';
  exception when invalid_parameter_value then null; end;
  r := public.report_placement(lpe, '{"blocks":[{"template":"it-a2","ok":3,"total":8},{"template":"it-a1","ok":5,"total":8}]}');
  if not (r->>'ok')::boolean or r->>'status' <> 'same' or r->>'suggested' <> 'it-a1' then raise exception 'nichts bestanden: %', r; end if;
  reset role;
  -- 5 von 8 reicht nicht, 6 von 8 schon; weniger als 6 Wörter zählen nie
  update public.placements set status = 'declined' where path_id = lpe; delete from public.placements where path_id = lpe;
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.report_placement(lpe, '{"blocks":[{"template":"it-a2","ok":5,"total":5},{"template":"it-a1","ok":6,"total":8}]}');
  if r->>'suggested' <> 'it-a2' then raise exception '6 von 8 bestanden, 5 von 5 nicht: %', r; end if;
  pid2 := (r->>'id')::uuid;
  r := public.decide_placement(pid2, false); if not (r->>'ok')::boolean then raise exception 'ablehnen: %', r; end if;
  reset role;
  select count(*) into n from public.learning_paths where id = lpe and status = 'active' and template_id = 'it-a1'; if n <> 1 then raise exception 'Ablehnen hat den Pfad geändert'; end if;
  select status into t from public.placements where id = pid2; if t <> 'declined' then raise exception 'Status %', t; end if;
  -- alles bestanden: Vorschlag = letztes Niveau
  delete from public.placements where path_id = lpe;
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.report_placement(lpe, '{"blocks":[{"template":"it-b2","ok":8,"total":8},{"template":"it-b1","ok":8,"total":8}]}');
  if r->>'suggested' <> 'it-b2' then raise exception 'alles bestanden: %', r; end if;
  reset role;
  -- veralteter Vorschlag: der Pfad läuft nicht mehr
  update public.learning_paths set status = 'ended' where id = lpe;
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.decide_placement((r->>'id')::uuid, true); if (r->>'ok')::boolean or r->>'reason' <> 'stale' then raise exception 'stale: %', r; end if;
  reset role;

  -- Gratis-Tarif (Pfad hat Grenze): kein Test
  perform set_config('request.jwt.claims', json_build_object('sub', kc, 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.report_placement(lpc, '{"blocks":[{"template":"it-a1","ok":8,"total":8}]}');
  if (r->>'ok')::boolean or r->>'reason' <> 'plan_limit' then raise exception 'Gratis: %', r; end if;
  reset role;
end $$;

rollback;
