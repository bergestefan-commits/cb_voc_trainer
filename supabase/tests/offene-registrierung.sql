-- F46b: Test der offenen Registrierung (Schalter, Schutz, Gratis-KI-Budget, Aufräumliste). Ändert nichts (rollback).
-- Aufruf wie registrierung.sql. Braucht schema.sql.
begin;

update public.app_settings set open_signup = false, open_signup_daily_max = 30, free_ai_daily_max = 50 where id;
delete from public.daily_counter;

-- Hilfsfunktion nur für diesen Test: Anmeldung wie vom Browser. Liefert die Fehlermeldung oder '' bei Erfolg.
create function pg_temp.anmelden(p_mail text, p_meta jsonb) returns text language plpgsql as $$
begin
  insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), p_mail, p_meta);
  return '';
exception when raise_exception then return sqlerrm;
end $$;

do $$
declare
  fam jsonb := '{"account_type":"family","display_name":"Ria","consent":"true","consent_version":"2026-12-22"}';
  t text; pr public.profiles; ac public.accounts; uid_ uuid;
begin
  -- 1. Schalter aus (Standard): ohne Code geht nichts
  t := pg_temp.anmelden('aus@example.org', fam);
  if t not like '%Einladungscode%' then raise exception 'Schalter aus: erwartet Ablehnung, war "%"', t; end if;
  if (public.signup_mode()->>'open')::boolean then raise exception 'signup_mode muss zu sein'; end if;
  if public.signup_check('a@example.org') <> 'closed' then raise exception 'signup_check: closed erwartet'; end if;

  -- 2. Schalter an: Familie, Gratis, nie Betreiber
  update public.app_settings set open_signup = true where id;
  if public.signup_check('a@example.org') <> 'ok' then raise exception 'signup_check: ok erwartet'; end if;
  t := pg_temp.anmelden('ria@example.org', fam || '{"is_operator":true,"role":"kid","plan":"family"}');
  if t <> '' then raise exception 'Offene Anmeldung scheitert: %', t; end if;
  select p.* into pr from public.profiles p join auth.users u on u.id = p.id where u.email = 'ria@example.org';
  select * into ac from public.accounts where id = pr.account_id;
  if pr.role <> 'parent' or pr.is_operator or pr.consent_at is null or pr.consent_version <> '2026-12-22' then raise exception 'Profil falsch: %', row_to_json(pr); end if;
  if ac.type <> 'family' or ac.plan <> 'free' or ac.name <> 'Familie Ria' or not ac.self_signup or ac.invite_code is not null then raise exception 'Konto falsch: %', row_to_json(ac); end if;

  -- 3. Einzelperson
  t := pg_temp.anmelden('solo.offen@example.org', '{"account_type":"single","display_name":"Sol","consent":"true"}');
  if t <> '' then raise exception 'Einzelperson scheitert: %', t; end if;
  if (select a.type || ' ' || a.name from public.accounts a join public.profiles p on p.account_id = a.id join auth.users u on u.id = p.id
      where u.email = 'solo.offen@example.org') <> 'single Sol' then raise exception 'Einzelkonto falsch'; end if;

  -- 4. Abgelehnt: ohne Art, ohne Einwilligung, .local, ohne Adresse, Wegwerf-Domain (auch Unterdomain)
  if pg_temp.anmelden('x1@example.org', '{"consent":"true"}') = '' then raise exception 'FEHLT: ohne Kontoart'; end if;
  if pg_temp.anmelden('x2@example.org', '{"account_type":"family"}') = '' then raise exception 'FEHLT: ohne Einwilligung'; end if;
  if pg_temp.anmelden('x3@vokabelheft.local', fam) = '' then raise exception 'FEHLT: .local'; end if;
  if pg_temp.anmelden(null, fam) = '' then raise exception 'FEHLT: ohne E-Mail'; end if;
  t := pg_temp.anmelden('x4@Mailinator.com', fam);
  if t not like '%Wegwerf%' then raise exception 'Wegwerf-Domain nicht erkannt: %', t; end if;
  if pg_temp.anmelden('x5@mail.yopmail.com', fam) = '' then raise exception 'FEHLT: Unterdomain'; end if;
  if public.signup_check('x@trashmail.de') <> 'domain' then raise exception 'signup_check: domain erwartet'; end if;

  -- 5. Tageslimit: zwei Konten sind heute schon angelegt
  update public.app_settings set open_signup_daily_max = 3 where id;
  if pg_temp.anmelden('dritte@example.org', fam) <> '' then raise exception 'dritte Anmeldung muss gehen'; end if;
  t := pg_temp.anmelden('vierte@example.org', fam);
  if t not like 'Heute sind leider%' then raise exception 'Tageslimit greift nicht: %', t; end if;
  if public.signup_check('a@example.org') <> 'full' then raise exception 'signup_check: full erwartet'; end if;
  if (select n from public.daily_counter where kind = 'signup') <> 3 then raise exception 'Zähler falsch'; end if;
  update public.app_settings set open_signup_daily_max = 0 where id;
  if pg_temp.anmelden('null@example.org', fam) = '' then raise exception 'FEHLT: Limit 0'; end if;

  -- 6. Mit Einladungscode geht es weiter, auch wenn das Limit voll ist
  insert into public.invites (code, kind, max_uses) values ('VOKA-FFFF-FFFF', 'family', 1);
  if pg_temp.anmelden('code@example.org', '{"invite_code":"VOKA-FFFF-FFFF","consent":"true"}') <> '' then raise exception 'Code-Weg kaputt'; end if;
  if (select a.self_signup from public.accounts a where a.invite_code = 'VOKA-FFFF-FFFF') then raise exception 'Code-Konto ist kein self_signup'; end if;

  -- 7. Aufräumliste: nur offene, nie bestätigte Konten älter als 7 Tage
  update public.accounts set created_at = now() - interval '8 days'
    where id in (select p.account_id from public.profiles p join auth.users u on u.id = p.id
                 where u.email in ('ria@example.org', 'solo.offen@example.org', 'code@example.org'));
  update auth.users set email_confirmed_at = now() where email = 'solo.offen@example.org';
  if (select count(*) from public.unconfirmed_signups()) <> 1
     or (select account_id from public.unconfirmed_signups()) <> pr.account_id then raise exception 'Aufräumliste falsch'; end if;
