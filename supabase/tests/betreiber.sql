-- F47: Test der Betreiber-Funktionen (Konten-Liste, Tarif, Funktionsfreigaben, Protokoll, Moderation). Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/betreiber.sql
begin;

insert into public.accounts (id, name, type) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'Test A', 'family'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'Test B', 'family'),
  ('eeeeeeee-0000-0000-0000-00000000000e', 'Betreiber', 'family');
insert into auth.users (id, email, raw_app_meta_data, last_sign_in_at) values
  ('a0000000-0000-0000-0000-000000000001', 'eltern_a@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}', now() - interval '3 days'),
  ('a0000000-0000-0000-0000-000000000002', 'kind_a@test.local',   '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}', null),
  ('b0000000-0000-0000-0000-000000000001', 'eltern_b@test.local', '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}', null),
  ('e0000000-0000-0000-0000-000000000001', 'betreiber@test.local','{"account_id":"eeeeeeee-0000-0000-0000-00000000000e","role":"kid"}', null);
update public.profiles set role = 'parent' where username in ('eltern_a', 'eltern_b', 'betreiber');
update public.profiles set is_operator = true where username = 'betreiber';
insert into public.decks (id, name, lang, lang_name, owner_account) values ('a-set', 'A Set', 'fr-FR', 'Französisch', 'aaaaaaaa-0000-0000-0000-00000000000a');
insert into public.vocab (id, deck, unit, en, de) values ('a-set-1', 'a-set', '1', 'chat', 'Katze'), ('a-set-2', 'a-set', '1', 'chien', 'Hund');
insert into public.practice_days (profile_id, datum, words) values ('a0000000-0000-0000-0000-000000000002', current_date - 1, 5);
insert into public.rank_groups (id, name, owner_account, join_code) values ('99999999-0000-0000-0000-000000000001', 'Gruppe A', 'aaaaaaaa-0000-0000-0000-00000000000a', 'ABCD2345');
insert into public.rank_group_members (group_id, profile_id) values ('99999999-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002');

do $$
declare
  ea uuid := 'a0000000-0000-0000-0000-000000000001'; ka uuid := 'a0000000-0000-0000-0000-000000000002';
  eb uuid := 'b0000000-0000-0000-0000-000000000001'; op uuid := 'e0000000-0000-0000-0000-000000000001';
  acc_a uuid := 'aaaaaaaa-0000-0000-0000-00000000000a'; acc_b uuid := 'bbbbbbbb-0000-0000-0000-00000000000b';
  grp uuid := '99999999-0000-0000-0000-000000000001';
  r record; n int; b boolean; f text[];
