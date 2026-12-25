-- F87a: Lernpfad (Vorlagen, Pfad pro Person, Grenze des Tarifs). Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/lernpfad.sql
begin;

insert into public.accounts (id, name, type, plan) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'Gratis A', 'family', 'free'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'Beta B', 'family', 'beta'),
  ('eeeeeeee-0000-0000-0000-00000000000e', 'Betreiber', 'family', 'beta');
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'eltern_a@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('a0000000-0000-0000-0000-000000000002', 'kind_a@test.local',   '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000001', 'eltern_b@test.local', '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}'),
  ('e0000000-0000-0000-0000-000000000001', 'betreiber@test.local','{"account_id":"eeeeeeee-0000-0000-0000-00000000000e","role":"kid"}');
update public.profiles set role = 'parent' where username in ('eltern_a', 'eltern_b', 'betreiber');
update public.profiles set is_operator = true where username = 'betreiber';

do $$
declare
  ea uuid := 'a0000000-0000-0000-0000-000000000001'; ka uuid := 'a0000000-0000-0000-0000-000000000002';
  eb uuid := 'b0000000-0000-0000-0000-000000000001'; op uuid := 'e0000000-0000-0000-0000-000000000001';
  n int; j jsonb;
begin
  -- Vorlagen: Eltern dürfen lesen, nicht schreiben; der Betreiber schreibt
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  insert into public.path_templates (id, title, lang, level, goal, steps)
    values ('es-a1-reise', 'Spanisch für die Reise', 'es', 'A1', 'reise', '[{"deck":"d","unit":"1"},{"deck":"d","unit":"2"}]');
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.path_templates; if n <> 1 then raise exception 'Eltern sehen % Vorlagen', n; end if;
  begin
    insert into public.path_templates (id, title, lang, level, goal, steps) values ('x', 'X', 'es', 'A1', 'reise', '[{"deck":"d","unit":"1"}]');
    raise exception 'Eltern konnten eine Vorlage anlegen';
  exception when insufficient_privilege or check_violation then null; end;
  -- Eltern stellen einen Pfad für ihr Kind ein
  insert into public.learning_paths (profile_id, template_id, tempo) values (ka, 'es-a1-reise', 'locker');
  -- zweiter offener Pfad für dieselbe Person geht nicht
  begin
    insert into public.learning_paths (profile_id, template_id) values (ka, 'es-a1-reise');
    raise exception 'zwei offene Pfade';
  exception when unique_violation then null; end;
  -- beenden, dann neu
  update public.learning_paths set status = 'ended' where profile_id = ka;
  insert into public.learning_paths (profile_id, template_id, target_date) values (ka, 'es-a1-reise', current_date + 30);
  -- Grenze: Gratis = 2
  select public.my_path_units() into j; if (j->>'value')::int is distinct from 2 then raise exception 'Gratis-Grenze: %', j; end if;
  reset role;

  -- das Kind liest seinen Pfad, schreibt aber nichts
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.learning_paths where status <> 'ended'; if n <> 1 then raise exception 'Kind sieht % Pfade', n; end if;
  update public.learning_paths set status = 'paused'; get diagnostics n = row_count; if n <> 0 then raise exception 'Kind darf den Pfad ändern'; end if;
  begin
    insert into public.learning_paths (profile_id, template_id, status) values (ka, 'es-a1-reise', 'ended');
    raise exception 'Kind legte einen Pfad an';
  exception when insufficient_privilege then null; end;
  select public.my_path_units() into j; if (j->>'value')::int is distinct from 2 then raise exception 'Kind: Grenze %', j; end if;
  reset role;

  -- fremde Familie sieht und ändert nichts
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.learning_paths; if n <> 0 then raise exception 'Fremde sehen % Pfade', n; end if;
  update public.learning_paths set status = 'paused'; get diagnostics n = row_count; if n <> 0 then raise exception 'Fremde ändern Pfade'; end if;
  select public.my_path_units() into j; if j->'value' <> 'null'::jsonb then raise exception 'Beta: Grenze %', j; end if;
  reset role;

  -- Betreiber: keine Grenze
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  select public.my_path_units() into j; if j->'value' <> 'null'::jsonb then raise exception 'Betreiber: Grenze %', j; end if;
  reset role;
end $$;

rollback;
select 'lernpfad.sql ok' as ergebnis;
