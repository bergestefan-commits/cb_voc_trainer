-- F165: Verständnisfragen zu Geschichten (stories.questions, migration-geschichten-fragen.sql). Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/geschichten-fragen.sql
begin;

insert into public.decks (id, name, lang, lang_name) values ('d-story', 'Geschichten', 'en-GB', 'Englisch');

do $$
declare q jsonb := '[{"q":"Who has a dog?","options":["Tom","Anna","Max"],"answer":0,"quote":"Tom has a dog."}]';
begin
  insert into public.stories (deck_id, unit, title, text, text_de) values ('d-story', '1', 'Ohne Fragen', 'Tom has a dog.', 'Tom hat einen Hund.');   -- alte Geschichten gehen weiter
  insert into public.stories (deck_id, unit, title, text, text_de, questions) values ('d-story', '2', 'Mit Fragen', 'Tom has a dog.', 'Tom hat einen Hund.', q);
  begin
    insert into public.stories (deck_id, unit, title, text, questions) values ('d-story', '3', 'x', 'y', '{"q":"kein Array"}');
    raise exception 'Fragen, die keine Liste sind, hätten abgelehnt werden müssen';
  exception when check_violation then null; end;
  begin
    insert into public.stories (deck_id, unit, title, text, questions) values ('d-story', '3', 'x', 'y', '[]');
    raise exception 'eine leere Liste hätte abgelehnt werden müssen';
  exception when check_violation then null; end;
  begin
    insert into public.stories (deck_id, unit, title, text, questions) values ('d-story', '3', 'x', 'y', (select jsonb_agg(q->0) from generate_series(1, 6)));
    raise exception 'sechs Fragen hätten abgelehnt werden müssen';
  exception when check_violation then null; end;
  update public.stories set questions = null where unit = '2';   -- Fragen lassen sich wieder entfernen
  raise notice 'geschichten-fragen.sql: alles in Ordnung';
end $$;

rollback;
