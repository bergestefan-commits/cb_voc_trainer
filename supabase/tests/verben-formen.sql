-- F158: Test von migration-verben-formen.sql. Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/verben-formen.sql
-- Braucht die lokale Datenbank mit schema.sql; die Migration wird hier ein zweites Mal ausgeführt (Datenschritt nur beim ersten Lauf).
begin;

insert into public.accounts (id, name, type) values ('aaaaaaaa-0000-0000-0000-00000000000a', 'Familie A', 'family');
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000002', 'kind_a1@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}');
insert into public.decks (id, name, lang, lang_name) values ('d-vf', 'Verben', 'en-GB', 'Englisch');
insert into public.vocab (id, deck, unit, en, de, past, participle, sort) values ('vf-go', 'd-vf', '1', 'go', 'gehen', 'went', 'gone', 1);
insert into public.vocab (id, deck, unit, en, de, past, participle, sort) values ('vf-be', 'd-vf', '1', 'be', 'sein', 'was / were', 'been', 3);
insert into public.vocab (id, deck, unit, en, de, sort) values ('vf-dog', 'd-vf', '1', 'dog', 'Hund', 2);

do $$
declare k uuid := 'a0000000-0000-0000-0000-000000000002'; n int; b int;
begin
  -- 'forms' ist erlaubt, andere Richtungen nicht
  insert into public.progress (user_id, word_id, direction, box, last_seen) values (k, 'vf-go', 'forms', 2, now());
  begin
    insert into public.progress (user_id, word_id, direction, box, last_seen) values (k, 'vf-go', 'xyz', 1, now());
    raise exception 'unbekannte Richtung hätte abgelehnt werden müssen';
  exception when check_violation then null; end;
  -- Datenschritt: Prüfregel zurücksetzen, Lernstand der alten Art anlegen, Migration erneut laufen lassen
  delete from public.progress where direction = 'forms';   -- auch auf einer schon migrierten Datenbank (alte Regel ließe sich sonst nicht setzen; alles wird zurückgerollt)
  delete from public.progress where user_id = k;
  alter table public.progress drop constraint progress_direction_check;
  alter table public.progress add constraint progress_direction_check check (direction in ('recognize', 'recall'));
  insert into public.progress (user_id, word_id, direction, box, right_count, wrong_count, last_seen) values
    (k, 'vf-go', 'recall', 5, 7, 1, now() - interval '3 days'), (k, 'vf-go', 'recognize', 6, 2, 0, now() - interval '3 days'),
    (k, 'vf-dog', 'recall', 5, 4, 0, now()),
    (k, 'vf-be', 'recall', 6, 9, 0, now() - interval '3 days');
end $$;

\ir ../migration-verben-formen.sql

do $$
declare k uuid := 'a0000000-0000-0000-0000-000000000002'; b int; r int; n int;
begin
  select box, right_count into b, r from public.progress where user_id = k and word_id = 'vf-go' and direction = 'forms';
  if b is distinct from 5 or r is distinct from 7 then raise exception 'Formen übernehmen den Stand von Schreiben, ist % / %', b, r; end if;
  select box into b from public.progress where user_id = k and word_id = 'vf-go' and direction = 'recall';
  if b is distinct from 5 then raise exception 'Schreiben der Grundform behält seine Stufe, ist %', b; end if;
  select box into b from public.progress where user_id = k and word_id = 'vf-go' and direction = 'recognize';
  if b is distinct from 6 then raise exception 'Erkennen bleibt unverändert'; end if;
  select box into b from public.progress where user_id = k and word_id = 'vf-dog' and direction = 'recall';
  if b is distinct from 5 then raise exception 'Wörter ohne Formen bleiben unverändert'; end if;
  select count(*) into n from public.progress where user_id = k and word_id = 'vf-dog' and direction = 'forms';
  if n <> 0 then raise exception 'Wörter ohne Formen bekommen keine Formen-Zeile'; end if;
  select box into b from public.progress where user_id = k and word_id = 'vf-be' and direction = 'forms';
  if b is distinct from 6 then raise exception 'gelernte Verben bleiben gelernt (Formen), ist %', b; end if;
  select box into b from public.progress where user_id = k and word_id = 'vf-be' and direction = 'recall';
  if b is distinct from 6 then raise exception 'gelernte Grundform behält Stufe 6, ist %', b; end if;
  -- zweiter Lauf ändert nichts mehr
  update public.progress set box = 3 where user_id = k and word_id = 'vf-go' and direction = 'recall';
end $$;

\ir ../migration-verben-formen.sql

do $$
declare k uuid := 'a0000000-0000-0000-0000-000000000002'; b int;
begin
  select box into b from public.progress where user_id = k and word_id = 'vf-go' and direction = 'recall';
  if b is distinct from 3 then raise exception 'zweiter Lauf hat den Datenschritt wiederholt'; end if;
  if to_regclass('public.answer_log') is not null and not exists (select 1 from pg_constraint where conrelid = 'public.answer_log'::regclass and pg_get_constraintdef(oid) like '%forms%') then
    raise exception 'answer_log erlaubt die Richtung forms nicht';
  end if;
  raise notice 'verben-formen.sql: alles in Ordnung';
end $$;

rollback;
