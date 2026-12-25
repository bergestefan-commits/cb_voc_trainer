-- Aufbauende Lernpfade: "Danach weiter mit" (Prüfung, Kreise, Rechte) und advance_path(). Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/pfad-ketten.sql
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
  ('c-it', 'Italienisch', 'it-IT', 'Italienisch', 'eeeeeeee-0000-0000-0000-00000000000e', 'approved'),
  ('c-es', 'Spanisch', 'es-ES', 'Spanisch', 'eeeeeeee-0000-0000-0000-00000000000e', 'approved');

do $$
declare
  ea uuid := 'a0000000-0000-0000-0000-000000000001'; ka uuid := 'a0000000-0000-0000-0000-000000000002';
  eb uuid := 'b0000000-0000-0000-0000-000000000001'; kb uuid := 'b0000000-0000-0000-0000-000000000002';
  kc uuid := 'c0000000-0000-0000-0000-000000000002'; op uuid := 'e0000000-0000-0000-0000-000000000001';
  pa uuid; pb uuid; pc uuid; r jsonb; n int; t text; d date; lpa uuid;
begin
  -- zentrale Kette durch den Betreiber
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  insert into public.path_templates (id, title, lang, level, goal, steps) values
    ('it-a1', 'Italienisch A1', 'it', 'A1', 'reise', '[{"deck":"c-it","unit":"1"},{"deck":"c-it","unit":"2"}]'),
    ('it-a2', 'Italienisch A2', 'it', 'A2', 'reise', '[{"deck":"c-it","unit":"3"}]'),
    ('it-b1', 'Italienisch B1', 'it', 'B1', 'reise', '[{"deck":"c-it","unit":"4"}]'),
    ('it-lang', 'Italienisch lang', 'it', 'A1', 'reise', '[{"deck":"c-it","unit":"5"},{"deck":"c-it","unit":"6"},{"deck":"c-it","unit":"7"}]'),
    ('it-tmp', 'Italienisch tmp', 'it', 'A1', 'reise', '[{"deck":"c-it","unit":"8"}]'),
    ('it-del', 'Italienisch del', 'it', 'A1', 'reise', '[{"deck":"c-it","unit":"9"}]'),
    ('es-x', 'Spanisch X', 'es', 'A1', 'reise', '[{"deck":"c-es","unit":"1"}]');
  update public.path_templates set next_id = 'it-a2' where id = 'it-a1';
  update public.path_templates set next_id = 'it-b1' where id = 'it-a2';
  update public.path_templates set next_id = 'it-b1' where id = 'it-lang';
  update public.path_templates set next_id = 'it-del' where id = 'it-tmp';
  begin update public.path_templates set next_id = 'it-a1' where id = 'it-b1'; raise exception 'FEHLT: Kreis A1-A2-B1-A1';
  exception when check_violation then null; end;
  begin update public.path_templates set next_id = 'it-b1' where id = 'it-b1'; raise exception 'FEHLT: Pfad folgt sich selbst';
  exception when check_violation then null; end;
  begin update public.path_templates set next_id = 'es-x' where id = 'it-b1'; raise exception 'FEHLT: andere Sprache';
  exception when check_violation then null; end;
  begin update public.path_templates set next_id = 'gibt-es-nicht' where id = 'it-b1'; raise exception 'FEHLT: Folgepfad gibt es nicht';
  exception when foreign_key_violation then null; end;
  reset role;

  -- Familie A: eigener Pfad darf auf zentrale und eigene Pfade folgen, zentrale nicht auf eigene
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  insert into public.path_templates (id, title, lang, steps, owner_account, next_id)
    values ('eaaaa-eins', 'Eigen 1', 'it', '[{"deck":"c-it","unit":"1"}]', 'aaaaaaaa-0000-0000-0000-00000000000a', 'it-a2');
  insert into public.path_templates (id, title, lang, steps, owner_account, next_id)
    values ('eaaaa-zwei', 'Eigen 2', 'it', '[{"deck":"c-it","unit":"2"}]', 'aaaaaaaa-0000-0000-0000-00000000000a', 'eaaaa-eins');
  begin update public.path_templates set next_id = 'eaaaa-zwei' where id = 'eaaaa-eins'; raise exception 'FEHLT: Kreis bei eigenen Pfaden';
  exception when check_violation then null; end;
  update public.path_templates set next_id = 'it-b1' where id = 'it-a1';   -- RLS: trifft keine Zeile
  select count(*) into n from public.path_templates where id = 'it-a1' and next_id = 'it-a2'; if n <> 1 then raise exception 'FEHLT: Eltern ändern zentralen Pfad'; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  begin update public.path_templates set next_id = 'eaaaa-eins' where id = 'it-b1'; raise exception 'FEHLT: zentraler Pfad folgt auf eigenen';
  exception when others then if sqlstate = 'P0001' then raise; end if; end;
  reset role;
  -- Familie B kann nicht auf den eigenen Pfad der Familie A zeigen
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  begin
    insert into public.path_templates (id, title, lang, steps, owner_account, next_id)
      values ('ebbbb-x', 'B', 'it', '[{"deck":"c-it","unit":"1"}]', 'bbbbbbbb-0000-0000-0000-00000000000b', 'eaaaa-eins');
    raise exception 'FEHLT: Folgepfad einer fremden Familie';
  exception when others then if sqlstate = 'P0001' then raise; end if; end;
  reset role;

  -- Folgepfad gelöscht -> next_id wird leer, ohne den Vorgänger zu blockieren
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  delete from public.path_templates where id = 'it-del';
  select next_id into t from public.path_templates where id = 'it-tmp'; if t is not null then raise exception 'next_id blieb nach dem Löschen: %', t; end if;
  reset role;

  -- advance_path: Kind A hat it-a1 mit Tempo und Datum
  insert into public.learning_paths (profile_id, template_id, target_date, tempo) values (ka, 'it-a1', current_date + 20, 'intensiv') returning id into lpa;
  -- Fremde dürfen nicht
  perform set_config('request.jwt.claims', json_build_object('sub', kb, 'role', 'authenticated')::text, true); set local role authenticated;
  begin perform public.advance_path(lpa); raise exception 'FEHLT: fremdes Kind schaltet weiter';
  exception when insufficient_privilege then null; end;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  begin perform public.advance_path(lpa); raise exception 'FEHLT: Eltern einer anderen Familie schalten weiter';
  exception when insufficient_privilege then null; end;
  reset role;
  select count(*) into n from public.learning_paths where profile_id = ka and template_id = 'it-a1' and status = 'active'; if n <> 1 then raise exception 'Pfad hat sich trotz Ablehnung geändert'; end if;
  -- anonym
  set local role anon;
  begin perform public.advance_path(lpa); raise exception 'FEHLT: anon ruft advance_path';
  exception when insufficient_privilege then null; end;
  reset role;
  -- pausiert: nicht
  update public.learning_paths set status = 'paused' where id = lpa;
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.advance_path(lpa); if (r->>'advanced')::boolean or r->>'reason' <> 'not_active' then raise exception 'pausiert: %', r; end if;
  reset role;
  update public.learning_paths set status = 'active' where id = lpa;
  -- das Kind selbst
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.advance_path(lpa);
  if not (r->>'advanced')::boolean or r->>'template_id' <> 'it-a2' then raise exception 'weiter: %', r; end if;
  select count(*) into n from public.deck_access where user_id = ka and deck_id = 'c-it'; if n <> 1 then raise exception 'Set wurde nicht zugewiesen'; end if;
  reset role;
  select status into t from public.learning_paths where id = lpa; if t <> 'ended' then raise exception 'alter Pfad nicht beendet: %', t; end if;
  select count(*) into n from public.learning_paths where id = lpa and finished_at is not null; if n <> 1 then raise exception 'finished_at fehlt'; end if;
  select count(*) into n from public.learning_paths where profile_id = ka and status <> 'ended'; if n <> 1 then raise exception 'mehr als ein offener Pfad'; end if;
  select count(*) into n from public.learning_paths where profile_id = ka and template_id = 'it-a2' and status = 'active'
    and tempo = 'intensiv' and target_date = current_date + 20 and review_templates = array['it-a1']; if n <> 1 then raise exception 'neuer Pfad hat Tempo, Datum oder Wiederholung nicht'; end if;
  -- zweiter Aufruf mit dem alten Pfad: nichts passiert; mit dem neuen: weiter zu B1, Wiederholung wächst
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.advance_path(lpa); if (r->>'advanced')::boolean or r->>'reason' <> 'not_active' then raise exception 'doppelt: %', r; end if;
  reset role;
  select id into lpa from public.learning_paths where profile_id = ka and status = 'active';
  -- Eltern der Familie dürfen es auch
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.advance_path(lpa); if not (r->>'advanced')::boolean or r->>'template_id' <> 'it-b1' then raise exception 'Eltern: %', r; end if;
  reset role;
  select count(*) into n from public.learning_paths where profile_id = ka and status = 'active' and review_templates @> array['it-a1','it-a2'] and cardinality(review_templates) = 2;
  if n <> 1 then raise exception 'Wiederholungsliste falsch'; end if;
  select id into lpa from public.learning_paths where profile_id = ka and status = 'active';
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.advance_path(lpa); if (r->>'advanced')::boolean or r->>'reason' <> 'no_next' then raise exception 'Ende der Kette: %', r; end if;
  reset role;

  -- Zieldatum vorbei: nicht übernommen
  update public.learning_paths set status = 'ended' where profile_id = ka;
  insert into public.learning_paths (profile_id, template_id, target_date) values (ka, 'it-a1', current_date - 5) returning id into lpa;
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.advance_path(lpa); if not (r->>'advanced')::boolean then raise exception 'Datum vorbei: %', r; end if;
  reset role;
  select count(*) into n from public.learning_paths where profile_id = ka and template_id = 'it-a2' and status = 'active' and target_date is null; if n <> 1 then raise exception 'altes Datum wurde übernommen'; end if;

  -- Gratis-Tarif: schaltet nur 2 Units frei -> ein Pfad mit 3 Units kann nicht geschafft sein
  insert into public.learning_paths (profile_id, template_id) values (kc, 'it-lang') returning id into lpa;
  perform set_config('request.jwt.claims', json_build_object('sub', kc, 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.advance_path(lpa); if (r->>'advanced')::boolean or r->>'reason' <> 'plan_limit' then raise exception 'Tarif-Grenze: %', r; end if;
  reset role;
  -- ... ein Pfad mit 2 Units schon (Grenze 2 reicht)
  update public.learning_paths set status = 'ended' where id = lpa;
  insert into public.learning_paths (profile_id, template_id) values (kc, 'it-a1') returning id into lpa;
  perform set_config('request.jwt.claims', json_build_object('sub', kc, 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.advance_path(lpa); if not (r->>'advanced')::boolean then raise exception 'Gratis mit 2 Units: %', r; end if;
  reset role;

  -- Folgepfad für das Konto nicht sichtbar (Daten von Hand verbogen): Kind aus Familie B auf dem eigenen Pfad der Familie A
  insert into public.learning_paths (profile_id, template_id) values (kb, 'eaaaa-zwei') returning id into lpa;
  perform set_config('request.jwt.claims', json_build_object('sub', kb, 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.advance_path(lpa); if (r->>'advanced')::boolean or r->>'reason' <> 'not_visible' then raise exception 'unsichtbar: %', r; end if;
  reset role;
  -- Kreis in den Daten (an der Prüfung vorbei): schon geschafft
  alter table public.path_templates disable trigger path_templates_guard_trg;
  update public.path_templates set next_id = 'it-a1' where id = 'it-b1';
  alter table public.path_templates enable trigger path_templates_guard_trg;
  update public.learning_paths set status = 'ended' where profile_id = kb and template_id = 'eaaaa-zwei';
  insert into public.learning_paths (profile_id, template_id, review_templates) values (kb, 'it-b1', array['it-a1']);
  select id into lpa from public.learning_paths where profile_id = kb and status = 'active';
  perform set_config('request.jwt.claims', json_build_object('sub', kb, 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.advance_path(lpa); if (r->>'advanced')::boolean or r->>'reason' <> 'already_done' then raise exception 'Kreis in Daten: %', r; end if;
  reset role;
end $$;
rollback;
\echo pfad-ketten.sql ok
