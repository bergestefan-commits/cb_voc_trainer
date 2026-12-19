-- F30: Test der Ranglisten-Gruppen (Gruppen, Beitritt per Code, ranking(), Grenzen, F72). Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/ranglisten.sql
-- Braucht die lokale Datenbank mit schema.sql (inkl. Ranglisten-Gruppen).
begin;

insert into public.accounts (id, name, type) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'Familie A', 'family'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'Familie B', 'family'),
  ('eeeeeeee-0000-0000-0000-00000000000e', 'Betreiber', 'family');
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'eltern_a@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('a0000000-0000-0000-0000-000000000002', 'kind_a1@test.local',  '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('a0000000-0000-0000-0000-000000000003', 'kind_a2@test.local',  '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000001', 'eltern_b@test.local', '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000002', 'kind_b1@test.local',  '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}'),
  ('e0000000-0000-0000-0000-000000000001', 'betreiber@test.local','{"account_id":"eeeeeeee-0000-0000-0000-00000000000e","role":"kid"}');
update public.profiles set role = 'parent' where username in ('eltern_a', 'eltern_b', 'betreiber');
update public.profiles set is_operator = true where username = 'betreiber';
update public.profiles set display_name = 'KindA1' where username = 'kind_a1';
update public.profiles set display_name = 'KindA2' where username = 'kind_a2';
update public.profiles set display_name = 'KindB1' where username = 'kind_b1';
insert into public.decks (id, name, lang, lang_name, owner_account) values
  ('fr', 'Französisch', 'fr-FR', 'Französisch', 'aaaaaaaa-0000-0000-0000-00000000000a'),
  ('en', 'Englisch',    'en-GB', 'Englisch',    'aaaaaaaa-0000-0000-0000-00000000000a'),
  ('b-privat', 'B privat', 'es-ES', 'Spanisch', 'bbbbbbbb-0000-0000-0000-00000000000b');

do $$
declare
  ea uuid := 'a0000000-0000-0000-0000-000000000001'; ka1 uuid := 'a0000000-0000-0000-0000-000000000002'; ka2 uuid := 'a0000000-0000-0000-0000-000000000003';
  eb uuid := 'b0000000-0000-0000-0000-000000000001'; kb1 uuid := 'b0000000-0000-0000-0000-000000000002'; op uuid := 'e0000000-0000-0000-0000-000000000001';
  acc_a uuid := 'aaaaaaaa-0000-0000-0000-00000000000a'; acc_b uuid := 'bbbbbbbb-0000-0000-0000-00000000000b';
  g uuid; g2 uuid; code text; code2 text; r jsonb; s text; n int; rec record;
  d0 date := current_date;