begin
  -- Eltern und Kinder: keine Betreiberfunktionen
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  begin perform * from public.accounts_overview(); raise exception 'FEHLT: Eltern sehen Konten-Liste';
  exception when insufficient_privilege then null; end;
  begin perform public.set_account_plan(acc_a, 'family'); raise exception 'FEHLT: Eltern setzen Tarif';
  exception when insufficient_privilege then null; end;
  begin perform public.set_account_feature(acc_a, 'photo_import', true); raise exception 'FEHLT: Eltern geben sich Funktion frei';
  exception when insufficient_privilege then null; end;
  begin perform * from public.rank_groups_all(); raise exception 'FEHLT: Eltern sehen alle Ranglisten';
  exception when insufficient_privilege then null; end;
  begin perform public.moderate_rank_group(grp, false); raise exception 'FEHLT: Eltern moderieren';
  exception when insufficient_privilege then null; end;
  if public.has_feature('photo_import') then raise exception 'Eltern ohne Freigabe haben die Funktion'; end if;
  reset role;

  -- Betreiber: Tarif und Freigabe
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  perform public.set_account_plan(acc_a, 'family');
  begin perform public.set_account_plan(acc_a, 'Ungültig!'); raise exception 'FEHLT: ungültiger Tarif';
  exception when invalid_parameter_value then null; end;
  begin perform public.set_account_plan(gen_random_uuid(), 'beta'); raise exception 'FEHLT: unbekanntes Konto';
  exception when invalid_parameter_value then null; end;
  begin perform public.set_account_feature(acc_a, 'Foto Import', true); raise exception 'FEHLT: ungültiger Schlüssel';
  exception when invalid_parameter_value then null; end;
  perform public.set_account_feature(acc_a, 'photo_import', true, null, 'Beta');
  perform public.set_account_feature(acc_b, 'example_sentences', true, now() - interval '1 day', 'abgelaufen');
  if not public.has_feature('anything') then raise exception 'Betreiber hat immer jede Funktion'; end if;
  reset role;
  if (select plan from public.accounts where id = acc_a) <> 'family' then raise exception 'Tarif nicht gesetzt'; end if;

  -- Eltern A haben die Funktion, B nur eine abgelaufene
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  if not public.has_feature('photo_import') then raise exception 'Freigabe wirkt nicht'; end if;
  if public.has_feature('example_sentences') then raise exception 'Nicht freigegebene Funktion erlaubt'; end if;
  f := public.my_features(); if f <> array['photo_import'] then raise exception 'my_features falsch: %', f; end if;
  select count(*) into n from public.account_features; if n <> 1 then raise exception 'Eltern sehen % Freigaben statt 1', n; end if;
  perform public.log_ai_usage('photo_import', 'claude-sonnet-5-6');
  perform public.log_ai_usage('photo_import', null);
  begin insert into public.ai_usage (feature) values ('x'); raise exception 'FEHLT: direkter Schreibzugriff auf ai_usage';
  exception when insufficient_privilege then null; end;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  if public.has_feature('example_sentences') then raise exception 'Abgelaufene Freigabe gilt noch'; end if;
  select count(*) into n from public.account_features where account_id <> acc_b; if n <> 0 then raise exception 'B sieht fremde Freigaben (%)', n; end if;
  reset role;
  -- Kinder: kein Protokoll, keine Funktion
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true); set local role authenticated;
  perform public.log_ai_usage('photo_import', 'x');
  if public.has_feature('photo_import') then raise exception 'Kind hat Funktion'; end if;
  reset role;
  select count(*) into n from public.ai_usage; if n <> 2 then raise exception 'Protokoll hat % Zeilen statt 2', n; end if;
  if (select account_id from public.ai_usage limit 1) <> acc_a then raise exception 'Protokoll: falsches Konto'; end if;

  -- Konten-Liste
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  select * into r from public.accounts_overview() where id = acc_a;
  if r.parents <> 1 or r.kids <> 1 or r.decks <> 1 or r.words <> 2 then raise exception 'Zählwerte falsch: %', r; end if;
  if r.plan <> 'family' or r.ai_30d <> 2 or r.features <> array['photo_import'] then raise exception 'Tarif/Nutzung/Freigaben falsch: %', r; end if;
  if r.last_active is null or r.last_active < now() - interval '4 days' then raise exception 'last_active falsch: %', r.last_active; end if;
  select * into r from public.accounts_overview() where id = acc_b;
  if r.features <> '{}' then raise exception 'Abgelaufene Freigabe in Liste: %', r.features; end if;
  select count(*) into n from public.accounts_overview(); if n < 3 then raise exception 'Liste hat % Konten', n; end if;

  -- Freigabe entziehen
  perform public.set_account_feature(acc_a, 'photo_import', false);
  reset role;
  if exists (select 1 from public.account_features where account_id = acc_a) then raise exception 'Freigabe nicht entfernt'; end if;

  -- Moderation
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  select * into r from public.rank_groups_all() where id = grp;
  if r.owner_name <> 'Test A' or r.members <> 1 or not r.enabled then raise exception 'rank_groups_all falsch: %', r; end if;
  perform public.moderate_rank_group(grp, false);
  begin perform public.moderate_rank_group(gen_random_uuid(), false); raise exception 'FEHLT: unbekannte Rangliste';
  exception when invalid_parameter_value then null; end;
  reset role;
  if (select enabled from public.rank_groups where id = grp) then raise exception 'Rangliste nicht ausgeschaltet'; end if;

  -- Foto-Schalter
  if not (select photo_enabled from public.app_settings where id) then raise exception 'photo_enabled sollte standardmäßig an sein'; end if;

  raise notice 'Alle Prüfungen bestanden.';
end $$;

rollback;
