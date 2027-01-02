-- F186: Titel, Situation und Kann-Sätze je Pfad-Schritt (migration-pfad-situation.sql). Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/pfad-situation.sql
begin;

do $$
begin
  -- mit und ohne die Angaben geht
  insert into public.path_templates (id, title, lang, level, goal, steps) values
    ('t-sit', 'Test Situation', 'it', 'A1', 'reise',
     '[{"deck":"d","unit":"1","titel":"Ein Zimmer buchen","situation":"Du kommst abends an.","kann":["Ich kann ein Zimmer buchen.","Ich kann nach dem Preis fragen."]},{"deck":"d","unit":"2"}]');
  begin
    insert into public.path_templates (id, title, lang, level, goal, steps) values ('t-b1', 'T', 'it', 'A1', 'reise', jsonb_build_array(jsonb_build_object('deck','d','unit','1','titel',repeat('a',61))));
    raise exception 'zu langer Titel hätte abgelehnt werden müssen';
  exception when check_violation then null; end;
  begin
    insert into public.path_templates (id, title, lang, level, goal, steps) values ('t-b2', 'T', 'it', 'A1', 'reise', jsonb_build_array(jsonb_build_object('deck','d','unit','1','situation',repeat('a',241))));
    raise exception 'zu lange Situation hätte abgelehnt werden müssen';
  exception when check_violation then null; end;
  begin
    insert into public.path_templates (id, title, lang, level, goal, steps) values ('t-b3', 'T', 'it', 'A1', 'reise', '[{"deck":"d","unit":"1","kann":["1","2","3","4","5","6"]}]');
    raise exception 'sechs Kann-Sätze hätten abgelehnt werden müssen';
  exception when check_violation then null; end;
  begin
    insert into public.path_templates (id, title, lang, level, goal, steps) values ('t-b4', 'T', 'it', 'A1', 'reise', '[{"deck":"d","unit":"1","kann":"Ich kann"}]');
    raise exception 'Kann-Sätze ohne Liste hätten abgelehnt werden müssen';
  exception when check_violation then null; end;
  begin
    insert into public.path_templates (id, title, lang, level, goal, steps) values ('t-b5', 'T', 'it', 'A1', 'reise', '[{"deck":"d","unit":"1","kann":[5]}]');
    raise exception 'Kann-Satz ohne Text hätte abgelehnt werden müssen';
  exception when check_violation then null; end;
  raise notice 'pfad-situation.sql: alles in Ordnung';
end $$;

rollback;