begin
  -- Punkte: ka1 hat 100 Wortpunkte Französisch + 40 Englisch + 50 Bonus heute, ka2 30 Englisch, kb1 80 Französisch heute und 500 vor 20 Tagen
  insert into public.deck_days (profile_id, datum, deck_id, words, points) values
    (ka1, d0, 'fr', 10, 100), (ka1, d0, 'en', 4, 40), (ka2, d0, 'en', 3, 30), (kb1, d0, 'fr', 8, 80), (kb1, d0 - 20, 'fr', 50, 500);
  insert into public.practice_days (profile_id, datum, words, points) values (ka1, d0, 14, 50);

  -- Ohne Gruppe: nichts
  perform set_config('request.jwt.claims', json_build_object('sub', ka1, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.my_rank_groups(); if n <> 0 then raise exception 'Kind sieht Gruppen ohne Mitgliedschaft'; end if;
  begin perform public.create_rank_group('Kind', null); raise exception 'FEHLT: Kind legt Gruppe an';
  exception when insufficient_privilege then null; end;
  select count(*) into n from public.rank_groups; if n <> 0 then raise exception 'Kind liest rank_groups'; end if;
  select count(*) into n from public.rank_group_members; if n <> 0 then raise exception 'Kind liest rank_group_members'; end if;
  begin insert into public.rank_group_members (group_id, profile_id) values (gen_random_uuid(), ka1); raise exception 'FEHLT: direktes Schreiben';
  exception when insufficient_privilege or foreign_key_violation then null; end;
  reset role;

  -- Eltern A legen Gruppe an (Kind A1, A2 und sich selbst), fremde Person und falsche Namen werden abgelehnt
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  begin perform public.create_rank_group('x', null, array[kb1]); raise exception 'FEHLT: fremde Person';
  exception when insufficient_privilege then null; end;
  begin perform public.create_rank_group('   ', null); raise exception 'FEHLT: leerer Name';
  exception when invalid_parameter_value then null; end;
  begin perform public.create_rank_group(repeat('x', 31), null); raise exception 'FEHLT: Name zu lang';
  exception when invalid_parameter_value then null; end;
  begin perform public.create_rank_group('x', 'b-privat'); raise exception 'FEHLT: unsichtbares Set';
  exception when insufficient_privilege then null; end;
  g := public.create_rank_group('Familie A', null, array[ka1, ka2, ea]);
  g2 := public.create_rank_group('Nur Französisch', 'fr', array[ka1]);
  select count(*) into n from public.rank_groups_of_account(); if n <> 2 then raise exception 'Eltern A sehen % Gruppen', n; end if;
  select join_code into code from public.rank_groups_of_account() where id = g;
  select join_code into code2 from public.rank_groups_of_account() where id = g2;
  if code !~ '^[A-Z0-9]{8}$' then raise exception 'Code-Format: %', code; end if;
  select count(*) into n from public.rank_group_members_of(g); if n <> 3 then raise exception 'Mitglieder: %', n; end if;
  reset role;

  -- Grenze 5 Gruppen pro Konto
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  perform public.create_rank_group('G3', null); perform public.create_rank_group('G4', null); perform public.create_rank_group('G5', null);
  begin perform public.create_rank_group('G6', null); raise exception 'FEHLT: sechste Gruppe';
  exception when program_limit_exceeded then null; end;
  reset role;

  -- Kind A1 sieht beide Gruppen, Kind A2 nur die Familie; ranking: Mitglied ja, Nichtmitglied nein
  perform set_config('request.jwt.claims', json_build_object('sub', ka1, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.my_rank_groups(); if n <> 2 then raise exception 'A1 sieht % Gruppen', n; end if;
  -- Familie (ohne Set): deck_days + Bonus. A1 = 190, A2 = 30, Eltern 0; Reihenfolge nach Wochenpunkten
  select string_agg(display_name || ':' || week_points, ',' order by week_points desc, display_name) into s from public.ranking(g, d0);
  if s <> 'KindA1:190,KindA2:30,' || (select display_name from public.profiles where id = ea) || ':0' then raise exception 'Familie: %', s; end if;
  if (select count(*) from public.ranking(g, d0) where is_me) <> 1 then raise exception 'is_me'; end if;
  -- Gruppe mit Set Französisch: nur deck_days Französisch, kein Bonus
  select string_agg(display_name || ':' || week_points, ',') into s from public.ranking(g2, d0);
  if s <> 'KindA1:100' then raise exception 'Set-Gruppe: %', s; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ka2, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.ranking(g2, d0); if n <> 0 then raise exception 'A2 sieht fremde Gruppe (Nichtmitglied)'; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', kb1, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.ranking(g, d0); if n <> 0 then raise exception 'B1 sieht fremde Gruppe'; end if;
  reset role;

  -- Eltern B: falscher Code, Preview, Beitritt mit Kind B1; eigene Person ja, fremde nein
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  if public.rank_group_preview('ZZZZZZZZ')->>'status' <> 'unbekannt' then raise exception 'Preview falscher Code'; end if;
  r := public.rank_group_preview(lower(code));
  if r->>'status' <> 'ok' or r->>'name' <> 'Familie A' then raise exception 'Preview: %', r; end if;
  begin perform public.join_group_by_code(code, array[ka1]); raise exception 'FEHLT: Beitritt mit fremder Person';
  exception when insufficient_privilege then null; end;
  begin perform public.join_group_by_code(code, '{}'); raise exception 'FEHLT: Beitritt ohne Person';
  exception when invalid_parameter_value then null; end;
  if public.join_group_by_code('YYYYYYYY', array[kb1]) <> 'unbekannt' then raise exception 'Beitritt falscher Code'; end if;
  if public.join_group_by_code(code, array[kb1]) <> 'ok' then raise exception 'Beitritt fehlgeschlagen'; end if;
  if public.join_group_by_code(code, array[kb1]) <> 'ok' then raise exception 'zweiter Beitritt (idempotent)'; end if;
  -- B sieht die Gruppe in der Verwaltung, ohne Code; nur die eigenen Mitglieder
  select join_code into s from public.rank_groups_of_account() where id = g; if s is not null then raise exception 'B sieht den Code'; end if;
  select count(*) into n from public.rank_group_members_of(g); if n <> 1 then raise exception 'B sieht % Mitglieder', n; end if;
  select count(*) into n from public.rank_groups_of_account(); if n <> 1 then raise exception 'B sieht % Gruppen', n; end if;
  begin perform public.update_rank_group(g, 'Gekapert', null, true); raise exception 'FEHLT: B ändert fremde Gruppe';
  exception when insufficient_privilege then null; end;
  begin perform public.regenerate_group_code(g); raise exception 'FEHLT: B erzeugt Code';
  exception when insufficient_privilege then null; end;
  begin perform public.delete_rank_group(g); raise exception 'FEHLT: B löscht fremde Gruppe';
  exception when insufficient_privilege then null; end;
  -- B darf nicht zu einer Gruppe hinzufügen, die es nicht kennt (g2)
  begin perform public.set_group_member(g2, kb1, true); raise exception 'FEHLT: B fügt ohne Code hinzu';
  exception when insufficient_privilege then null; end;
  reset role;
  -- B1 ist Mitglied: sieht die Familie A und alle Wochenpunkte (nur Name, Punkte, Avatar, Titel)
  perform set_config('request.jwt.claims', json_build_object('sub', kb1, 'role', 'authenticated')::text, true); set local role authenticated;
  select string_agg(display_name || ':' || week_points, ',' order by week_points desc, display_name) into s from public.ranking(g, d0);
  if s not like 'KindA1:190,KindB1:80,KindA2:30%' then raise exception 'B1 sieht: %', s; end if;
  select count(*) into n from public.my_rank_groups(); if n <> 1 then raise exception 'B1 sieht % Gruppen', n; end if;
  -- Gesamtpunkte B1 = 580, Woche 80 (die 500 liegen 20 Tage zurück)
  if (select points from public.ranking(g, d0) where is_me) <> 580 then raise exception 'Gesamtpunkte B1'; end if;
  reset role;

  -- Neuer Code macht den alten ungültig, die Mitgliedschaft bleibt
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  s := public.regenerate_group_code(g);
  if s = code then raise exception 'Code unverändert'; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  if public.join_group_by_code(code, array[kb1]) <> 'unbekannt' then raise exception 'alter Code gilt noch'; end if;
  reset role;
  select count(*) into n from public.rank_group_members where group_id = g and profile_id = kb1; if n <> 1 then raise exception 'Mitgliedschaft nach neuem Code weg'; end if;
  code := s;

  -- Fehlversuch-Limit: 10 pro Stunde (schon 3 Fehlversuche von B: unbekannt, Fehler im Beitritt, alter Code)
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  for n in 1..7 loop perform public.rank_group_preview('QQQQQQQQ'); end loop;
  if public.rank_group_preview(code)->>'status' <> 'gesperrt' then raise exception 'FEHLT: Sperre nach 10 Fehlversuchen'; end if;
  if public.join_group_by_code(code, array[kb1]) <> 'gesperrt' then raise exception 'FEHLT: Sperre beim Beitritt'; end if;
  reset role;
  delete from public.share_attempts;

  -- Eigentümer entfernt fremdes Mitglied; B1 kann sich selbst nicht mehr sehen
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.rank_group_members_of(g); if n <> 4 then raise exception 'Eigentümer sieht % Mitglieder', n; end if;
  perform public.set_group_member(g, kb1, false);
  select count(*) into n from public.rank_group_members_of(g); if n <> 3 then raise exception 'Entfernen fehlgeschlagen'; end if;
  reset role;
  -- und wieder beitreten, dann verlässt Eltern B die Gruppe selbst
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  perform public.join_group_by_code(code, array[kb1]);
  begin perform public.set_group_member(g, ka1, false); raise exception 'FEHLT: B entfernt fremdes Mitglied';
  exception when insufficient_privilege then null; end;
  perform public.set_group_member(g, kb1, false);
  select count(*) into n from public.rank_groups_of_account(); if n <> 0 then raise exception 'B sieht Gruppe nach dem Verlassen noch'; end if;
  reset role;

  -- Gruppe ausschalten: keine Rangliste, keine Gruppe in my_rank_groups
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  perform public.update_rank_group(g2, 'Nur Französisch', 'fr', false);
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ka1, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.ranking(g2, d0); if n <> 0 then raise exception 'ausgeschaltete Gruppe liefert Rangliste'; end if;
  select count(*) into n from public.my_rank_groups() where id = g2; if n <> 0 then raise exception 'ausgeschaltete Gruppe in my_rank_groups'; end if;
  reset role;

  -- Mitgliederlimit 30
  delete from public.rank_groups where name in ('G3', 'G4', 'G5');
  insert into auth.users (id, email, raw_app_meta_data)
    select gen_random_uuid(), 'bulk' || i || '@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}' from generate_series(1, 40) i;
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  g := public.create_rank_group('Voll', null, (select array_agg(id) from (select id from public.profiles where username like 'bulk%' limit 30) x));
  begin perform public.set_group_member(g, ka1, true); raise exception 'FEHLT: 31. Mitglied';
  exception when program_limit_exceeded then null; end;
  begin perform public.create_rank_group('Zu viele', null, (select array_agg(id) from public.profiles where username like 'bulk%')); raise exception 'FEHLT: 40 Mitglieder';
  exception when program_limit_exceeded then null; end;
  reset role;

  -- Betreiber liest die Tabellen, andere Eltern nicht
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.rank_groups; if n < 3 then raise exception 'Betreiber sieht % Gruppen', n; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.rank_groups; if n <> 0 then raise exception 'Eltern B lesen rank_groups'; end if;
  reset role;

  -- F72: Verschieben entfernt alle Gruppen
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.move_person(ka1, acc_b);
  reset role;
  if (r->>'groups')::int <> 2 then raise exception 'move_person: verlassene Gruppen %', r; end if;
  select count(*) into n from public.rank_group_members where profile_id = ka1; if n <> 0 then raise exception 'Kind noch Mitglied'; end if;
  -- Hinzufügen des verschobenen Kindes durch die alten Eltern ist nicht mehr möglich
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  begin perform public.set_group_member(g2, ka1, true); raise exception 'FEHLT: altes Konto fügt verschobenes Kind hinzu';
  exception when insufficient_privilege then null; end;
  reset role;

  -- Person löschen entfernt die Mitgliedschaft (on delete cascade)
  delete from public.profiles where id = ka2;
  select count(*) into n from public.rank_group_members where profile_id = ka2; if n <> 0 then raise exception 'Mitgliedschaft nach Löschen'; end if;

  -- Gruppe löschen
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  perform public.delete_rank_group(g);
  reset role;
  select count(*) into n from public.rank_group_members where group_id = g; if n <> 0 then raise exception 'Mitglieder nach Löschen'; end if;

  raise notice 'Alle Prüfungen bestanden.';
end $$;

rollback;
