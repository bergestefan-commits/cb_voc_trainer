-- F133: Archiv, Änderungsprotokoll, Rückgängig, Betroffene, Wörter verschieben, Unit umbenennen mit Pfaden, Sperre. Ändert nichts (rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/inhalte-schutz.sql
begin;

-- Die Vorbereitung soll nicht im Protokoll stehen (der ganze Test ist eine Transaktion, also eine tx)
alter table public.vocab disable trigger log_content_trg;
alter table public.path_templates disable trigger log_content_trg;

insert into public.accounts (id, name) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'Test A'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'Test B'),
  ('eeeeeeee-0000-0000-0000-00000000000e', 'Betreiber');
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'eltern_a@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('a0000000-0000-0000-0000-000000000002', 'kind_a@test.local',   '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000001', 'eltern_b@test.local', '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}'),
  ('e0000000-0000-0000-0000-000000000001', 'betreiber@test.local','{"account_id":"eeeeeeee-0000-0000-0000-00000000000e","role":"kid"}');
update public.profiles set role = 'parent' where username in ('eltern_a', 'eltern_b', 'betreiber');
update public.profiles set is_operator = true where username = 'betreiber';

insert into public.decks (id, name, lang, lang_name, owner_account) values
  ('d-a',  'Set A',  'en-GB', 'Englisch', 'aaaaaaaa-0000-0000-0000-00000000000a'),
  ('d-a2', 'Set A2', 'en-GB', 'Englisch', 'aaaaaaaa-0000-0000-0000-00000000000a'),
  ('d-star', 'Starter', 'en-GB', 'Englisch', 'eeeeeeee-0000-0000-0000-00000000000e'),
  ('d-op',   'Privat Betreiber', 'en-GB', 'Englisch', 'eeeeeeee-0000-0000-0000-00000000000e');
update public.decks set share_status = 'approved', starter = true where id = 'd-star';
insert into public.vocab (id, deck, unit, en, de, sort) values
  ('w1', 'd-a', '3', 'cat', 'Katze', 1), ('w2', 'd-a', '3', 'dog', 'Hund', 2), ('w3', 'd-a', '4', 'cow', 'Kuh', 3),
  ('s1', 'd-star', '1', 'one', 'eins', 1), ('s2', 'd-star', '2', 'two', 'zwei', 2), ('o1', 'd-op', '1', 'red', 'rot', 1);
insert into public.progress (user_id, word_id, direction, box) values
  ('a0000000-0000-0000-0000-000000000002', 'w1', 'recall', 2), ('a0000000-0000-0000-0000-000000000002', 'w3', 'recall', 3);
insert into public.deck_access (user_id, deck_id) values ('a0000000-0000-0000-0000-000000000002', 'd-a');
insert into public.path_templates (id, title, lang, level, goal, steps) values
  ('zentral-1', 'Zentral', 'en', 'A1', 'reise', '[{"deck":"d-star","unit":"1"},{"deck":"d-star","unit":"2"}]'),
  ('zentral-2', 'Zentral 2', 'en', 'A1', 'reise', '[{"deck":"d-star","unit":"1"}]');
insert into public.learning_paths (id, profile_id, template_id, skipped) values
  ('11111111-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002', 'zentral-1', '[{"deck":"d-star","unit":"2"}]');
insert into public.path_done (path_id, deck_id, unit, kind) values ('11111111-0000-0000-0000-000000000001', 'd-star', '2', 'dictate');

alter table public.vocab enable trigger log_content_trg;
alter table public.path_templates enable trigger log_content_trg;

do $$
declare
  ea uuid := 'a0000000-0000-0000-0000-000000000001'; kid uuid := 'a0000000-0000-0000-0000-000000000002';
  eb uuid := 'b0000000-0000-0000-0000-000000000001'; opr uuid := 'e0000000-0000-0000-0000-000000000001';
  n int; r jsonb; msg text; txn bigint; im record;
