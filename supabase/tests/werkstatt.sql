-- F70: Test für Starter-Sets, Angaben zum Set und Anbietername. Ändert nichts (alles in einer Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/werkstatt.sql
-- Braucht die lokale Datenbank mit schema.sql (Rolle "authenticated", Schema "auth").
begin;

insert into public.accounts (id, name) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'Test A'),
  ('eeeeeeee-0000-0000-0000-00000000000e', 'Betreiber');
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'eltern_a@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('e0000000-0000-0000-0000-000000000001', 'betreiber@test.local','{"account_id":"eeeeeeee-0000-0000-0000-00000000000e","role":"kid"}');
update public.profiles set role = 'parent' where username in ('eltern_a', 'betreiber');
update public.profiles set is_operator = true where username = 'betreiber';

do $$
declare
  ea uuid := 'a0000000-0000-0000-0000-000000000001';
  op uuid := 'e0000000-0000-0000-0000-000000000001';
  acc_a uuid := 'aaaaaaaa-0000-0000-0000-00000000000a';
  acc_o uuid := 'eeeeeeee-0000-0000-0000-00000000000e';
  r text; n int;
begin
  -- Anbietername: Standard, alle lesen, nur der Betreiber ändert
  if (select publisher_name from public.app_settings) <> 'Vokabelheft' then raise exception 'Standardname fehlt'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  select publisher_name into r from public.app_settings; if r <> 'Vokabelheft' then raise exception 'Eltern können den Namen nicht lesen'; end if;
  update public.app_settings set publisher_name = 'Eltern'; get diagnostics n = row_count;
  if n <> 0 then raise exception 'FEHLT: Eltern ändern den Anbieternamen'; end if;

  -- Eltern: Angaben zum Set ja, starter/reviewed_at nein
  insert into public.decks (id, name, lang, lang_name, owner_account, level, topic, audience)
    values ('a1-essen', 'Essen', 'es-ES', 'Spanisch', acc_a, 'A1', 'Essen und Trinken', 'kinder');
  begin insert into public.decks (id, name, owner_account, starter) values ('a1-x', 'X', acc_a, true); raise exception 'FEHLT: Eltern legen Starter-Set an';
  exception when insufficient_privilege then null; end;
  begin update public.decks set starter = true where id = 'a1-essen'; raise exception 'FEHLT: Eltern setzen starter';
  exception when insufficient_privilege then null; end;
  begin update public.decks set reviewed_at = now() where id = 'a1-essen'; raise exception 'FEHLT: Eltern setzen reviewed_at';
  exception when insufficient_privilege then null; end;
  begin update public.decks set level = 'C2' where id = 'a1-essen'; raise exception 'FEHLT: ungültiges Niveau';
  exception when check_violation then null; end;
  reset role;

  -- Betreiber: Name ändern, Set veröffentlichen als Starter
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  update public.app_settings set publisher_name = 'Neuer Name'; get diagnostics n = row_count;
  if n <> 1 then raise exception 'Betreiber kann den Anbieternamen nicht ändern'; end if;
  insert into public.decks (id, name, lang, lang_name, owner_account, level, topic, audience)
    values ('e1-farben', 'Farben', 'fr-FR', 'Französisch', acc_o, 'A1', 'Farben', 'kinder');
  update public.decks set starter = true, reviewed_at = now() where id = 'e1-farben';
  if (select starter from public.decks where id = 'e1-farben') then raise exception 'Privates Set darf kein Starter-Set sein'; end if;
  update public.decks set share_status = 'approved', starter = true, reviewed_at = now() where id = 'e1-farben';
  if (select visibility from public.decks where id = 'e1-farben') <> 'shared' then raise exception 'Freigabe setzt shared nicht'; end if;
  if not (select starter from public.decks where id = 'e1-farben') then raise exception 'Starter-Set nicht gesetzt'; end if;
  reset role;

  -- Familie A sieht das Starter-Set (lesen), Zurückziehen macht es wieder privat und kein Starter mehr
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.decks where id = 'e1-farben' and starter; if n <> 1 then raise exception 'Familie A sieht das Starter-Set nicht'; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  update public.decks set share_status = 'none' where id = 'e1-farben';
  if (select starter from public.decks where id = 'e1-farben') then raise exception 'Zurückgezogenes Set bleibt Starter-Set'; end if;
  reset role;

  raise notice 'Alle Prüfungen bestanden.';
end $$;

rollback;
