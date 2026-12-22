-- F43: Test der Registrierung mit Einladungscode. Ändert nichts (alles in einer Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/registrierung.sql
-- Braucht die lokale Datenbank mit schema.sql (Rollen "anon"/"authenticated", Schema "auth").
begin;

insert into public.accounts (id, name) values ('aaaaaaaa-0000-0000-0000-00000000000a', 'Test A'), ('bbbbbbbb-0000-0000-0000-00000000000b', 'Test B');
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'eltern_a@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('a0000000-0000-0000-0000-000000000002', 'kind_a@test.local',   '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000001', 'eltern_b@test.local', '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}'),
  ('c0000000-0000-0000-0000-000000000001', 'betreiber@test.local','{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}');
update public.profiles set role = 'parent' where username in ('eltern_a', 'eltern_b', 'betreiber');
update public.profiles set is_operator = true where username = 'betreiber';

-- Feste Codes für die Tests
insert into public.invites (code, kind, max_uses, expires_at, revoked, uses) values
  ('VOKA-AAAA-AAAA', 'family', 1, now() + interval '30 days', false, 0),
  ('VOKA-BBBB-BBBB', 'single', 1, now() + interval '30 days', false, 0),
  ('VOKA-CCCC-CCCC', 'family', 1, now() - interval '1 day',  false, 0),   -- abgelaufen
  ('VOKA-DDDD-DDDD', 'family', 1, now() + interval '30 days', true,  0),   -- widerrufen
  ('VOKA-EEEE-EEEE', 'family', 2, null,                        false, 0);   -- zwei Nutzungen, unbefristet

do $$
declare
  ea uuid := 'a0000000-0000-0000-0000-000000000001'; ka uuid := 'a0000000-0000-0000-0000-000000000002';
  eb uuid := 'b0000000-0000-0000-0000-000000000001'; op uuid := 'c0000000-0000-0000-0000-000000000001';
  aa uuid := 'aaaaaaaa-0000-0000-0000-00000000000a'; ab uuid := 'bbbbbbbb-0000-0000-0000-00000000000b';
  u uuid; n int; t text; pr public.profiles; ac public.accounts; cd text;
