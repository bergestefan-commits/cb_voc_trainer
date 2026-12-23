-- F28: Test der Plausibilitätsgrenzen für deck_days und practice_days. Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/ranglisten-grenzen.sql
-- Braucht die lokale Datenbank mit schema.sql (inkl. migration-ranglisten-grenzen.sql).
begin;

insert into public.accounts (id, name, type) values ('aaaaaaaa-0000-0000-0000-00000000000a', 'Familie A', 'family');
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000002', 'kind_a1@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}');
insert into public.decks (id, name, lang, lang_name, owner_account) values
  ('fr', 'Französisch', 'fr-FR', 'Französisch', 'aaaaaaaa-0000-0000-0000-00000000000a');

do $$
declare
  k uuid := 'a0000000-0000-0000-0000-000000000002'; d0 date := current_date; r record; n int;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', k, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- Ehrlicher Tag: unverändert gespeichert (10 Antworten, 130 Punkte, auch genau am Limit 15 je Antwort)
  insert into public.deck_days (profile_id, datum, deck_id, words, points) values (k, d0, 'fr', 10, 130);
  select * into r from public.deck_days where profile_id = k and datum = d0; if r.words <> 10 or r.points <> 130 then raise exception 'Ehrlicher Tag verändert: % %', r.words, r.points; end if;
  update public.deck_days set words = 20, points = 300 where profile_id = k and datum = d0;
  select * into r from public.deck_days where profile_id = k and datum = d0; if r.words <> 20 or r.points <> 300 then raise exception 'Ehrliches Update verändert: % %', r.words, r.points; end if;

  -- Erfundene Punkte werden gekappt, kein Fehler (sonst bliebe die Warteschlange hängen)
  update public.deck_days set words = 20, points = 1000000 where profile_id = k and datum = d0;
  select * into r from public.deck_days where profile_id = k and datum = d0; if r.words <> 20 or r.points <> 300 then raise exception 'Punkte nicht gekappt: % %', r.words, r.points; end if;
  -- Erfundene Antworten werden auf 2000 gekappt, Punkte dann auf 30000
  update public.deck_days set words = 999999, points = 999999999 where profile_id = k and datum = d0;
  select * into r from public.deck_days where profile_id = k and datum = d0; if r.words <> 2000 or r.points <> 30000 then raise exception 'Antworten nicht gekappt: % %', r.words, r.points; end if;
  -- Zeile mit erfundenem Wert beim Einfügen (anderes Set/Tag)
  insert into public.deck_days (profile_id, datum, deck_id, words, points) values (k, d0 - 1, 'fr', 5000, 5000000)
    on conflict (profile_id, datum, deck_id) do update set words = excluded.words, points = excluded.points;
  select * into r from public.deck_days where profile_id = k and datum = d0 - 1; if r.words <> 2000 or r.points <> 30000 then raise exception 'Insert nicht gekappt: % %', r.words, r.points; end if;

  -- Datumsfenster: 60 Tage zurück und morgen sind erlaubt, davor/danach wird übersprungen (ohne Fehler, auch im Upsert)
  insert into public.deck_days (profile_id, datum, deck_id, words, points) values (k, d0 - 60, 'fr', 1, 10), (k, d0 + 1, 'fr', 1, 10);
  select count(*) into n from public.deck_days where profile_id = k and datum in (d0 - 60, d0 + 1); if n <> 2 then raise exception 'Fenster-Rand abgelehnt: %', n; end if;
  insert into public.deck_days (profile_id, datum, deck_id, words, points) values (k, d0 - 61, 'fr', 1, 10), (k, d0 + 2, 'fr', 1, 10), (k, d0 - 3650, 'fr', 1, 10)
    on conflict (profile_id, datum, deck_id) do update set words = excluded.words, points = excluded.points;
  select count(*) into n from public.deck_days where profile_id = k and datum in (d0 - 61, d0 + 2, d0 - 3650); if n <> 0 then raise exception 'Datum außerhalb angenommen: %', n; end if;
  -- ein Upload mit gültigen und ungültigen Zeilen gelingt trotzdem für die gültigen
  insert into public.deck_days (profile_id, datum, deck_id, words, points) values (k, d0 - 2, 'fr', 3, 30), (k, d0 + 40, 'fr', 3, 30);
  select count(*) into n from public.deck_days where profile_id = k and datum = d0 - 2; if n <> 1 then raise exception 'gültige Zeile verloren'; end if;
  -- Datum einer vorhandenen Zeile ins Unmögliche verschieben: Update wird übersprungen, Zeile bleibt
  update public.deck_days set datum = d0 + 30 where profile_id = k and datum = d0 - 2;
  select count(*) into n from public.deck_days where profile_id = k and datum = d0 - 2; if n <> 1 then raise exception 'Datum verschoben'; end if;

  -- practice_days: Bonus bleibt per Constraint 0 oder 50, Datumsfenster gilt auch hier
  insert into public.practice_days (profile_id, datum, words, points) values (k, d0, 14, 50);
  insert into public.practice_days (profile_id, datum, words, points) values (k, d0 - 400, 14, 50), (k, d0 + 5, 14, 50);
  select count(*) into n from public.practice_days where profile_id = k; if n <> 1 then raise exception 'practice_days: % Zeilen', n; end if;
  begin insert into public.practice_days (profile_id, datum, words, points) values (k, d0 - 1, 14, 5000); raise exception 'FEHLT: Bonus 5000';
  exception when check_violation then null; end;

  -- Bereits vorhandene (alte) Werte über dem Limit werden nie verkleinert: Zeile als Betreiber/ohne Anmeldung angelegt
  reset role; perform set_config('request.jwt.claims', '', true);
  insert into public.deck_days (profile_id, datum, deck_id, words, points) values (k, d0 - 5, 'fr', 0, 800);
  select * into r from public.deck_days where profile_id = k and datum = d0 - 5; if r.points <> 800 then raise exception 'Nicht angemeldeter Schreibzugriff verändert'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', k, 'role', 'authenticated')::text, true); set local role authenticated;
  update public.deck_days set words = 0, points = 800 where profile_id = k and datum = d0 - 5;
  select * into r from public.deck_days where profile_id = k and datum = d0 - 5; if r.points <> 800 then raise exception 'Alter Wert verkleinert: %', r.points; end if;
  update public.deck_days set words = 10, points = 900 where profile_id = k and datum = d0 - 5;
  select * into r from public.deck_days where profile_id = k and datum = d0 - 5; if r.points <> 800 then raise exception 'Alter Wert nicht gehalten: %', r.points; end if;
  reset role;
end $$;

select 'ok: ranglisten-grenzen' as ergebnis;
rollback;
