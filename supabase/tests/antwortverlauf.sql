-- F146a: Test des Antwortverlaufs. Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/antwortverlauf.sql
-- Braucht die lokale Datenbank mit schema.sql (inkl. migration-antwortverlauf.sql).
begin;

insert into public.accounts (id, name, type) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'Familie A', 'family'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'Familie B', 'family');
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'eltern_a@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"parent"}'),
  ('a0000000-0000-0000-0000-000000000002', 'kind_a1@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000001', 'eltern_b@test.local', '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"parent"}'),
  ('b0000000-0000-0000-0000-000000000002', 'kind_b1@test.local', '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}');

create temp table t_n (n int);
grant all on t_n to public;

do $$
declare
  ea uuid := 'a0000000-0000-0000-0000-000000000001'; ka uuid := 'a0000000-0000-0000-0000-000000000002';
  eb uuid := 'b0000000-0000-0000-0000-000000000001'; kb uuid := 'b0000000-0000-0000-0000-000000000002';
  n int; ok boolean;
begin
  -- Ohne bestätigte Datenschutz-Version (bestehendes Konto, Version vom 23.12.) wird nichts protokolliert, ohne Fehler
  update public.profiles set consent_version = '2026-12-23' where id = ea;
  select public.answer_log_allowed(ka) into ok; if ok then raise exception 'ohne neue Version erlaubt'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select public.my_answer_log() into ok; if ok then raise exception 'my_answer_log ohne Bestätigung wahr'; end if;
  insert into public.answer_log (id, user_id, word_id, dir, kind, res, answered_at, sess)
    values (gen_random_uuid(), ka, 'w1', 'recall', 'due', 'ok', now(), 1);
  reset role;
  select count(*) into n from public.answer_log where user_id = ka; if n <> 0 then raise exception 'ohne Bestätigung gespeichert: %', n; end if;

  -- Eltern bestätigen: nur Eltern, gültiges Datum
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform public.confirm_privacy('2026-12-29'); raise exception 'Kind darf bestätigen'; exception when sqlstate '42501' then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true);
  begin perform public.confirm_privacy('morgen'); raise exception 'ungültige Version angenommen'; exception when sqlstate '22023' then null; end;
  begin perform public.confirm_privacy('2999-01-01'); raise exception 'Zukunft angenommen'; exception when sqlstate '22023' then null; end;
  perform public.confirm_privacy('2026-12-29');
  reset role;
  select public.answer_log_allowed(ka) into ok; if not ok then raise exception 'nach Bestätigung nicht erlaubt'; end if;

  -- Kind schreibt eigene Zeilen; doppelte Id ist harmlos (ignoreDuplicates), fremde user_id wird abgelehnt
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select public.my_answer_log() into ok; if not ok then raise exception 'my_answer_log nach Bestätigung falsch'; end if;
  insert into public.answer_log (id, user_id, word_id, dir, kind, res, err, given_id, box_before, box_after, gap_days, late_days, rep, ms, sess, pos, tz, answered_at)
    values ('11111111-1111-1111-1111-111111111111', ka, 'w1', 'recall', 'due', 'near', 2, null, 3, 3, 7, 0, 0, 42, 7, 1, 60, now());
  insert into public.answer_log (id, user_id, word_id, dir, kind, res, answered_at, sess)
    values ('11111111-1111-1111-1111-111111111111', ka, 'w1', 'recall', 'due', 'near', now(), 7) on conflict (id) do nothing;
  reset role; update public.profiles set consent_version = '2026-12-29' where id = eb; set local role authenticated;   -- Familie B ist erlaubt, trotzdem darf Kind A nicht für B schreiben
  begin
    insert into public.answer_log (id, user_id, word_id, dir, kind, res, answered_at, sess) values (gen_random_uuid(), kb, 'w1', 'recall', 'due', 'ok', now(), 1);
    raise exception 'fremde Zeile geschrieben';
  exception when sqlstate '42501' then null; end;
  begin
    insert into public.answer_log (id, user_id, word_id, dir, kind, res, answered_at, sess) values (gen_random_uuid(), ka, 'w1', 'recall', 'due', 'maybe', now(), 1);
    raise exception 'ungültiges Ergebnis angenommen';
  exception when check_violation then null; end;
  select count(*) into n from public.answer_log; if n <> 1 then raise exception 'Kind sieht % Zeilen', n; end if;
  begin update public.answer_log set res = 'ok'; raise exception 'Update erlaubt'; exception when insufficient_privilege then null; end;
  begin delete from public.answer_log; raise exception 'Löschen erlaubt'; exception when insufficient_privilege then null; end;

  -- Datumsfenster und Tagesgrenze: still übersprungen, nie ein Fehler
  insert into public.answer_log (id, user_id, word_id, dir, kind, res, answered_at, sess)
    values (gen_random_uuid(), ka, 'w2', 'recall', 'due', 'ok', now() - interval '61 days', 1), (gen_random_uuid(), ka, 'w2', 'recall', 'due', 'ok', now() + interval '3 days', 1),
           (gen_random_uuid(), ka, 'w2', 'recall', 'due', 'ok', now() - interval '59 days', 1);
  select count(*) into n from public.answer_log where word_id = 'w2'; if n <> 1 then raise exception 'Fenster: % statt 1', n; end if;
  insert into public.answer_log (id, user_id, word_id, dir, kind, res, answered_at, sess)
    select gen_random_uuid(), ka, 'w3', 'recognize', 'free', 'ok', now() - interval '1 day', g from generate_series(1, 6100) g;
  select count(*) into n from public.answer_log where word_id = 'w3'; if n >= 6000 or n < 5000 then raise exception 'Tagesgrenze nicht gegriffen: %', n; end if;
  reset role;
  delete from public.answer_log where word_id in ('w2', 'w3');

  -- Eltern lesen die Zeilen ihrer Kinder, fremde Eltern und das Betreiber-Konto nicht
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.answer_log; if n <> 1 then raise exception 'Eltern sehen % statt 1', n; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.answer_log; if n <> 0 then raise exception 'Fremde Eltern sehen %', n; end if;
  begin perform public.delete_answer_log(ka); raise exception 'fremdes Löschen erlaubt'; exception when sqlstate '42501' then null; end;
  begin perform public.set_log_answers(ka, false); raise exception 'fremder Schalter erlaubt'; exception when sqlstate '42501' then null; end;
  reset role;

  -- Schalter: aus = nichts mehr; Löschen durch die Eltern
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.set_log_answers(ka, false);
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.answer_log (id, user_id, word_id, dir, kind, res, answered_at, sess) values (gen_random_uuid(), ka, 'w4', 'recall', 'due', 'ok', now(), 2);
  reset role;
  select count(*) into n from public.answer_log where word_id = 'w4'; if n <> 0 then raise exception 'Schalter aus, trotzdem gespeichert'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select public.delete_answer_log(ka) into n; if n <> 1 then raise exception 'delete_answer_log: %', n; end if;
  reset role;

  -- Aufbewahrung 12 Monate (als Dienstkonto ohne Anmeldung, damit das Datumsfenster der Kinder nicht greift)
  perform set_config('request.jwt.claims', '', true);
  insert into public.answer_log (id, user_id, word_id, dir, kind, res, answered_at, sess)
    values (gen_random_uuid(), ka, 'alt', 'recall', 'due', 'ok', now() - interval '13 months', 1), (gen_random_uuid(), ka, 'neu', 'recall', 'due', 'ok', now() - interval '11 months', 1);
  select public.purge_answer_log() into n; if n <> 1 then raise exception 'purge: %', n; end if;
  select count(*) into n from public.answer_log where word_id = 'neu'; if n <> 1 then raise exception 'purge hat Neues gelöscht'; end if;

  -- Löschen mit dem Konto / der Person (on delete cascade)
  delete from auth.users where id = ka;
  select count(*) into n from public.answer_log where user_id = ka; if n <> 0 then raise exception 'Zeilen nach Löschen der Person übrig'; end if;
end $$;

rollback;
