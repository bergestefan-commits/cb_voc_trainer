-- F107: Themen und Niveau der Units (deck_units.topics/level), Rechte und Zusammenlegen. Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/unit-themen.sql
begin;
insert into public.accounts (id, name) values ('aaaaaaaa-0000-0000-0000-00000000000a', 'Test A'), ('bbbbbbbb-0000-0000-0000-00000000000b', 'Test B');
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'eltern_a@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000001', 'eltern_b@test.local', '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}');
update public.profiles set role = 'parent' where username in ('eltern_a', 'eltern_b');
insert into public.decks (id, name, lang, lang_name, owner_account) values ('d-a', 'Set A', 'es-ES', 'Spanisch', 'aaaaaaaa-0000-0000-0000-00000000000a');
insert into public.vocab (id, deck, unit, en, de, sort) values ('w1', 'd-a', '1', 'hola', 'hallo', 1), ('w2', 'd-a', '1x', 'adiós', 'tschüss', 2);

do $$
declare
  ea uuid := 'a0000000-0000-0000-0000-000000000001'; eb uuid := 'b0000000-0000-0000-0000-000000000001';
  r record; n int;
begin
  if public.unit_topics_ok('{a,b,a}') then raise exception 'doppeltes Thema darf nicht gehen'; end if;
  if public.unit_topics_ok('{a,b,c,d,e}') then raise exception 'mehr als 4 Themen dürfen nicht gehen'; end if;
  if public.unit_topics_ok('{"Gro ß"}') then raise exception 'ungültige Id darf nicht gehen'; end if;
  if not public.unit_topics_ok('{}') or not public.unit_topics_ok('{essen,hotel}') then raise exception 'gültige Themen abgelehnt'; end if;
  -- Eltern des Sets schreiben und lesen Themen und Niveau
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  insert into public.deck_units (deck_id, unit, title, sort, topics, level) values ('d-a', '1', 'Begrüßen', 1, '{begruessung}', 'A1');
  select * into r from public.deck_units where deck_id = 'd-a' and unit = '1';
  if r.level <> 'A1' or r.topics <> '{begruessung}' then raise exception 'Themen/Niveau nicht gespeichert'; end if;
  begin update public.deck_units set level = 'C2' where deck_id = 'd-a' and unit = '1'; raise exception 'C2 darf nicht gehen';
  exception when check_violation then null; end;
  begin update public.deck_units set topics = '{a,b,c,d,e}' where deck_id = 'd-a' and unit = '1'; raise exception '5 Themen dürfen nicht gehen';
  exception when check_violation then null; end;
  -- nur Teile ändern: Name speichern lässt Themen stehen (Upsert ohne topics)
  insert into public.deck_units (deck_id, unit, title) values ('d-a', '1', 'Neu') on conflict (deck_id, unit) do update set title = excluded.title;
  select * into r from public.deck_units where deck_id = 'd-a' and unit = '1';
  if r.topics <> '{begruessung}' or r.level <> 'A1' then raise exception 'Upsert ohne topics hat Themen gelöscht'; end if;
  -- Zusammenlegen führt Themen und Niveau nach, wenn das Ziel keine hat
  insert into public.deck_units (deck_id, unit, title, topics, level) values ('d-a', '1x', null, '{zahlen}', 'A2');
  n := public.rename_unit('d-a', '1x', '1');
  select * into r from public.deck_units where deck_id = 'd-a' and unit = '1';
  if r.topics <> '{begruessung}' or r.level <> 'A1' then raise exception 'Ziel behält seine Themen: % %', r.topics, r.level; end if;
  insert into public.deck_units (deck_id, unit, title, topics, level) values ('d-a', '2', null, '{}', null), ('d-a', '2x', null, '{essen}', 'A2');
  n := public.rename_unit('d-a', '2x', '2');
  select * into r from public.deck_units where deck_id = 'd-a' and unit = '2';
  if r.topics <> '{essen}' or r.level <> 'A2' then raise exception 'Zusammenlegen hat Themen nicht übernommen: % %', r.topics, r.level; end if;
  -- fremde Eltern: nicht lesen, nicht schreiben
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true);
  select count(*) into n from public.deck_units where deck_id = 'd-a'; if n <> 0 then raise exception 'Fremde sehen Themen'; end if;
  begin update public.deck_units set level = 'B1' where deck_id = 'd-a'; get diagnostics n = row_count; if n <> 0 then raise exception 'Fremde ändern Niveau'; end if;
  exception when insufficient_privilege then null; end;
  begin insert into public.deck_units (deck_id, unit, topics) values ('d-a', '9', '{essen}'); raise exception 'Fremde dürfen nicht anlegen';
  exception when insufficient_privilege then null; end;
  reset role;
end $$;
rollback;
\echo unit-themen.sql ok