begin
  -- 1. Gültiger Familien-Code: Konto und Profil entstehen, Code ist verbraucht
  u := gen_random_uuid();
  insert into auth.users (id, email, raw_user_meta_data) values (u, 'Clara.Mama@example.org',
    '{"invite_code":"voka-aaaa-aaaa","display_name":"Mia","consent":"true","consent_version":"2026-12-22"}');
  select * into pr from public.profiles where id = u;
  if pr.id is null then raise exception 'Profil fehlt nach gültigem Code'; end if;
  if pr.role <> 'parent' or pr.is_operator then raise exception 'Selbstregistrierung muss parent und kein Betreiber sein'; end if;
  if pr.consent_at is null then raise exception 'Einwilligungs-Zeitstempel fehlt'; end if;
  if pr.consent_version is distinct from '2026-12-22' then raise exception 'Version des Datenschutztextes (F44) fehlt: %', pr.consent_version; end if;
  if pr.display_name <> 'Mia' or pr.username <> 'claramama' then raise exception 'Name/Benutzername falsch: % / %', pr.display_name, pr.username; end if;
  select * into ac from public.accounts where id = pr.account_id;
  if ac.type <> 'family' or ac.name <> 'Familie Mia' or ac.invite_code <> 'VOKA-AAAA-AAAA' then raise exception 'Konto falsch: %', row_to_json(ac); end if;
  if pr.account_id in (aa, ab) then raise exception 'Neues Konto erwartet'; end if;

  -- 2. Derselbe Code ein zweites Mal: abgelehnt, es entsteht kein Benutzer
  begin
    insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), 'zweite@example.org',
      '{"invite_code":"VOKA-AAAA-AAAA","consent":"true"}');
    raise exception 'FEHLT: aufgebrauchter Code funktioniert noch';
  exception when raise_exception then
    if sqlerrm like 'FEHLT%' then raise; end if;
  end;
  if exists (select 1 from auth.users where email = 'zweite@example.org') then raise exception 'Benutzer trotz Fehler angelegt'; end if;

  -- 3. Einzelperson
  u := gen_random_uuid();
  insert into auth.users (id, email, raw_user_meta_data) values (u, 'solo@example.org', '{"invite_code":"VOKA-BBBB-BBBB","display_name":"Solo","consent":"true","consent_version":"bösartig"}');
  if (select consent_version from public.profiles where id = u) is not null then raise exception 'Ungültige Version darf nicht gespeichert werden (F44)'; end if;
  select a.type, a.name into t, cd from public.profiles p join public.accounts a on a.id = p.account_id where p.id = u;
  if t <> 'single' or cd <> 'Solo' then raise exception 'Einzelkonto falsch: % %', t, cd; end if;

  -- 4. Abgelaufen, widerrufen, unbekannt, ohne Code, ohne Einwilligung, .local-Adresse, Format
  foreach cd in array array['VOKA-CCCC-CCCC', 'VOKA-DDDD-DDDD', 'VOKA-ZZZZ-ZZZZ', '', 'unsinn'] loop
    begin
      insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), 'x@example.org',
        json_build_object('invite_code', cd, 'consent', 'true')::jsonb);
      raise exception 'FEHLT: Code "%" akzeptiert', cd;
    exception when raise_exception then
      if sqlerrm like 'FEHLT%' then raise; end if;
    end;
  end loop;
  begin
    insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), 'x@example.org', '{"invite_code":"VOKA-EEEE-EEEE"}');
    raise exception 'FEHLT: ohne Einwilligung angelegt';
  exception when raise_exception then if sqlerrm like 'FEHLT%' then raise; end if; end;
  begin
    insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), 'x@vokabelheft.local', '{"invite_code":"VOKA-EEEE-EEEE","consent":"true"}');
    raise exception 'FEHLT: .local-Adresse angelegt';
  exception when raise_exception then if sqlerrm like 'FEHLT%' then raise; end if; end;
  select uses into n from public.invites where code = 'VOKA-EEEE-EEEE';
  if n <> 0 then raise exception 'Fehlgeschlagene Registrierungen dürfen den Code nicht verbrauchen (uses=%)', n; end if;
  select count(*) into n from public.invites where uses > max_uses; if n <> 0 then raise exception 'uses über max_uses'; end if;

  -- 5. Fremde account_id nur in user_metadata (Angriff): ohne Code kein Benutzer, mit Code neues Konto statt fremdes
  begin
    insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), 'angriff@example.org',
      json_build_object('account_id', aa, 'role', 'parent', 'is_operator', true)::jsonb);
    raise exception 'FEHLT: user_metadata.account_id ohne Code akzeptiert';
  exception when raise_exception then if sqlerrm like 'FEHLT%' then raise; end if; end;
  u := gen_random_uuid();
  insert into auth.users (id, email, raw_user_meta_data) values (u, 'angriff2@example.org',
    json_build_object('invite_code', 'VOKA-EEEE-EEEE', 'consent', 'true', 'account_id', aa, 'role', 'kid', 'is_operator', true)::jsonb);
  select * into pr from public.profiles where id = u;
  if pr.account_id = aa or pr.role <> 'parent' or pr.is_operator then raise exception 'user_metadata hat Konto/Rolle/Betreiber beeinflusst'; end if;

  -- 6. Benutzername-Kollision bei Eltern: Zahl angehängt (zweite Nutzung des Mehrfach-Codes)
  u := gen_random_uuid();
  insert into auth.users (id, email, raw_user_meta_data) values (u, 'angriff2@example.com', '{"invite_code":"VOKA-EEEE-EEEE","consent":"true"}');
  select username into t from public.profiles where id = u;
  if t <> 'angriff22' then raise exception 'Kollision: erwartet angriff22, ist %', t; end if;
  begin
    insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), 'drei@example.org', '{"invite_code":"VOKA-EEEE-EEEE","consent":"true"}');
    raise exception 'FEHLT: dritte Nutzung eines 2er-Codes';
  exception when raise_exception then if sqlerrm like 'FEHLT%' then raise; end if; end;

  -- 7. App-Metadaten (Edge Function): Kind im bestehenden Konto; Kollision bei Kindern bricht ab; ungültige Konten/Rollen
  u := gen_random_uuid();
  insert into auth.users (id, email, raw_app_meta_data, raw_user_meta_data) values (u, 'clara@vokabelheft.local',
    json_build_object('account_id', ab, 'role', 'kid')::jsonb, '{"display_name":"Clara"}');
  select * into pr from public.profiles where id = u;
  if pr.account_id <> ab or pr.role <> 'kid' or pr.username <> 'clara' or pr.display_name <> 'Clara' or pr.consent_at is not null then
    raise exception 'Kind per app_metadata falsch: %', row_to_json(pr); end if;
  begin
    insert into auth.users (id, email, raw_app_meta_data) values (gen_random_uuid(), 'clara@vokabelheft.local', json_build_object('account_id', aa, 'role', 'kid')::jsonb);
    raise exception 'FEHLT: doppelter Kindername akzeptiert';
  exception when raise_exception or unique_violation then if sqlerrm like 'FEHLT%' then raise; end if; end;
  -- Einzelkonto: Kinder per app_metadata abgelehnt, weitere Eltern erlaubt
  begin
    insert into auth.users (id, email, raw_app_meta_data) values (gen_random_uuid(), 'solokind@vokabelheft.local',
      json_build_object('account_id', (select account_id from public.profiles where username = 'solo'), 'role', 'kid')::jsonb);
    raise exception 'FEHLT: Kind in Einzelkonto angelegt';
  exception when raise_exception then if sqlerrm like 'FEHLT%' then raise; end if; end;
  begin
    insert into auth.users (id, email, raw_app_meta_data) values (gen_random_uuid(), 'x2@vokabelheft.local', '{"account_id":"aaaaaaaa-0000-0000-0000-0000000000ff","role":"kid"}');
    raise exception 'FEHLT: unbekanntes Konto akzeptiert';
  exception when raise_exception then if sqlerrm like 'FEHLT%' then raise; end if; end;
  begin
    insert into auth.users (id, email, raw_app_meta_data) values (gen_random_uuid(), 'x3@vokabelheft.local', json_build_object('account_id', aa, 'role', 'operator')::jsonb);
    raise exception 'FEHLT: Rolle operator akzeptiert';
  exception when raise_exception then if sqlerrm like 'FEHLT%' then raise; end if; end;
  begin
    insert into auth.users (id, email) values (gen_random_uuid(), 'nichts@example.org');
    raise exception 'FEHLT: Benutzer ohne Metadaten und Code angelegt';
  exception when raise_exception then if sqlerrm like 'FEHLT%' then raise; end if; end;

  -- 7b. F76: Kind ohne app_metadata beim Insert (so legt der Auth-Dienst an): nur mit Zeile in kid_pending und passendem Einmal-Kennzeichen
  insert into public.kid_pending (email, nonce, account_id) values ('nora@vokabelheft.local', 'n-1', ab);
  begin   -- falsches Kennzeichen
    insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), 'nora@vokabelheft.local', '{"display_name":"Nora","kid_nonce":"falsch"}');
    raise exception 'FEHLT: falsches kid_nonce akzeptiert';
  exception when raise_exception then if sqlerrm like 'FEHLT%' then raise; end if; end;
  begin   -- fremder Name ohne Zeile
    insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), 'fremd@vokabelheft.local', '{"kid_nonce":"n-1"}');
    raise exception 'FEHLT: kid_nonce ohne kid_pending-Zeile akzeptiert';
  exception when raise_exception then if sqlerrm like 'FEHLT%' then raise; end if; end;
  u := gen_random_uuid();
  insert into auth.users (id, email, raw_user_meta_data) values (u, 'nora@vokabelheft.local', '{"display_name":"Nora","kid_nonce":"n-1"}');
  select * into pr from public.profiles where id = u;
  if pr.account_id <> ab or pr.role <> 'kid' or pr.username <> 'nora' then raise exception 'Kind per kid_pending falsch: %', row_to_json(pr); end if;
  select count(*) into n from public.kid_pending where email = 'nora@vokabelheft.local';
  if n <> 0 then raise exception 'kid_pending-Zeile nicht verbraucht'; end if;
  begin   -- Kennzeichen ist nur einmal gültig
    insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), 'nora@vokabelheft.local', '{"kid_nonce":"n-1"}');
    raise exception 'FEHLT: kid_nonce zweimal benutzt';
  exception when raise_exception or unique_violation then if sqlerrm like 'FEHLT%' then raise; end if; end;
  -- 20 Zeichen lange Namen bleiben ungekürzt
  u := gen_random_uuid();
  insert into auth.users (id, email, raw_app_meta_data) values (u, 'abcdefghijklmnopqrst@vokabelheft.local', json_build_object('account_id', ab, 'role', 'kid')::jsonb);
  if (select username from public.profiles where id = u) <> 'abcdefghijklmnopqrst' then raise exception 'Name auf weniger als 20 Zeichen gekürzt'; end if;

  -- 8. check_invite (anon): nur die Art, nichts sonst
  set local role anon;
  if public.check_invite('VOKA-EEEE-EEEE') is not null then raise exception 'aufgebrauchter Code gilt noch'; end if;
  if public.check_invite('VOKA-CCCC-CCCC') is not null or public.check_invite('VOKA-DDDD-DDDD') is not null then raise exception 'ungültiger Code gilt'; end if;
  begin perform 1 from public.invites; raise exception 'FEHLT: anon liest invites';
  exception when insufficient_privilege then null; end;
  begin perform public.create_invite('family'); raise exception 'FEHLT: anon erzeugt Code';
  exception when insufficient_privilege then null; end;
  reset role;
  update public.invites set max_uses = 5 where code = 'VOKA-EEEE-EEEE';
  set local role anon;
  if public.check_invite('VOKA-EEEE-EEEE') <> 'family' then raise exception 'check_invite liefert nicht family'; end if;
  reset role;

  -- 9. Eltern erzeugen Eltern-Codes nur für das eigene Konto
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  cd := public.create_invite('parent', 99, 365, 'Papa');
  begin perform public.create_invite('family'); raise exception 'FEHLT: Elternteil erzeugt Konto-Code';
  exception when raise_exception then if sqlerrm like 'FEHLT%' then raise; end if; end;
  execute 'select count(*) from public.invites' into n;
  if n <> 1 then raise exception 'Elternteil A sollte nur den eigenen Code sehen, sieht %', n; end if;
  select max_uses into n from public.invites where invites.code = cd;
  if n <> 1 then raise exception 'Eltern-Code muss eine Nutzung haben (ist %)', n; end if;
  if (select expires_at from public.invites where invites.code = cd) > now() + interval '15 days' then raise exception 'Eltern-Code zu lange gültig'; end if;
  begin update public.invites set uses = 0; raise exception 'FEHLT: Elternteil ändert invites';
  exception when insufficient_privilege then null; end;
  if public.check_invite(cd) <> 'parent' then raise exception 'check_invite parent'; end if;
  reset role;
  -- Elternteil B sieht und widerruft fremde Codes nicht
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  execute 'select count(*) from public.invites' into n;
  if n <> 0 then raise exception 'Elternteil B sieht fremde Codes (%)', n; end if;
  perform public.revoke_invite(cd);
  reset role;
  if (select revoked from public.invites where invites.code = cd) then raise exception 'B hat den Code von A widerrufen'; end if;
  -- Kind darf nichts
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true); set local role authenticated;
  begin perform public.create_invite('parent'); raise exception 'FEHLT: Kind erzeugt Code';
  exception when raise_exception then if sqlerrm like 'FEHLT%' then raise; end if; end;
  if public.usernames_taken(array['clara']) <> '{}' then raise exception 'Kind darf Namen nicht prüfen'; end if;
  reset role;

  -- 10. Eltern-Code einlösen: Elternteil tritt nur dem eigenen Konto bei
  u := gen_random_uuid();
  insert into auth.users (id, email, raw_user_meta_data) values (u, 'papa@example.org', json_build_object('invite_code', cd, 'consent', 'true', 'display_name', 'Papa')::jsonb);
  select * into pr from public.profiles where id = u;
  if pr.account_id <> aa or pr.role <> 'parent' or pr.is_operator then raise exception 'Eltern-Code: falsches Konto/Rolle %', row_to_json(pr); end if;
  if exists (select 1 from public.accounts where name = 'Familie Papa') then raise exception 'Eltern-Code hat ein neues Konto angelegt'; end if;

  -- 11. Betreiber: Konto-Codes mit Mehrfachnutzung, sieht alle Codes, widerruft fremde
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  cd := public.create_invite('single', 30, 60, '  Klasse 5b ');
  select max_uses into n from public.invites where invites.code = cd;
  if n <> 30 then raise exception 'Betreiber-Code: max_uses %', n; end if;
  if (select note from public.invites where invites.code = cd) <> 'Klasse 5b' then raise exception 'Notiz nicht bereinigt'; end if;
  execute 'select count(*) from public.invites' into n;
  if n < 7 then raise exception 'Betreiber sieht zu wenige Codes (%)', n; end if;
  perform public.revoke_invite('voka-eeee-eeee');
  if public.check_invite('VOKA-EEEE-EEEE') is not null then raise exception 'Widerruf wirkt nicht'; end if;
  begin perform public.create_invite('parent', 1, 5, null); exception when others then raise exception 'Betreiber kann keinen Eltern-Code erzeugen: %', sqlerrm; end;
  reset role;

  -- 12. Code-Format
  for n in 1..200 loop
    cd := public.gen_invite_code();
    if cd !~ '^VOKA-[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{4}$' then raise exception 'Code-Format falsch: %', cd; end if;
  end loop;

  -- 13. Namensprüfung für Eltern
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  if public.usernames_taken(array['clara', 'clara2', 'kind_a']) <> array['clara','kind_a']::text[] and public.usernames_taken(array['clara', 'clara2', 'kind_a']) <> array['kind_a','clara']::text[] then
    raise exception 'usernames_taken: %', public.usernames_taken(array['clara', 'clara2', 'kind_a']); end if;
  reset role;

  raise notice 'Alle Prüfungen bestanden.';
end $$;
rollback;
