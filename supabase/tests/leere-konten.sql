-- F85: Test "leere Konten werden gelöscht". Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/leere-konten.sql
-- Braucht die lokale Datenbank mit schema.sql (Stand nach konten.sql/sets.sql/ranglisten.sql).
begin;

insert into public.accounts (id, name, type) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'Quelle', 'family'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'Ziel', 'family'),
  ('cccccccc-0000-0000-0000-00000000000c', 'Mit Set', 'family'),
  ('dddddddd-0000-0000-0000-00000000000d', 'Mit Rangliste', 'family'),
  ('eeeeeeee-0000-0000-0000-00000000000e', 'Betreiber', 'family');
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'kind_a@test.local',  '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000001', 'eltern_b@test.local','{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}'),
  ('c0000000-0000-0000-0000-000000000001', 'kind_c@test.local',  '{"account_id":"cccccccc-0000-0000-0000-00000000000c","role":"kid"}'),
  ('d0000000-0000-0000-0000-000000000001', 'kind_d@test.local',  '{"account_id":"dddddddd-0000-0000-0000-00000000000d","role":"kid"}'),
  ('e0000000-0000-0000-0000-000000000001', 'betreiber@test.local','{"account_id":"eeeeeeee-0000-0000-0000-00000000000e","role":"kid"}');
update public.profiles set role = 'parent' where username in ('eltern_b', 'betreiber');
update public.profiles set is_operator = true where username = 'betreiber';
insert into public.decks (id, name, lang, lang_name, owner_account, visibility) values
  ('c-set', 'C Set', 'fr-FR', 'Französisch', 'cccccccc-0000-0000-0000-00000000000c', 'private');
insert into public.rank_groups (name, owner_account, join_code) values ('D-Liste', 'dddddddd-0000-0000-0000-00000000000d', 'ABCDEFGH');

do $$
declare
  ka uuid := 'a0000000-0000-0000-0000-000000000001'; op uuid := 'e0000000-0000-0000-0000-000000000001';
  kc uuid := 'c0000000-0000-0000-0000-000000000001'; kd uuid := 'd0000000-0000-0000-0000-000000000001';
  acc_a uuid := 'aaaaaaaa-0000-0000-0000-00000000000a'; acc_b uuid := 'bbbbbbbb-0000-0000-0000-00000000000b';
  acc_c uuid := 'cccccccc-0000-0000-0000-00000000000c'; acc_d uuid := 'dddddddd-0000-0000-0000-00000000000d';
begin
  -- Verschieben des letzten Mitglieds: Quelle verschwindet, Ziel bleibt
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  perform public.move_person(ka, acc_b);
  reset role;
  if exists (select 1 from public.accounts where id = acc_a) then raise exception 'leeres Quellkonto nach move_person noch da'; end if;
  if not exists (select 1 from public.accounts where id = acc_b) then raise exception 'Zielkonto gelöscht'; end if;
  if (select account_id from public.profiles where id = ka) <> acc_b then raise exception 'Kind nicht verschoben'; end if;

  -- Konto mit noch einer Person bleibt, auch wenn eine Person geht
  delete from auth.users where id = ka;
  if not exists (select 1 from public.accounts where id = acc_b) then raise exception 'Konto mit Elternteil gelöscht'; end if;

  -- Letzte Person gelöscht: Konto weg
  delete from auth.users where id = 'b0000000-0000-0000-0000-000000000001';
  if exists (select 1 from public.accounts where id = acc_b) then raise exception 'leeres Konto nach Löschen der letzten Person noch da'; end if;

  -- Konto mit Set oder Rangliste bleibt stehen
  delete from auth.users where id = kc;
  if not exists (select 1 from public.accounts where id = acc_c) then raise exception 'Konto mit Set gelöscht'; end if;
  delete from auth.users where id = kd;
  if not exists (select 1 from public.accounts where id = acc_d) then raise exception 'Konto mit Rangliste gelöscht'; end if;
  if not exists (select 1 from public.rank_groups where owner_account = acc_d) then raise exception 'Rangliste weg'; end if;

  -- Betreiber-Konto bleibt, solange der Betreiber drin ist
  if not exists (select 1 from public.accounts where id = 'eeeeeeee-0000-0000-0000-00000000000e') then raise exception 'Betreiberkonto weg'; end if;
end $$;

rollback;
select 'leere-konten.sql: OK' as ergebnis;
