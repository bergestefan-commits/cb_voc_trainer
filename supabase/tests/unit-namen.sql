-- F11: Units mit Namen und Reihenfolge, rename_unit. Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/unit-namen.sql
begin;

insert into public.accounts (id, name) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'Test A'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'Test B');
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'eltern_a@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('a0000000-0000-0000-0000-000000000002', 'kind_a@test.local',   '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000001', 'eltern_b@test.local', '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}');
update public.profiles set role = 'parent' where username in ('eltern_a', 'eltern_b');
insert into public.decks (id, name, lang, lang_name, owner_account) values
  ('d-a', 'Set A', 'en-GB', 'Englisch', 'aaaaaaaa-0000-0000-0000-00000000000a');
insert into public.vocab (id, deck, unit, en, de, sort) values
  ('w1', 'd-a', '3', 'cat', 'Katze', 1), ('w2', 'd-a', '3', 'dog', 'Hund', 2),
  ('w3', 'd-a', '3a', 'cow', 'Kuh', 3), ('w4', 'd-a', '4', 'pig', 'Schwein', 4);
insert into public.progress (user_id, word_id, direction, box) values ('a0000000-0000-0000-0000-000000000002', 'w3', 'recall', 2);
insert into public.deck_access (user_id, deck_id) values ('a0000000-0000-0000-0000-000000000002', 'd-a');

do $$
declare
  ea uuid := 'a0000000-0000-0000-0000-000000000001'; kid uuid := 'a0000000-0000-0000-0000-000000000002';
  eb uuid := 'b0000000-0000-0000-0000-000000000001'; n int;
begin
  -- Eltern: Name und Reihenfolge anlegen, Tippfehler "3a" -> "3" zusammenlegen
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  insert into public.deck_units (deck_id, unit, title, sort) values ('d-a', '3', 'Greenwich', 2), ('d-a', '3a', null, 1), ('d-a', '4', 'Tiere', 3);
  n := public.rename_unit('d-a', '4', '5');
  if n <> 1 then raise exception 'rename_unit 4->5: % Wörter', n; end if;
  if not exists (select 1 from public.deck_units where deck_id = 'd-a' and unit = '5' and title = 'Tiere' and sort = 3) then raise exception 'Name/Reihenfolge nicht mitgezogen'; end if;
  if exists (select 1 from public.deck_units where deck_id = 'd-a' and unit = '4') then raise exception 'alte Zeile da'; end if;
  n := public.rename_unit('d-a', '3a', '3');
  if n <> 1 then raise exception 'Zusammenlegen: % Wörter', n; end if;
  if (select count(*) from public.vocab where deck = 'd-a' and unit = '3') <> 3 then raise exception 'Wörter nicht zusammengelegt'; end if;
  if not exists (select 1 from public.deck_units where deck_id = 'd-a' and unit = '3' and title = 'Greenwich' and sort = 2) then raise exception 'Ziel-Eintrag nicht behalten'; end if;
  if exists (select 1 from public.deck_units where deck_id = 'd-a' and unit = '3a') then raise exception 'Zeile 3a noch da'; end if;
  -- Lernstand bleibt, weil sich die Wort-Id nicht ändert
  reset role;
  if (select box from public.progress where word_id = 'w3') <> 2 then raise exception 'Lernstand verändert'; end if;

  -- Ungültige Eingaben
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  begin perform public.rename_unit('d-a', '3', '  '); raise exception 'FEHLT: leerer Name erlaubt'; exception when invalid_parameter_value then null; end;
  begin insert into public.deck_units (deck_id, unit, title) values ('d-a', '9', repeat('x', 41)); raise exception 'FEHLT: langer Name erlaubt'; exception when check_violation then null; end;
  reset role;

  -- Fremde Eltern: nichts sehen, nichts ändern
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  if exists (select 1 from public.deck_units) then raise exception 'Fremde sehen Units'; end if;
  begin perform public.rename_unit('d-a', '3', '7'); raise exception 'FEHLT: fremdes Set umbenannt'; exception when insufficient_privilege then null; end;
  begin insert into public.deck_units (deck_id, unit) values ('d-a', '8'); raise exception 'FEHLT: fremdes Set geschrieben'; exception when insufficient_privilege or others then
    if sqlerrm like 'FEHLT%' then raise; end if; end;
  reset role;

  -- Kind: liest, schreibt nicht
  perform set_config('request.jwt.claims', json_build_object('sub', kid, 'role', 'authenticated')::text, true); set local role authenticated;
  if (select count(*) from public.deck_units) <> 2 then raise exception 'Kind sieht % Units statt 2', (select count(*) from public.deck_units); end if;
  begin perform public.rename_unit('d-a', '3', '7'); raise exception 'FEHLT: Kind darf umbenennen'; exception when insufficient_privilege then null; end;
  begin update public.deck_units set title = 'x' where deck_id = 'd-a'; if found then raise exception 'FEHLT: Kind darf Name ändern'; end if; end;
  reset role;

  raise notice 'Alle Prüfungen bestanden.';
end $$;

rollback;