begin

  ---------- Archiv ----------
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  begin delete from public.vocab where id = 'w1'; raise exception 'FEHLT: Wort mit Lernstand ließ sich löschen';
  exception when sqlstate 'VH004' then null; end;
  update public.vocab set archived_at = now() where id = 'w1';
  if (select count(*) from public.vocab where deck = 'd-a') <> 3 then raise exception 'Eltern sehen archivierte Wörter nicht'; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', kid, 'role', 'authenticated')::text, true); set local role authenticated;
  if exists (select 1 from public.vocab where id = 'w1') then raise exception 'Kind sieht archiviertes Wort'; end if;
  if (select count(*) from public.vocab where deck = 'd-a') <> 2 then raise exception 'Kind sieht falsche Wortzahl'; end if;
  reset role;
  if (select box from public.progress where word_id = 'w1') <> 2 then raise exception 'Lernstand verändert'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  delete from public.vocab where id = 'w1';   -- archiviert: endgültig löschen geht
  insert into public.vocab (id, deck, unit, en, de, sort) values ('w9', 'd-a', '9', 'frisch', 'neu', 9);
  delete from public.vocab where id = 'w9';   -- ohne Lernstand: geht direkt
  reset role;
  if exists (select 1 from public.progress where word_id = 'w1') then raise exception 'Lernstand blieb trotz endgültigem Löschen'; end if;

  ---------- Protokoll und Rückgängig ----------
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  update public.vocab set de = 'Stubentiger' where id = 'w2';
  reset role; update public.content_log set tx = id; set local role authenticated;
  select max(tx) into txn from public.content_log where row_key = 'w2' and op = 'update';
  if (select count(*) from public.content_log where tbl = 'vocab') = 0 then raise exception 'Eltern sehen ihr Protokoll nicht'; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  if exists (select 1 from public.content_log where row_key = 'w2') then raise exception 'Fremde Familie sieht Protokoll'; end if;
  begin perform public.undo_content_tx(txn, 'w2'); raise exception 'FEHLT: Fremde nimmt zurück';
  exception when sqlstate '42501' then null; end;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  msg := public.undo_content_tx(txn, 'w2');
  if (select de from public.vocab where id = 'w2') <> 'Hund' then raise exception 'Rückgängig stellte alten Text nicht her'; end if;
  begin perform public.undo_content_tx(txn, 'w2'); raise exception 'FEHLT: zweimal zurückgenommen';
  exception when sqlstate 'VH005' then null; end;
  -- Konflikt: erst ändern, dann nochmal ändern, dann die erste zurücknehmen
  update public.vocab set de = 'A' where id = 'w2';
  reset role; update public.content_log set tx = id; set local role authenticated;
  select max(tx) into txn from public.content_log where row_key = 'w2' and op = 'update' and undone_at is null;
  update public.vocab set de = 'B' where id = 'w2';
  begin perform public.undo_content_tx(txn, 'w2'); raise exception 'FEHLT: Konflikt nicht erkannt';
  exception when sqlstate 'VH005' then null; end;
  -- Rückgängig für gelöschtes Wort (ohne Lernstand)
  insert into public.vocab (id, deck, unit, en, de, sort) values ('w8', 'd-a', '8', 'tmp', 'tmp', 8);
  delete from public.vocab where id = 'w8';
  reset role; update public.content_log set tx = id; set local role authenticated;
  select max(tx) into txn from public.content_log where row_key = 'w8' and op = 'delete';
  msg := public.undo_content_tx(txn, 'w8');
  if not exists (select 1 from public.vocab where id = 'w8') then raise exception 'Gelöschtes Wort nicht zurück'; end if;
  if msg not like '%Lernstand%' then raise exception 'Hinweis zum Lernstand fehlt: %', msg; end if;
  reset role;

  ---------- Betroffene ----------
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  select * into im from public.content_impact('d-a', array['w3']);
  if im.persons <> 1 or im.families <> 1 or im.words <> 1 then raise exception 'Betroffene falsch: % % %', im.persons, im.families, im.words; end if;
  select * into im from public.content_impact('d-a', null, '3');
  if im.persons <> 0 then raise exception 'Unit 3 hat keinen Lernstand mehr'; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  begin perform * from public.content_impact('d-a'); raise exception 'FEHLT: Fremde sieht Betroffene';
  exception when sqlstate '42501' then null; end;
  reset role;

  ---------- Wörter verschieben ----------
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  begin perform public.move_words(array['w3'], 'd-a2', '1'); raise exception 'FEHLT: Fremde verschiebt';
  exception when sqlstate '42501' then null; end;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.move_words(array['w3'], 'd-a2', '1');
  if (r->>'moved')::int <> 1 or (r->>'hidden')::int <> 1 then raise exception 'move_words: %', r; end if;
  if (select deck from public.vocab where id = 'w3') <> 'd-a2' then raise exception 'Wort nicht verschoben'; end if;
  reset role;
  if (select box from public.progress where word_id = 'w3') <> 3 then raise exception 'Lernstand beim Verschieben verändert'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  reset role; update public.content_log set tx = id; set local role authenticated;
  select max(tx) into txn from public.content_log where row_key = 'w3' and op = 'update';
  perform public.undo_content_tx(txn, 'w3');
  if (select deck from public.vocab where id = 'w3') <> 'd-a' then raise exception 'Verschieben nicht zurückgenommen'; end if;
  reset role;

  ---------- Sperre ----------
  perform set_config('request.jwt.claims', json_build_object('sub', opr, 'role', 'authenticated')::text, true); set local role authenticated;
  if not public.deck_locked('d-star') then raise exception 'Starter-Set nicht gesperrt'; end if;
  if public.deck_locked('d-op') then raise exception 'Privates Betreiber-Set gesperrt'; end if;
  begin update public.vocab set de = 'ein' where id = 's1'; raise exception 'FEHLT: gesperrtes Wort änderbar';
  exception when sqlstate 'VH003' then null; end;
  begin insert into public.vocab (id, deck, unit, en, de, sort) values ('s9', 'd-star', '1', 'x', 'y', 9); raise exception 'FEHLT: Einfügen in gesperrtes Set';
  exception when sqlstate 'VH003' then null; end;
  update public.vocab set de = 'rot!' where id = 'o1';   -- privat: frei
  perform public.unlock_content('deck', 'd-star', 30);
  update public.vocab set de = 'ein' where id = 's1';
  perform public.lock_content('deck', 'd-star');
  begin update public.vocab set de = 'eins' where id = 's1'; raise exception 'FEHLT: nach lock_content änderbar';
  exception when sqlstate 'VH003' then null; end;
  if (select count(*) from public.content_locks() where kind = 'deck' and id = 'd-star' and locked) <> 1 then raise exception 'content_locks'; end if;
  -- Pfade
  begin update public.path_templates set title = 'Neu' where id = 'zentral-2'; raise exception 'FEHLT: zentraler Pfad änderbar';
  exception when sqlstate 'VH003' then null; end;
  update public.path_templates set sort = 5 where id = 'zentral-2';   -- Reihenfolge ändern ist erlaubt
  begin delete from public.path_templates where id = 'zentral-2'; raise exception 'FEHLT: zentraler Pfad löschbar';
  exception when sqlstate 'VH003' then null; end;
  insert into public.path_templates (id, title, lang, level, goal, steps) values ('neu-1', 'Neu', 'en', 'A1', 'reise', '[{"deck":"d-star","unit":"1"}]');
  update public.path_templates set title = 'Neu 2' where id = 'neu-1';   -- neuer Pfad: 30 Minuten frei
  perform public.unlock_content('path', 'zentral-2');
  update public.path_templates set title = 'Zentral 2b' where id = 'zentral-2';
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  begin perform public.unlock_content('deck', 'd-a'); raise exception 'FEHLT: Eltern entsperren';
  exception when sqlstate '42501' then null; end;
  reset role; perform set_config('request.jwt.claims', '{}', true);
  -- ohne angemeldete Person (SQL-Editor) gilt die Sperre nicht
  update public.vocab set de = 'eins' where id = 's1';

  ---------- Unit umbenennen zieht Pfade mit ----------
  perform set_config('request.jwt.claims', json_build_object('sub', opr, 'role', 'authenticated')::text, true); set local role authenticated;
  perform public.unlock_content('deck', 'd-star');
  n := public.rename_unit('d-star', '2', '20');
  reset role;
  if n <> 1 then raise exception 'rename_unit: % Wörter', n; end if;
  if not exists (select 1 from public.path_templates where id = 'zentral-1' and steps @> '[{"deck":"d-star","unit":"20"}]' and not steps @> '[{"unit":"2"}]') then raise exception 'Pfad-Schritt nicht mitgezogen'; end if;
  if not exists (select 1 from public.path_done where deck_id = 'd-star' and unit = '20') or exists (select 1 from public.path_done where deck_id = 'd-star' and unit = '2') then raise exception 'path_done nicht mitgezogen'; end if;
  if not exists (select 1 from public.learning_paths where id = '11111111-0000-0000-0000-000000000001' and skipped @> '[{"unit":"20"}]') then raise exception 'skipped nicht mitgezogen'; end if;
  -- Zusammenlegen: Schritt doppelt -> einer
  perform set_config('request.jwt.claims', json_build_object('sub', opr, 'role', 'authenticated')::text, true); set local role authenticated;
  perform public.rename_unit('d-star', '20', '1');
  reset role;
  if (select jsonb_array_length(steps) from public.path_templates where id = 'zentral-1') <> 1 then raise exception 'Doppelter Schritt nach Zusammenlegen'; end if;
  if (select count(*) from public.content_log where note = 'Unit umbenannt') = 0 then raise exception 'Umbenennen ohne Notiz im Protokoll'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', opr, 'role', 'authenticated')::text, true); set local role authenticated;
  reset role; update public.content_log set tx = id; set local role authenticated;
  select max(tx) into txn from public.content_log where note = 'Unit umbenannt';
  begin perform public.undo_content_tx(txn, null); raise exception 'FEHLT: Umbenennen zurückgenommen';
  exception when sqlstate 'VH005' then null; end;
  reset role;
end $$;

rollback;
select 'F133 ok' as result;
