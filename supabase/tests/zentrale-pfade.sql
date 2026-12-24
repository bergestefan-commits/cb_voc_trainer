-- Zentrale Lernpfade: path_usage() (nur Betreiber, nur Zahlen). Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/zentrale-pfade.sql
begin;
insert into public.accounts (id, name, type, plan) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'Familie A', 'family', 'free'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'Familie B', 'family', 'beta'),
  ('eeeeeeee-0000-0000-0000-00000000000e', 'Betreiber', 'family', 'beta');
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'eltern_a@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('a0000000-0000-0000-0000-000000000002', 'kind_a@test.local',   '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('a0000000-0000-0000-0000-000000000003', 'kind_a2@test.local',  '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000002', 'kind_b@test.local',   '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}'),
  ('e0000000-0000-0000-0000-000000000001', 'betreiber@test.local','{"account_id":"eeeeeeee-0000-0000-0000-00000000000e","role":"kid"}');
update public.profiles set role = 'parent' where username in ('eltern_a', 'betreiber');
update public.profiles set is_operator = true where username = 'betreiber';
insert into public.path_templates (id, title, lang, level, goal, steps) values
  ('es-zentral', 'Zentral', 'es', 'A1', 'reise', '[{"deck":"x","unit":"1"}]'), ('es-zwei', 'Zwei', 'es', 'A1', 'reise', '[{"deck":"x","unit":"1"}]');
insert into public.learning_paths (profile_id, template_id, status) values
  ('a0000000-0000-0000-0000-000000000002', 'es-zentral', 'active'), ('a0000000-0000-0000-0000-000000000003', 'es-zentral', 'paused'),
  ('b0000000-0000-0000-0000-000000000002', 'es-zentral', 'active');
insert into public.learning_paths (profile_id, template_id, status) values ('a0000000-0000-0000-0000-000000000001', 'es-zentral', 'ended');

do $$
declare n int; r record;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', 'e0000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true); set local role authenticated;
  select * into r from public.path_usage() where template_id = 'es-zentral';
  if r.persons <> 3 or r.families <> 2 then raise exception 'Nutzung: % Personen, % Familien (soll 3 und 2, beendete zählen nicht)', r.persons, r.families; end if;
  select count(*) into n from public.path_usage() where template_id = 'es-zwei'; if n <> 0 then raise exception 'Pfad ohne Nutzung taucht auf'; end if;
  reset role;
  -- Eltern und Kinder bekommen nichts
  perform set_config('request.jwt.claims', json_build_object('sub', 'a0000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.path_usage(); if n <> 0 then raise exception 'Eltern sehen die Nutzung (%)', n; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', 'a0000000-0000-0000-0000-000000000002', 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.path_usage(); if n <> 0 then raise exception 'Kind sieht die Nutzung (%)', n; end if;
  reset role;
  -- nicht angemeldet: keine Rechte
  set local role anon;
  begin perform public.path_usage(); raise exception 'FEHLT: anon ruft path_usage auf'; exception when insufficient_privilege then null; end;
  reset role;
end $$;
rollback;
select 'zentrale-pfade.sql ok' as ergebnis;
