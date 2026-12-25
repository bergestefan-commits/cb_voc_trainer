-- Eigene Lernpfade der Eltern (Eigentümer, Rechte, Löschschutz). Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/eigene-pfade.sql
begin;

insert into public.accounts (id, name, type, plan) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'Familie A', 'family', 'free'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'Familie B', 'family', 'beta'),
  ('eeeeeeee-0000-0000-0000-00000000000e', 'Betreiber', 'family', 'beta');
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'eltern_a@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('a0000000-0000-0000-0000-000000000002', 'kind_a@test.local',   '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000001', 'eltern_b@test.local', '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000002', 'kind_b@test.local',   '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}'),
  ('e0000000-0000-0000-0000-000000000001', 'betreiber@test.local','{"account_id":"eeeeeeee-0000-0000-0000-00000000000e","role":"kid"}');
update public.profiles set role = 'parent' where username in ('eltern_a', 'eltern_b', 'betreiber');
update public.profiles set is_operator = true where username = 'betreiber';
insert into public.decks (id, name, lang, lang_name, owner_account) values
  ('a-es', 'Spanisch A', 'es-ES', 'Spanisch', 'aaaaaaaa-0000-0000-0000-00000000000a'),
  ('b-es', 'Spanisch B', 'es-ES', 'Spanisch', 'bbbbbbbb-0000-0000-0000-00000000000b');

do $$
declare
  ea uuid := 'a0000000-0000-0000-0000-000000000001'; ka uuid := 'a0000000-0000-0000-0000-000000000002';
  eb uuid := 'b0000000-0000-0000-0000-000000000001'; kb uuid := 'b0000000-0000-0000-0000-000000000002';
  op uuid := 'e0000000-0000-0000-0000-000000000001';
  n int; i int;
