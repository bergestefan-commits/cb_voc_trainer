-- F106: path_templates.focus und path_done.kind. Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/pfad-gewichtung.sql
begin;
do $$
declare ok boolean;
begin
  if not public.path_focus_ok(null) then raise exception 'null soll gehen'; end if;
  if not public.path_focus_ok('{"lesen":1,"hoeren":2,"schreiben":0}') then raise exception 'gültiger Wert abgelehnt'; end if;
  if public.path_focus_ok('{"lesen":3,"hoeren":1,"schreiben":1}') then raise exception '3 darf nicht gehen'; end if;
  if public.path_focus_ok('{"lesen":1,"hoeren":1}') then raise exception 'fehlender Schlüssel darf nicht gehen'; end if;
  if public.path_focus_ok('{"lesen":1,"hoeren":1,"schreiben":1,"x":1}') then raise exception 'zusätzlicher Schlüssel darf nicht gehen'; end if;
  if public.path_focus_ok('{"lesen":"1","hoeren":1,"schreiben":1}') then raise exception 'Text statt Zahl darf nicht gehen'; end if;
  if public.path_focus_ok('[1,1,1]') then raise exception 'Liste darf nicht gehen'; end if;
  if public.path_focus_ok('{"lesen":1.5,"hoeren":1,"schreiben":1}') then raise exception '1.5 darf nicht gehen'; end if;
end $$;
insert into public.path_templates (id, title, lang, level, goal, steps, focus) values
  ('es-f1', 'F1', 'es', 'A1', 'reise', '[{"deck":"x","unit":"1"}]', '{"lesen":1,"hoeren":2,"schreiben":1}'),
  ('es-f2', 'F2', 'es', 'A1', 'reise', '[{"deck":"x","unit":"1"}]', null);
do $$
begin
  begin
    insert into public.path_templates (id, title, lang, level, goal, steps, focus) values ('es-f3', 'F3', 'es', 'A1', 'reise', '[{"deck":"x","unit":"1"}]', '{"lesen":5,"hoeren":1,"schreiben":1}');
    raise exception 'ungültiges focus wurde gespeichert';
  exception when check_violation then null; end;
end $$;
-- path_done: zweite Runde erlaubt, Unsinn nicht
insert into public.accounts (id, name, type, plan) values ('aaaaaaaa-0000-0000-0000-00000000000a', 'A', 'family', 'free');
insert into auth.users (id, email, raw_app_meta_data) values ('a0000000-0000-0000-0000-000000000009', 'k@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}');
do $$
declare pid uuid;
begin
  insert into public.learning_paths (profile_id, template_id, status) values ('a0000000-0000-0000-0000-000000000009', 'es-f1', 'active') returning id into pid;
  insert into public.path_done (path_id, deck_id, unit, kind) values (pid, 'x', '1', 'dictate2'), (pid, 'x', '1', 'puzzle2'), (pid, 'x', '1', 'check'), (pid, 'x', '1', 'scheck');
  begin insert into public.path_done (path_id, deck_id, unit, kind) values (pid, 'x', '1', 'write'); raise exception 'write darf nicht gehen';
  exception when check_violation then null; end;
end $$;
rollback;
\echo pfad-gewichtung.sql ok
