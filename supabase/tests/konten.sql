-- F41: Test der Zugriffsregeln mit zwei Konten. Ändert nichts (alles in einer Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/konten.sql
-- Braucht die lokale Datenbank mit schema.sql (Rolle "authenticated", Schema "auth").
begin;

-- Testdaten als postgres. Konten A und B, je Elternteil und Kind, dazu Betreiber (gehört zu A) und ein Set.
insert into public.accounts (id, name) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'Test A'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'Test B');
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'eltern_a@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('a0000000-0000-0000-0000-000000000002', 'kind_a@test.local',   '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000001', 'eltern_b@test.local', '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000002', 'kind_b@test.local',   '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}'),
  ('c0000000-0000-0000-0000-000000000001', 'betreiber@test.local','{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}');
update public.profiles set role = 'parent' where username in ('eltern_a', 'eltern_b', 'betreiber');
update public.profiles set is_operator = true where username = 'betreiber';
insert into public.decks (id, name, lang, lang_name) values ('t-set', 'Testset', 'en-GB', 'Englisch');
-- Seit F42 sieht nur der Eigentümer ein Set; hier ist es für alle freigegeben (wie die Tests unten es erwarten).
update public.decks set share_status = 'approved' where id = 't-set';
insert into public.vocab (id, deck, unit, en, de) values ('t-w1', 't-set', '1', 'cat', 'Katze');
insert into public.progress (user_id, word_id, direction, box) values
  ('a0000000-0000-0000-0000-000000000002', 't-w1', 'recognize', 1),
  ('b0000000-0000-0000-0000-000000000002', 't-w1', 'recognize', 1);
insert into public.practice_days (profile_id, datum) values
  ('a0000000-0000-0000-0000-000000000002', current_date),
  ('b0000000-0000-0000-0000-000000000002', current_date);
insert into public.deck_access (user_id, deck_id) values ('b0000000-0000-0000-0000-000000000002', 't-set');
-- F30: Rangliste hängt an Gruppen. Konto A hat eine Gruppe mit Kind A, Konto B eine mit Kind B.
insert into public.rank_groups (id, name, owner_account, join_code) values
  ('a1111111-0000-0000-0000-000000000001', 'Gruppe A', 'aaaaaaaa-0000-0000-0000-00000000000a', 'AAAAAAAA'),
  ('b1111111-0000-0000-0000-000000000001', 'Gruppe B', 'bbbbbbbb-0000-0000-0000-00000000000b', 'BBBBBBBB');
insert into public.rank_group_members (group_id, profile_id) values
  ('a1111111-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002'),
  ('b1111111-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-000000000002');

do $$
declare
  ea uuid := 'a0000000-0000-0000-0000-000000000001'; ka uuid := 'a0000000-0000-0000-0000-000000000002';
  eb uuid := 'b0000000-0000-0000-0000-000000000001'; kb uuid := 'b0000000-0000-0000-0000-000000000002';
  op uuid := 'c0000000-0000-0000-0000-000000000001';
  n int;