begin
  -- zentraler Pfad (Betreiber)
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  insert into public.path_templates (id, title, lang, level, goal, steps, sort) values ('es-zentral', 'Zentral', 'es', 'A1', 'reise', '[{"deck":"a-es","unit":"1"}]', 5);
  begin  -- für Familien reserviertes Id-Muster
    insert into public.path_templates (id, title, lang, steps) values ('eaaaa-x', 'X', 'es', '[{"deck":"a-es","unit":"1"}]');
    raise exception 'FEHLT: zentraler Pfad mit reserviertem Id-Muster';
  exception when check_violation then null; end;
  reset role;

  -- Familie A legt einen eigenen Pfad an (ohne Level und Ziel)
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  insert into public.path_templates (id, title, lang, steps, owner_account)
    values ('eaaaa-schule', 'Schule', 'es', '[{"deck":"a-es","unit":"1"},{"deck":"a-es","unit":"2"}]', 'aaaaaaaa-0000-0000-0000-00000000000a');
  begin  -- zentral anlegen geht nicht
    insert into public.path_templates (id, title, lang, steps) values ('zentral-a', 'Z', 'es', '[{"deck":"a-es","unit":"1"}]');
    raise exception 'FEHLT: Eltern legen zentralen Pfad an';
  exception when insufficient_privilege then null; end;
  begin  -- für ein fremdes Konto anlegen geht nicht
    insert into public.path_templates (id, title, lang, steps, owner_account)
      values ('ebbbb-x', 'X', 'es', '[{"deck":"a-es","unit":"1"}]', 'bbbbbbbb-0000-0000-0000-00000000000b');
    raise exception 'FEHLT: Pfad für fremdes Konto';
  exception when insufficient_privilege then null; end;
  begin  -- Id ohne Konto-Präfix
    insert into public.path_templates (id, title, lang, steps, owner_account)
      values ('falsch', 'X', 'es', '[{"deck":"a-es","unit":"1"}]', 'aaaaaaaa-0000-0000-0000-00000000000a');
    raise exception 'FEHLT: Id ohne Präfix';
  exception when check_violation then null; end;
  begin  -- fremdes Set (privat bei Familie B)
    insert into public.path_templates (id, title, lang, steps, owner_account)
      values ('eaaaa-fremd', 'X', 'es', '[{"deck":"b-es","unit":"1"}]', 'aaaaaaaa-0000-0000-0000-00000000000a');
    raise exception 'FEHLT: fremdes Set im Pfad';
  exception when insufficient_privilege then null; end;
  begin  -- dieselbe Unit zweimal
    insert into public.path_templates (id, title, lang, steps, owner_account)
      values ('eaaaa-doppelt', 'X', 'es', '[{"deck":"a-es","unit":"1"},{"deck":"a-es","unit":"1"}]', 'aaaaaaaa-0000-0000-0000-00000000000a');
    raise exception 'FEHLT: doppelte Unit';
  exception when check_violation then null; end;
  begin  -- Grammatik wird noch nicht angenommen
    insert into public.path_templates (id, title, lang, steps, owner_account)
      values ('eaaaa-gram', 'X', 'es', '[{"deck":"a-es","unit":"1","typ":"grammatik"}]', 'aaaaaaaa-0000-0000-0000-00000000000a');
    raise exception 'FEHLT: Grammatik-Schritt';
  exception when check_violation then null; end;
  -- ändern: Titel und Schritte ja, Eigentümer und Id nein
  update public.path_templates set title = 'Schule 7. Klasse', steps = '[{"deck":"a-es","unit":"2"},{"deck":"a-es","unit":"1"}]' where id = 'eaaaa-schule';
  get diagnostics n = row_count; if n <> 1 then raise exception 'Eigener Pfad nicht änderbar'; end if;
  begin update public.path_templates set owner_account = null where id = 'eaaaa-schule'; raise exception 'FEHLT: Eigentümer geändert';
  exception when insufficient_privilege then null; end;
  -- zentralen Pfad ändern oder löschen geht nicht (still: keine Zeile)
  update public.path_templates set title = 'gehackt' where id = 'es-zentral'; get diagnostics n = row_count; if n <> 0 then raise exception 'Eltern ändern zentralen Pfad'; end if;
  delete from public.path_templates where id = 'es-zentral'; get diagnostics n = row_count; if n <> 0 then raise exception 'Eltern löschen zentralen Pfad'; end if;
  -- sieht zentral und eigen
  select count(*) into n from public.path_templates; if n <> 2 then raise exception 'Familie A sieht % Pfade (soll 2)', n; end if;
  -- Pfade für das Kind starten: eigener und zentraler
  insert into public.learning_paths (profile_id, template_id) values (ka, 'eaaaa-schule');
  reset role;

  -- Familie B sieht den eigenen Pfad von A nicht, kann ihn nicht starten, ändern, löschen
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.path_templates; if n <> 1 then raise exception 'Familie B sieht % Pfade (soll 1)', n; end if;
  begin insert into public.learning_paths (profile_id, template_id) values (kb, 'eaaaa-schule'); raise exception 'FEHLT: fremden Pfad gestartet';
  exception when insufficient_privilege then null; end;
  update public.path_templates set title = 'x' where id = 'eaaaa-schule'; get diagnostics n = row_count; if n <> 0 then raise exception 'B ändert Pfad von A'; end if;
  delete from public.path_templates where id = 'eaaaa-schule'; get diagnostics n = row_count; if n <> 0 then raise exception 'B löscht Pfad von A'; end if;
  insert into public.learning_paths (profile_id, template_id) values (kb, 'es-zentral');   -- zentral geht
  reset role;

  -- Betreiber sieht die privaten Pfade der Familien nicht
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.path_templates; if n <> 1 then raise exception 'Betreiber sieht % Pfade (soll 1, nur zentral)', n; end if;
  reset role;

  -- das Kind liest den eigenen Pfad seiner Familie, schreibt nichts
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.path_templates where id = 'eaaaa-schule'; if n <> 1 then raise exception 'Kind sieht den Familien-Pfad nicht'; end if;
  update public.path_templates set title = 'x'; get diagnostics n = row_count; if n <> 0 then raise exception 'Kind ändert Pfade'; end if;
  begin
    insert into public.path_templates (id, title, lang, steps, owner_account) values ('eaaaa-kind', 'X', 'es', '[{"deck":"a-es","unit":"1"}]', 'aaaaaaaa-0000-0000-0000-00000000000a');
    raise exception 'FEHLT: Kind legt Pfad an';
  exception when insufficient_privilege then null; end;
  reset role;

  -- Löschen: nicht, solange der Pfad läuft
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  begin delete from public.path_templates where id = 'eaaaa-schule'; raise exception 'FEHLT: laufender Pfad gelöscht';
  exception when restrict_violation then null; end;
  update public.learning_paths set status = 'paused' where profile_id = ka;
  begin delete from public.path_templates where id = 'eaaaa-schule'; raise exception 'FEHLT: pausierter Pfad gelöscht';
  exception when restrict_violation then null; end;
  update public.learning_paths set status = 'ended' where profile_id = ka;
  delete from public.path_templates where id = 'eaaaa-schule'; get diagnostics n = row_count; if n <> 1 then raise exception 'Beendeter Pfad nicht löschbar'; end if;
  select count(*) into n from public.learning_paths where profile_id = ka; if n <> 0 then raise exception 'Beendete Pfade bleiben stehen'; end if;
  -- höchstens 20 eigene Pfade
  for i in 1..20 loop
    insert into public.path_templates (id, title, lang, steps, owner_account)
      values ('eaaaa-p' || i, 'P' || i, 'es', '[{"deck":"a-es","unit":"1"}]', 'aaaaaaaa-0000-0000-0000-00000000000a');
  end loop;
  begin
    insert into public.path_templates (id, title, lang, steps, owner_account) values ('eaaaa-p21', 'P', 'es', '[{"deck":"a-es","unit":"1"}]', 'aaaaaaaa-0000-0000-0000-00000000000a');
    raise exception 'FEHLT: mehr als 20 eigene Pfade';
  exception when check_violation then null; end;
  reset role;

  -- Konto löschen räumt auf (Kaskade), auch mit laufendem Pfad: die Löschsperre gilt nur für direktes Löschen
  perform set_config('request.jwt.claims', '', true);
  insert into public.accounts (id, name, type, plan) values ('cccccccc-0000-0000-0000-00000000000c', 'Leer', 'family', 'beta');
  insert into public.path_templates (id, title, lang, steps, owner_account) values ('ecccc-x', 'C', 'es', '[{"deck":"a-es","unit":"1"}]', 'cccccccc-0000-0000-0000-00000000000c');
  update public.learning_paths set status = 'ended' where profile_id = kb;
  insert into public.learning_paths (profile_id, template_id) values (kb, 'ecccc-x');
  delete from public.accounts where id = 'cccccccc-0000-0000-0000-00000000000c';
  select count(*) into n from public.path_templates where id = 'ecccc-x'; if n <> 0 then raise exception 'Pfad bleibt nach Konto-Löschung'; end if;
end $$;

rollback;
select 'eigene-pfade.sql ok' as ergebnis;
