-- F42: Test der Regeln für Sets mit Eigentümer und Freigabe. Ändert nichts (alles in einer Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/sets.sql
-- Braucht die lokale Datenbank mit schema.sql (Rolle "authenticated", Schema "auth").
begin;

-- Konten A, B, C (Familien) und O (Betreiber), je ein Elternteil, dazu Kinder in B und C.
insert into public.accounts (id, name) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'Test A'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'Test B'),
  ('cccccccc-0000-0000-0000-00000000000c', 'Test C'),
  ('eeeeeeee-0000-0000-0000-00000000000e', 'Betreiber');
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'eltern_a@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000001', 'eltern_b@test.local', '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000002', 'kind_b@test.local',   '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}'),
  ('c0000000-0000-0000-0000-000000000001', 'eltern_c@test.local', '{"account_id":"cccccccc-0000-0000-0000-00000000000c","role":"kid"}'),
  ('c0000000-0000-0000-0000-000000000002', 'kind_c@test.local',   '{"account_id":"cccccccc-0000-0000-0000-00000000000c","role":"kid"}'),
  ('e0000000-0000-0000-0000-000000000001', 'betreiber@test.local','{"account_id":"eeeeeeee-0000-0000-0000-00000000000e","role":"kid"}');
update public.profiles set role = 'parent' where username in ('eltern_a', 'eltern_b', 'eltern_c', 'betreiber');
update public.profiles set is_operator = true where username = 'betreiber';

-- Bestehende Sets (vor F42) gehören dem ältesten Konto und sind privat
do $$
begin
  if (select visibility from public.decks where id = 'englisch') <> 'private' then raise exception 'Bestehendes Set sollte privat sein'; end if;
  if (select owner_account from public.decks where id = 'englisch') is distinct from (select id from public.accounts order by created_at, id limit 1)
  then raise exception 'Bestehendes Set sollte dem ältesten Konto gehören'; end if;
end $$;

do $$
declare
  ea uuid := 'a0000000-0000-0000-0000-000000000001';
  eb uuid := 'b0000000-0000-0000-0000-000000000001'; kb uuid := 'b0000000-0000-0000-0000-000000000002';
  ec uuid := 'c0000000-0000-0000-0000-000000000001'; kc uuid := 'c0000000-0000-0000-0000-000000000002';
  op uuid := 'e0000000-0000-0000-0000-000000000001';
  acc_a uuid := 'aaaaaaaa-0000-0000-0000-00000000000a';
  code_b text; code_c text; code_a text; r text; n int; i int;