begin
  -- Elternteil A
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  execute 'select count(*) from (' || $q$select 1 from public.profiles where username in ('eltern_a','kind_a','betreiber')$q$ || ') s' into n;
  if n <> 3 then raise exception 'Elternteil A sollte die 3 Personen aus Konto A sehen, sieht %', n; end if;
  execute 'select count(*) from (' || $q$select 1 from public.profiles where username in ('eltern_b','kind_b')$q$ || ') s' into n;
  if n <> 0 then raise exception 'Elternteil A sieht % Personen aus Konto B', n; end if;
  execute 'select count(*) from (' || 'select 1 from public.progress' || ') s' into n;
  if n <> 1 then raise exception 'Elternteil A sollte 1 Lernstand-Zeile aus A sehen, sieht %', n; end if;
  execute 'select count(*) from (' || 'select 1 from public.practice_days where profile_id = ''' || kb || '''' || ') s' into n;
  if n <> 0 then raise exception 'Elternteil A sieht Übungstage aus Konto B'; end if;
  execute 'select count(*) from (' || 'select 1 from public.practice_days' || ') s' into n;
  if n <> 1 then raise exception 'Elternteil A sollte 1 Übungstag sehen, sieht %', n; end if;

  update public.profiles set display_name = 'Neu A' where id = ka;
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'Elternteil A konnte den Namen von Kind A nicht ändern'; end if;
  update public.profiles set display_name = 'Neu B' where id = kb;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'Elternteil A hat % Zeilen in Konto B geändert', n; end if;

  begin update public.profiles set role = 'kid' where id = ea; raise exception 'FEHLT: role änderbar';
  exception when insufficient_privilege then null; end;
  begin update public.profiles set account_id = 'bbbbbbbb-0000-0000-0000-00000000000b' where id = ea; raise exception 'FEHLT: account_id änderbar';
  exception when insufficient_privilege then null; end;
  begin update public.profiles set is_operator = true where id = ea; raise exception 'FEHLT: is_operator änderbar';
  exception when insufficient_privilege then null; end;

  begin insert into public.deck_access (user_id, deck_id) values (kb, 't-set'); raise exception 'FEHLT: deck_access für Kind B eingefügt';
  exception when insufficient_privilege or check_violation then null; end;
  insert into public.deck_access (user_id, deck_id) values (ka, 't-set');
  delete from public.deck_access where user_id = ka;

  begin insert into public.vocab (id, deck, unit, en, de) values ('t-w2', 't-set', '1', 'dog', 'Hund'); raise exception 'FEHLT: vocab geschrieben';
  exception when insufficient_privilege or check_violation then null; end;
  -- Seit F42 dürfen Eltern eigene Sets anlegen (supabase/tests/sets.sql); ein fremdes Set ändern dürfen sie nicht.
  update public.decks set name = 'X' where id = 't-set';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FEHLT: fremdes Set geändert'; end if;
  begin update public.app_settings set ranking_enabled = false;
        get diagnostics n = row_count;
        if n <> 0 then raise exception 'FEHLT: app_settings geändert'; end if;
  exception when insufficient_privilege then null; end;
  reset role;

  -- Kind A
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true); set local role authenticated;
  execute 'select count(*) from (' || $q$select 1 from public.profiles where username in ('eltern_a','kind_a','eltern_b','kind_b','betreiber')$q$ || ') s' into n;
  if n <> 1 then raise exception 'Kind A sollte nur sich selbst sehen, sieht % Profile', n; end if;
  execute 'select count(*) from (' || 'select 1 from public.progress' || ') s' into n;
  if n <> 1 then raise exception 'Kind A sollte 1 Lernstand-Zeile sehen, sieht %', n; end if;
  update public.profiles set display_name = 'Hacker' where id = ka;
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'Kind A durfte den eigenen Namen ändern'; end if;
  perform public.set_look(null, null, null);   -- Aussehen bleibt erlaubt
  n := (select count(*) from public.ranking('a1111111-0000-0000-0000-000000000001', current_date));
  if n <> 1 then raise exception 'Rangliste für Kind A sollte nur die Mitglieder der eigenen Gruppe zeigen (1), zeigt %', n; end if;
  n := (select count(*) from public.ranking('b1111111-0000-0000-0000-000000000001', current_date));
  if n <> 0 then raise exception 'Kind A sieht die Gruppe von Konto B (%)', n; end if;
  reset role;

  -- Betreiber (Konto A)
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  execute 'select count(*) from (' || 'select 1 from public.accounts' || ') s' into n;
  if n <> (select count(*) from public.accounts) then raise exception 'Betreiber sollte alle Konten sehen, sieht % von %', n, (select count(*) from public.accounts); end if;
  execute 'select count(*) from (' || $q$select 1 from public.profiles where username in ('eltern_a','kind_a','eltern_b','kind_b','betreiber')$q$ || ') s' into n;
  if n <> 5 then raise exception 'Betreiber sollte die 5 Testprofile sehen, sieht %', n; end if;
  execute 'select count(*) from (' || 'select 1 from public.progress where user_id = ''' || kb || '''' || ') s' into n;
  if n <> 0 then raise exception 'Betreiber sieht Lernstand aus Konto B'; end if;
  insert into public.decks (id, name, lang, lang_name) values ('t-op', 'Betreiber-Set', 'en-GB', 'Englisch');
  insert into public.vocab (id, deck, unit, en, de) values ('t-w3', 't-op', '1', 'bird', 'Vogel');
  update public.app_settings set ranking_enabled = true;
  reset role;

  -- Elternteil B sieht nichts aus A
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  execute 'select count(*) from (' || 'select 1 from public.profiles where username like ''%_a'' or username = ''betreiber''' || ') s' into n;
  if n <> 0 then raise exception 'Elternteil B sieht Personen aus Konto A'; end if;
  execute 'select count(*) from (' || 'select 1 from public.accounts' || ') s' into n;
  if n <> 1 then raise exception 'Elternteil B sollte nur das eigene Konto sehen, sieht %', n; end if;
  reset role;

  -- anon
  set local role anon;
  begin perform 1 from public.accounts; raise exception 'FEHLT: anon liest accounts';
  exception when insufficient_privilege then null; end;
  reset role;

  raise notice 'Alle Prüfungen bestanden.';
end $$;

rollback;