end $$;

-- 8. Gemeinsames Gratis-Budget für die KI
do $$
declare a uuid; b uuid; r jsonb;
begin
  select id into a from public.profiles where username = 'ria';
  select p.id into b from public.profiles p join auth.users u on u.id = p.id where u.email = 'dritte@example.org';
  update public.app_settings set free_ai_daily_max = 2 where id;
  perform set_config('request.jwt.claim.sub', a::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  r := public.use_feature('photo_import'); if not (r->>'ok')::boolean then raise exception 'Versuch 1: %', r; end if;
  r := public.use_feature('photo_import'); if not (r->>'ok')::boolean then raise exception 'Versuch 2: %', r; end if;
  perform set_config('request.jwt.claim.sub', b::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin
    r := public.use_feature('photo_import'); raise exception 'FEHLT: Budget greift nicht: %', r;
  exception when others then
    if sqlstate <> 'VH002' then raise; end if;
  end;
  -- Familien-Tarif zählt nicht ins Budget
  update public.accounts set plan = 'family' where id = (select account_id from public.profiles where id = b);
  r := public.use_feature('photo_import'); if not (r->>'ok')::boolean then raise exception 'Familie muss gehen: %', r; end if;
  if (select n from public.daily_counter where kind = 'free_ai') <> 2 then raise exception 'KI-Zähler falsch'; end if;
end $$;

-- 9. Rechte: Besucher dürfen nur die zwei Fragen stellen
set local role anon;
do $$
begin
  perform public.signup_mode(); perform public.signup_check('a@example.org');
  begin perform public.count_up('signup', 9); raise exception 'FEHLT: anon zählt'; exception when insufficient_privilege then null; end;
  begin perform * from public.unconfirmed_signups(); raise exception 'FEHLT: anon liest Aufräumliste'; exception when insufficient_privilege then null; end;
  begin perform * from public.blocked_domains; raise exception 'FEHLT: anon liest Sperrliste'; exception when insufficient_privilege then null; end;
end $$;
reset role;

rollback;