begin
  select share_code into code_a from public.accounts where id = 'aaaaaaaa-0000-0000-0000-00000000000a';
  select share_code into code_b from public.accounts where id = 'bbbbbbbb-0000-0000-0000-00000000000b';
  select share_code into code_c from public.accounts where id = 'cccccccc-0000-0000-0000-00000000000c';

  ---------- Elternteil A legt ein privates Set an ----------
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  insert into public.decks (id, name, lang, lang_name, owner_account) values ('a1-fr', 'Französisch A', 'fr-FR', 'Französisch', acc_a);
  insert into public.vocab (id, deck, unit, en, de) values ('a1-fr-w1', 'a1-fr', '1', 'chat', 'Katze');
  if (select visibility from public.decks where id = 'a1-fr') <> 'private' then raise exception 'Neues Set sollte privat sein'; end if;
  select share_code into r from public.accounts; if r is distinct from code_a then raise exception 'Eltern sollten den eigenen Code sehen'; end if;
  select count(*) into n from public.accounts; if n <> 1 then raise exception 'Eltern sehen % Konten statt 1', n; end if;
  select count(*) into n from public.decks where id = 'englisch'; if n <> 0 then raise exception 'A sieht das private Set der Familie Berge'; end if;

  begin insert into public.decks (id, name, owner_account) values ('a1-x', 'X', 'bbbbbbbb-0000-0000-0000-00000000000b'); raise exception 'FEHLT: Set für fremdes Konto angelegt';
  exception when insufficient_privilege then null; end;
  begin insert into public.decks (id, name, owner_account, visibility, source) values ('a1-x', 'X', acc_a, 'premium', 'own'); raise exception 'FEHLT: Eltern legen Premium an';
  exception when insufficient_privilege then null; end;
  begin insert into public.decks (id, name, owner_account, visibility) values ('a1-x', 'X', acc_a, 'shared'); raise exception 'FEHLT: Eltern legen shared an';
  exception when insufficient_privilege then null; end;
  begin update public.decks set visibility = 'shared' where id = 'a1-fr'; raise exception 'FEHLT: Eltern setzen shared';
  exception when insufficient_privilege then null; end;
  begin update public.decks set share_status = 'approved' where id = 'a1-fr'; raise exception 'FEHLT: Eltern genehmigen selbst';
  exception when insufficient_privilege then null; end;
  begin update public.decks set source = 'own' where id = 'a1-fr'; raise exception 'FEHLT: Eltern setzen source';
  exception when insufficient_privilege then null; end;
  begin update public.decks set owner_account = 'bbbbbbbb-0000-0000-0000-00000000000b' where id = 'a1-fr'; raise exception 'FEHLT: Eigentümer gewechselt';
  exception when insufficient_privilege then null; end;
  update public.decks set name = 'Französisch (A)' where id = 'a1-fr';
  get diagnostics n = row_count; if n <> 1 then raise exception 'Eltern konnten ihr Set nicht umbenennen'; end if;
  reset role;

  ---------- Familie B sieht das Set noch nicht ----------
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.decks where id = 'a1-fr'; if n <> 0 then raise exception 'B sieht privates Set von A'; end if;
  select count(*) into n from public.vocab where deck = 'a1-fr'; if n <> 0 then raise exception 'B sieht Wörter von A'; end if;
  update public.decks set name = 'Hack' where id = 'a1-fr';
  get diagnostics n = row_count; if n <> 0 then raise exception 'B ändert das Set von A'; end if;
  delete from public.decks where id = 'a1-fr';
  get diagnostics n = row_count; if n <> 0 then raise exception 'B löscht das Set von A'; end if;
  begin insert into public.vocab (id, deck, unit, en, de) values ('a1-fr-hack', 'a1-fr', '1', 'x', 'y'); raise exception 'FEHLT: B schreibt Wörter in Set von A';
  exception when insufficient_privilege then null; end;
  begin insert into public.deck_access (user_id, deck_id) values (kb, 'a1-fr'); raise exception 'FEHLT: B weist ein unsichtbares Set zu';
  exception when insufficient_privilege or check_violation then null; end;
  reset role;

  ---------- A teilt mit benannten Konten (Weg 1) ----------
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.share_deck_with_code('a1-fr', code_a);
  if r <> 'selbst' then raise exception 'Eigener Code sollte selbst liefern, lieferte %', r; end if;
  r := public.share_deck_with_code('a1-fr', lower(code_b));
  if r <> 'ok' then raise exception 'Teilen mit B (Kleinbuchstaben) sollte ok liefern, lieferte %', r; end if;
  r := public.share_deck_with_code('a1-fr', code_b);
  if r <> 'ok' then raise exception 'Doppeltes Teilen sollte ok bleiben, lieferte %', r; end if;
  select count(*) into n from public.deck_shares_of('a1-fr'); if n <> 1 then raise exception 'Eigentümer sollte 1 benanntes Konto sehen, sieht %', n; end if;
  -- F84: Familienname: A sieht den Namen von B; B benennt sich um, A sieht den neuen Namen
  if (select name from public.deck_shares_of('a1-fr') limit 1) is null then raise exception 'Name der Empfängerfamilie fehlt'; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  if public.rename_account('  Familie Blau  ') <> 'Familie Blau' then raise exception 'rename_account trimmt nicht'; end if;
  begin perform public.rename_account(''); raise exception 'FEHLT: leerer Name'; exception when raise_exception then if sqlerrm like 'FEHLT%' then raise; end if; end;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  if (select name from public.deck_shares_of('a1-fr') limit 1) <> 'Familie Blau' then raise exception 'neuer Name nicht sichtbar'; end if;
  if (select count(*) from public.accounts where name = 'Familie Blau') <> 0 then raise exception 'A sieht Konto von B direkt'; end if;
  begin perform public.share_deck_with_code('englisch', code_c); raise exception 'FEHLT: fremdes Set geteilt';
  exception when insufficient_privilege then null; end;
  reset role;

  -- B sieht jetzt Set und Wörter, darf aber nichts schreiben; C sieht nichts
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.decks where id = 'a1-fr'; if n <> 1 then raise exception 'B sieht das geteilte Set nicht'; end if;
  select count(*) into n from public.vocab where deck = 'a1-fr'; if n <> 1 then raise exception 'B sieht die Wörter des geteilten Sets nicht'; end if;
  update public.vocab set de = 'Kater' where id = 'a1-fr-w1';
  get diagnostics n = row_count; if n <> 0 then raise exception 'B ändert Wörter eines geteilten Sets'; end if;
  begin insert into public.vocab (id, deck, unit, en, de) values ('a1-fr-hack', 'a1-fr', '1', 'x', 'y'); raise exception 'FEHLT: B schreibt Wörter in geteiltes Set';
  exception when insufficient_privilege then null; end;
  select count(*) into n from public.deck_shares; if n <> 1 then raise exception 'B sollte die eigene Freigabe-Zeile sehen, sieht %', n; end if;
  begin perform public.share_deck_with_code('a1-fr', code_c); raise exception 'FEHLT: B teilt Set weiter';
  exception when insufficient_privilege then null; end;
  insert into public.deck_access (user_id, deck_id) values (kb, 'a1-fr');   -- B weist das Set dem eigenen Kind zu
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', kb, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.decks where id = 'a1-fr'; if n <> 1 then raise exception 'Kind B sieht das zugewiesene geteilte Set nicht'; end if;
  select count(*) into n from public.vocab where deck = 'a1-fr'; if n <> 1 then raise exception 'Kind B sieht die Wörter nicht'; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ec, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.decks where id = 'a1-fr'; if n <> 0 then raise exception 'C sieht das nur für B geteilte Set'; end if;
  reset role;

  -- A nimmt die Freigabe zurück: B und das Kind sehen es nicht mehr, deck_access bleibt
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  delete from public.deck_shares where deck_id = 'a1-fr' and account_id = 'bbbbbbbb-0000-0000-0000-00000000000b';
  get diagnostics n = row_count; if n <> 1 then raise exception 'A konnte die Freigabe nicht zurücknehmen'; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', kb, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.decks where id = 'a1-fr'; if n <> 0 then raise exception 'Kind B sieht das zurückgenommene Set noch'; end if;
  reset role;
  if not exists (select 1 from public.deck_access where user_id = kb and deck_id = 'a1-fr') then raise exception 'deck_access von Kind B sollte bleiben'; end if;

  -- Empfänger blendet ein Set aus ("nicht mehr anzeigen")
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  perform public.share_deck_with_code('a1-fr', code_b);
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  delete from public.deck_shares where deck_id = 'a1-fr';
  get diagnostics n = row_count; if n <> 1 then raise exception 'B konnte das Set nicht ausblenden'; end if;
  select count(*) into n from public.decks where id = 'a1-fr'; if n <> 0 then raise exception 'B sieht das ausgeblendete Set noch'; end if;
  reset role;

  -- Set mit Nutzung durch fremde Familie wird nicht gelöscht
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  begin delete from public.decks where id = 'a1-fr'; raise exception 'FEHLT: Set mit fremdem deck_access gelöscht';
  exception when foreign_key_violation then null; end;
  reset role;
  delete from public.deck_access where user_id = kb and deck_id = 'a1-fr';

  ---------- Code raten wird begrenzt ----------
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  for i in 1..10 loop
    r := public.share_deck_with_code('a1-fr', 'ZZZZZZZ' || i);
    if r <> 'unbekannt' then raise exception 'Falscher Code sollte unbekannt liefern, lieferte %', r; end if;
  end loop;
  r := public.share_deck_with_code('a1-fr', 'ZZZZZZZZ');
  if r <> 'gesperrt' then raise exception 'Nach 10 Fehlversuchen sollte gesperrt kommen, kam %', r; end if;
  r := public.share_deck_with_code('a1-fr', code_c);
  if r <> 'gesperrt' then raise exception 'Auch ein richtiger Code ist gesperrt, kam %', r; end if;
  begin perform 1 from public.share_attempts; raise exception 'FEHLT: Fehlversuche lesbar';
  exception when insufficient_privilege then null; end;
  reset role;
  delete from public.share_attempts;

  ---------- Für alle (Weg 2): Antrag, Betreiber entscheidet ----------
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  begin update public.decks set share_status = 'requested' where id = 'a1-fr'; raise exception 'FEHLT: Eltern beantragen, obwohl nur der Betreiber darf';
  exception when insufficient_privilege then null; end;
  reset role;
  update public.app_settings set share_all_parents = true;   -- Betreiber öffnet den Antrag für alle Eltern
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  update public.decks set share_status = 'requested' where id = 'a1-fr';
  if (select visibility from public.decks where id = 'a1-fr') <> 'private' then raise exception 'Antrag darf das Set nicht sichtbar machen'; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ec, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.decks where id = 'a1-fr'; if n <> 0 then raise exception 'C sieht ein Set mit offenem Antrag'; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.decks where id = 'a1-fr'; if n <> 1 then raise exception 'Betreiber sieht das beantragte Set nicht'; end if;
  select count(*) into n from public.vocab where deck = 'a1-fr'; if n <> 1 then raise exception 'Betreiber sieht die Wörter des beantragten Sets nicht'; end if;
  select count(*) into n from public.decks where id = 'englisch'; if n <> 0 then raise exception 'Betreiber sieht fremdes privates Set'; end if;
  update public.vocab set de = 'Kater' where id = 'a1-fr-w1';
  get diagnostics n = row_count; if n <> 0 then raise exception 'Betreiber ändert Wörter eines fremden Sets'; end if;
  update public.decks set share_status = 'rejected' where id = 'a1-fr';
  get diagnostics n = row_count; if n <> 1 then raise exception 'Betreiber konnte nicht ablehnen'; end if;
  reset role;
  if (select visibility from public.decks where id = 'a1-fr') <> 'private' then raise exception 'Abgelehntes Set muss privat bleiben'; end if;
  if (select share_decided_at from public.decks where id = 'a1-fr') is null then raise exception 'share_decided_at fehlt'; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  update public.decks set share_status = 'requested' where id = 'a1-fr';   -- nach Ablehnung erneut beantragen
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  update public.decks set share_status = 'approved' where id = 'a1-fr';
  reset role;
  if (select visibility from public.decks where id = 'a1-fr') <> 'shared' then raise exception 'Angenommenes Set sollte shared sein'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', ec, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.decks where id = 'a1-fr'; if n <> 1 then raise exception 'C sieht das freigegebene Set nicht'; end if;
  select count(*) into n from public.vocab where deck = 'a1-fr'; if n <> 1 then raise exception 'C sieht die Wörter nicht'; end if;
  begin insert into public.deck_access (user_id, deck_id) values (kc, 'a1-fr'); exception when others then raise exception 'C konnte das freigegebene Set nicht zuweisen: %', sqlerrm; end;
  reset role;
  -- Eigentümer ändert den Namen eines freigegebenen Sets: bleibt freigegeben
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  update public.decks set name = 'Französisch 2' where id = 'a1-fr';
  begin update public.decks set share_status = 'requested' where id = 'a1-fr'; raise exception 'FEHLT: erneuter Antrag trotz Freigabe';
  exception when insufficient_privilege then null; end;
  -- Zurückziehen: sofort privat
  update public.decks set share_status = 'none' where id = 'a1-fr';
  reset role;
  if (select visibility from public.decks where id = 'a1-fr') <> 'private' then raise exception 'Zurückgezogenes Set sollte privat sein'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', kc, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.decks where id = 'a1-fr'; if n <> 0 then raise exception 'Kind C sieht das zurückgezogene Set noch'; end if;
  reset role;

  ---------- Premium ----------
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  begin insert into public.decks (id, name, owner_account, visibility) values ('p1-set', 'Premium', 'eeeeeeee-0000-0000-0000-00000000000e', 'premium'); raise exception 'FEHLT: Premium ohne source';
  exception when check_violation then null; end;
  insert into public.decks (id, name, owner_account, visibility, source, publisher) values ('p1-set', 'Premium', 'eeeeeeee-0000-0000-0000-00000000000e', 'premium', 'licensed', 'Verlag');
  insert into public.vocab (id, deck, unit, en, de) values ('p1-set-w1', 'p1-set', '1', 'cat', 'Katze');
  begin perform public.share_deck_with_code('p1-set', code_c); raise exception 'FEHLT: Premium geteilt';
  exception when insufficient_privilege then null; end;
  insert into public.account_decks (account_id, deck_id, source, valid_until) values ('cccccccc-0000-0000-0000-00000000000c', 'p1-set', 'manuell', now() + interval '1 day');
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', ec, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.decks where id = 'p1-set'; if n <> 1 then raise exception 'C sieht das freigeschaltete Premium-Set nicht'; end if;
  select count(*) into n from public.vocab where deck = 'p1-set'; if n <> 1 then raise exception 'C sieht die Premium-Wörter nicht'; end if;
  begin insert into public.account_decks (account_id, deck_id) values ('cccccccc-0000-0000-0000-00000000000c', 'p1-set'); raise exception 'FEHLT: Eltern schalten selbst frei';
  exception when insufficient_privilege then null; end;
  update public.vocab set de = 'Kater' where id = 'p1-set-w1';
  get diagnostics n = row_count; if n <> 0 then raise exception 'C ändert Premium-Wörter'; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.decks where id = 'p1-set'; if n <> 0 then raise exception 'B sieht Premium ohne Freischaltung'; end if;
  reset role;
  update public.account_decks set valid_until = now() - interval '1 day';   -- abgelaufen
  perform set_config('request.jwt.claims', json_build_object('sub', ec, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.decks where id = 'p1-set'; if n <> 0 then raise exception 'C sieht Premium trotz abgelaufener Freischaltung'; end if;
  reset role;

  ---------- Kinder: sichtbar und zugewiesen ----------
  perform set_config('request.jwt.claims', json_build_object('sub', kb, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.decks; if n <> 0 then raise exception 'Kind B ohne Zuweisung sieht % Sets', n; end if;
  reset role;
  insert into public.deck_access (user_id, deck_id) values (kb, 'a1-fr');   -- als postgres: Zuweisung eines Sets, das B nicht sehen darf
  perform set_config('request.jwt.claims', json_build_object('sub', kb, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.decks; if n <> 0 then raise exception 'Kind B sieht ein Set trotz fehlender Sichtbarkeit'; end if;
  reset role;

  ---------- Löschen im eigenen Konto ----------
  delete from public.deck_access where deck_id = 'a1-fr';
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  delete from public.vocab where deck = 'a1-fr';
  delete from public.decks where id = 'a1-fr';
  get diagnostics n = row_count; if n <> 1 then raise exception 'A konnte das eigene Set nicht löschen'; end if;
  reset role;

  raise notice 'Alle Prüfungen bestanden.';
end $$;

rollback;
