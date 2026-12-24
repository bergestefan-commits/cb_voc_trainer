-- F87c: path_done (erledigte Übungsschritte im Lernpfad). Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/pfad-schritte.sql
begin;
insert into public.accounts (id, name, type, plan) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'A', 'family', 'beta'), ('bbbbbbbb-0000-0000-0000-00000000000b', 'B', 'family', 'beta');
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'eltern_a@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('a0000000-0000-0000-0000-000000000002', 'kind_a@test.local',   '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000001', 'eltern_b@test.local', '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}');
update public.profiles set role = 'parent' where username in ('eltern_a', 'eltern_b');
insert into public.path_templates (id, title, lang, level, goal, steps) values ('t', 'T', 'es', 'A1', 'reise', '[{"deck":"d","unit":"1"}]');
insert into public.learning_paths (id, profile_id, template_id) values ('11111111-1111-1111-1111-111111111111', 'a0000000-0000-0000-0000-000000000002', 't');

do $$
declare ka uuid := 'a0000000-0000-0000-0000-000000000002'; ea uuid := 'a0000000-0000-0000-0000-000000000001'; eb uuid := 'b0000000-0000-0000-0000-000000000001';
  pid uuid := '11111111-1111-1111-1111-111111111111'; n int;
begin
  -- das Kind meldet einen Schritt, doppelt melden ist harmlos (Upsert mit ignoreDuplicates)
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true); set local role authenticated;
  insert into public.path_done (path_id, deck_id, unit, kind) values (pid, 'd', '1', 'dictate') on conflict do nothing;
  insert into public.path_done (path_id, deck_id, unit, kind) values (pid, 'd', '1', 'dictate') on conflict do nothing;
  select count(*) into n from public.path_done; if n <> 1 then raise exception 'Kind sieht % Schritte', n; end if;
  begin insert into public.path_done (path_id, deck_id, unit, kind) values (pid, 'd', '1', 'woerter'); raise exception 'falsche Art angenommen';
  exception when check_violation then null; end;
  reset role;
  -- Eltern lesen, schreiben nicht
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.path_done; if n <> 1 then raise exception 'Eltern sehen % Schritte', n; end if;
  begin insert into public.path_done (path_id, deck_id, unit, kind) values (pid, 'd', '1', 'puzzle'); raise exception 'Eltern schrieben für das Kind';
  exception when insufficient_privilege then null; end;
  reset role;
  -- fremde Familie sieht und schreibt nichts
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.path_done; if n <> 0 then raise exception 'Fremde sehen % Schritte', n; end if;
  begin insert into public.path_done (path_id, deck_id, unit, kind) values (pid, 'd', '2', 'puzzle'); raise exception 'Fremde schrieben';
  exception when insufficient_privilege then null; end;
  reset role;
  -- Pfad löschen nimmt die Schritte mit
  delete from public.learning_paths where id = pid;
  select count(*) into n from public.path_done; if n <> 0 then raise exception 'Schritte blieben stehen'; end if;
end $$;
rollback;
select 'pfad-schritte.sql ok' as ergebnis;
