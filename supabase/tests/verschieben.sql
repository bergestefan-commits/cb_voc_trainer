-- F72: Test von move_person() (Kind in anderes Konto verschieben). Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/verschieben.sql
-- Braucht die lokale Datenbank mit schema.sql (nach konten.sql/sets.sql-Stand).
begin;

insert into public.accounts (id, name, type) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'Test A', 'family'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'Test B', 'family'),
  ('cccccccc-0000-0000-0000-00000000000c', 'Test C', 'single'),
  ('eeeeeeee-0000-0000-0000-00000000000e', 'Betreiber', 'family');
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'eltern_a@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('a0000000-0000-0000-0000-000000000002', 'kind_a@test.local',   '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000001', 'eltern_b@test.local', '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}'),
  ('e0000000-0000-0000-0000-000000000001', 'betreiber@test.local','{"account_id":"eeeeeeee-0000-0000-0000-00000000000e","role":"kid"}');
update public.profiles set role = 'parent' where username in ('eltern_a', 'eltern_b', 'betreiber');
update public.profiles set is_operator = true where username = 'betreiber';

-- Sets: A besitzt a-privat und a-geteilt (an B geteilt), B besitzt b-privat, dazu ein allgemein freigegebenes und ein Premium-Set
insert into public.decks (id, name, lang, lang_name, owner_account, visibility, source) values
  ('a-privat',  'A privat',  'fr-FR', 'Französisch', 'aaaaaaaa-0000-0000-0000-00000000000a', 'private', null),
  ('a-geteilt', 'A geteilt', 'fr-FR', 'Französisch', 'aaaaaaaa-0000-0000-0000-00000000000a', 'private', null),
  ('b-privat',  'B privat',  'es-ES', 'Spanisch',    'bbbbbbbb-0000-0000-0000-00000000000b', 'private', null),
  ('alle',      'Für alle',  'en-GB', 'Englisch',    'aaaaaaaa-0000-0000-0000-00000000000a', 'private', null),
  ('prem',      'Premium',   'en-GB', 'Englisch',    'eeeeeeee-0000-0000-0000-00000000000e', 'premium', 'own');
update public.decks set share_status = 'approved' where id = 'alle';
insert into public.deck_shares (deck_id, account_id) values ('a-geteilt', 'bbbbbbbb-0000-0000-0000-00000000000b');
insert into public.account_decks (account_id, deck_id) values ('bbbbbbbb-0000-0000-0000-00000000000b', 'prem');
insert into public.vocab (id, deck, unit, en, de) values ('a-privat-w1', 'a-privat', '1', 'chat', 'Katze');

do $$
declare
  ea uuid := 'a0000000-0000-0000-0000-000000000001'; ka uuid := 'a0000000-0000-0000-0000-000000000002';
  eb uuid := 'b0000000-0000-0000-0000-000000000001'; op uuid := 'e0000000-0000-0000-0000-000000000001';
  acc_b uuid := 'bbbbbbbb-0000-0000-0000-00000000000b'; acc_c uuid := 'cccccccc-0000-0000-0000-00000000000c';
  r jsonb; n int;
begin
  insert into public.deck_access (user_id, deck_id) values (ka, 'a-privat'), (ka, 'a-geteilt'), (ka, 'alle'), (ka, 'prem');
  insert into public.progress (user_id, word_id, direction, box) values (ka, 'a-privat-w1', 'recall', 3);
  insert into public.practice_days (profile_id, datum, words, points) values (ka, current_date, 12, 0);

  -- Eltern dürfen nicht verschieben
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  begin perform public.move_person(ka, acc_b); raise exception 'FEHLT: Eltern verschieben';
  exception when insufficient_privilege then null; end;
  reset role;

  -- Betreiber: Einzelkonto, Elternteil, gleiches Konto, unbekanntes Konto werden abgelehnt
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  begin perform public.move_person(ka, acc_c); raise exception 'FEHLT: Einzelkonto als Ziel';
  exception when invalid_parameter_value then null; end;
  begin perform public.move_person(eb, 'aaaaaaaa-0000-0000-0000-00000000000a'); raise exception 'FEHLT: Elternteil verschoben';
  exception when invalid_parameter_value then null; end;
  begin perform public.move_person(ka, 'aaaaaaaa-0000-0000-0000-00000000000a'); raise exception 'FEHLT: gleiches Konto';
  exception when invalid_parameter_value then null; end;
  begin perform public.move_person(ka, gen_random_uuid()); raise exception 'FEHLT: unbekanntes Konto';
  exception when invalid_parameter_value then null; end;

  -- Verschieben nach B
  r := public.move_person(ka, acc_b);
  reset role;
  if (select account_id from public.profiles where id = ka) <> acc_b then raise exception 'Konto nicht gewechselt'; end if;
  if r->>'kept' <> '3' then raise exception 'kept sollte 3 sein, ist %', r; end if;
  if r->'removed' <> '["A privat"]'::jsonb then raise exception 'removed falsch: %', r; end if;
  select count(*) into n from public.deck_access where user_id = ka and deck_id in ('a-geteilt', 'alle', 'prem'); if n <> 3 then raise exception 'sichtbare Zuweisungen verloren'; end if;
  if (select box from public.progress where user_id = ka) <> 3 then raise exception 'Lernstand verändert'; end if;
  if (select words from public.practice_days where profile_id = ka) <> 12 then raise exception 'Tag verändert'; end if;

  -- Kind sieht nun Sets von B-Seite und nicht mehr A privat
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.decks where id = 'a-privat'; if n <> 0 then raise exception 'Kind sieht noch A privat'; end if;
  select count(*) into n from public.decks; if n <> 3 then raise exception 'Kind sieht % statt 3 Sets', n; end if;
  reset role;
  -- A-Eltern sehen das Kind nicht mehr, B-Eltern schon
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.profiles where id = ka; if n <> 0 then raise exception 'A sieht das Kind noch'; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.profiles where id = ka; if n <> 1 then raise exception 'B sieht das Kind nicht'; end if;
  reset role;

  raise notice 'Alle Prüfungen bestanden.';
end $$;

rollback;
