-- F102: Pfad-Schritte vom Typ "grammatik" mit Erklärung (migration-pfad-grammatik.sql). Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/pfad-grammatik.sql
begin;

do $$
begin
  -- Grammatik-Schritt mit Erklärung geht, ebenso ein Pfad ohne "typ" (wie bisher)
  insert into public.path_templates (id, title, lang, level, goal, steps) values
    ('t-gram', 'Test Grammatik', 'en', 'A1', 'schule',
     '[{"deck":"d","unit":"1"},{"deck":"d","unit":"2","typ":"grammatik","erklaerung":"he/she/it bekommt ein -s."},{"deck":"d","unit":"3","typ":"grammatik"}]');
  -- ein unbekannter Typ wird abgelehnt
  begin
    insert into public.path_templates (id, title, lang, level, goal, steps) values
      ('t-bad1', 'Test', 'en', 'A1', 'schule', '[{"deck":"d","unit":"1","typ":"video"}]');
    raise exception 'unbekannter Typ hätte abgelehnt werden müssen';
  exception when check_violation then null; end;
  -- Erklärung zu lang oder kein Text
  begin
    insert into public.path_templates (id, title, lang, level, goal, steps) values
      ('t-bad2', 'Test', 'en', 'A1', 'schule', jsonb_build_array(jsonb_build_object('deck', 'd', 'unit', '1', 'typ', 'grammatik', 'erklaerung', repeat('a', 601))));
    raise exception 'zu lange Erklärung hätte abgelehnt werden müssen';
  exception when check_violation then null; end;
  begin
    insert into public.path_templates (id, title, lang, level, goal, steps) values
      ('t-bad3', 'Test', 'en', 'A1', 'schule', '[{"deck":"d","unit":"1","typ":"grammatik","erklaerung":5}]');
    raise exception 'Erklärung ohne Text hätte abgelehnt werden müssen';
  exception when check_violation then null; end;
  raise notice 'pfad-grammatik.sql: alles in Ordnung';
end $$;

rollback;
