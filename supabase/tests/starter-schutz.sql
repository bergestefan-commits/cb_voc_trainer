-- F90: Starter-Sets verwaltet nur der Betreiber (löschen, ändern, zurückziehen, teilen). Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/starter-schutz.sql
begin;

-- Die Familie des Betreibers hat zwei Elternteile: den Betreiber und ein weiteres Elternteil (der Fall, der vorher ungeschützt war).
insert into public.accounts (id, name) values
  ('eeeeeeee-0000-0000-0000-00000000000e', 'Betreiber-Familie'),
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'Test A');
insert into auth.users (id, email, raw_app_meta_data) values
  ('e0000000-0000-0000-0000-000000000001', 'betreiber@test.local', '{"account_id":"eeeeeeee-0000-0000-0000-00000000000e","role":"kid"}'),
  ('e0000000-0000-0000-0000-000000000002', 'partner@test.local',   '{"account_id":"eeeeeeee-0000-0000-0000-00000000000e","role":"kid"}'),
  ('a0000000-0000-0000-0000-000000000001', 'eltern_a@test.local',  '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}');
update public.profiles set role = 'parent' where username in ('betreiber', 'partner', 'eltern_a');
update public.profiles set is_operator = true where username = 'betreiber';
insert into public.decks (id, name, lang, lang_name, owner_account) values
  ('starter-1', 'Starter', 'en-GB', 'Englisch', 'eeeeeeee-0000-0000-0000-00000000000e'),
  ('normal-1',  'Normal',  'en-GB', 'Englisch', 'eeeeeeee-0000-0000-0000-00000000000e');
update public.decks set share_status = 'approved', starter = true where id = 'starter-1';

do $$
declare
  op uuid := 'e0000000-0000-0000-0000-000000000001'; partner uuid := 'e0000000-0000-0000-0000-000000000002';
  ea uuid := 'a0000000-0000-0000-0000-000000000001'; r text;
begin
  if not (select starter from public.decks where id = 'starter-1') then raise exception 'Vorbereitung: Starter-Set fehlt'; end if;

  -- Elternteil aus der Familie des Betreibers: nichts am Starter-Set
  perform set_config('request.jwt.claims', json_build_object('sub', partner, 'role', 'authenticated')::text, true); set local role authenticated;
  begin delete from public.decks where id = 'starter-1'; raise exception 'FEHLT: Löschen erlaubt';
  exception when insufficient_privilege then null; end;
  begin update public.decks set share_status = 'none' where id = 'starter-1'; raise exception 'FEHLT: Zurückziehen erlaubt';
  exception when insufficient_privilege then null; end;
  begin update public.decks set name = 'Anders' where id = 'starter-1'; raise exception 'FEHLT: Umbenennen erlaubt';
  exception when insufficient_privilege then null; end;
  begin perform public.share_deck_with_code('starter-1', 'ABCDEFGH'); raise exception 'FEHLT: Teilen erlaubt';
  exception when insufficient_privilege then null; end;
  -- normale eigene Sets bleiben bearbeitbar, teilbar (Ergebnis 'unbekannt' = kein Fehler) und löschbar
  update public.decks set name = 'Normal 2' where id = 'normal-1';
  r := public.share_deck_with_code('normal-1', 'ZZZZZZZZ'); if r <> 'unbekannt' then raise exception 'Teilen normaler Sets: %', r; end if;
  delete from public.decks where id = 'normal-1';
  reset role;
  if not exists (select 1 from public.decks where id = 'starter-1' and name = 'Starter' and starter) then raise exception 'Starter-Set verändert'; end if;

  -- Betreiber darf weiterhin alles
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  update public.decks set name = 'Starter neu' where id = 'starter-1';
  update public.decks set starter = false where id = 'starter-1';
  update public.decks set starter = true where id = 'starter-1';
  update public.decks set share_status = 'none' where id = 'starter-1';
  update public.decks set share_status = 'approved', starter = true where id = 'starter-1';
  delete from public.decks where id = 'starter-1';
  reset role;
  if exists (select 1 from public.decks where id = 'starter-1') then raise exception 'Betreiber konnte nicht löschen'; end if;

  raise notice 'Alle Prüfungen bestanden.';
end $$;

rollback;
