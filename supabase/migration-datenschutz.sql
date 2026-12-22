-- Migration: Datenschutz (F44), Dezember 2026
-- Einmal im Supabase SQL Editor ausführen (zuerst im lokalen Test, dann live), BEVOR die neue App-Version online geht.
-- Kann gefahrlos mehrfach ausgeführt werden. Läuft in einer Transaktion. Braucht migration-registrierung.sql.
-- Neu: profiles.consent_version (Version des Datenschutztextes, dem die Eltern zugestimmt haben; bestehende Personen leer).
-- handle_new_user() schreibt sie aus user_metadata.consent_version (nur Format JJJJ-MM-TT, sonst leer). Keine RLS-Änderung.
-- Wer danach migration-registrierung.sql erneut ausführt, ist nicht betroffen (dieselbe Funktion steckt auch dort).
begin;

alter table public.profiles add column if not exists consent_version text;

create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  am jsonb := coalesce(new.raw_app_meta_data, '{}'::jsonb);
  um jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  local_part text := lower(split_part(new.email, '@', 1));
  base text; uname text; n int := 1;
  dname text; pend public.kid_pending; acc uuid; r text; v_code text; inv public.invites; consent timestamptz := null; cver text := null;
begin
  -- F76: Kind aus der Edge Function: Zeile in kid_pending + passendes Einmal-Kennzeichen (5 Minuten gültig)
  delete from public.kid_pending where created_at < now() - interval '1 hour';
  delete from public.kid_pending
  where email = lower(new.email) and nonce = coalesce(um->>'kid_nonce', '') and created_at > now() - interval '5 minutes'
  returning * into pend;
  if pend.email is not null then am := jsonb_build_object('account_id', pend.account_id::text, 'role', 'kid'); end if;
  dname := nullif(btrim(left(coalesce(um->>'display_name', ''), 40)), '');
  if am ? 'account_id' then
    r := am->>'role';
    if r is null or r not in ('kid','parent') then raise exception 'Rolle fehlt oder ist ungültig.'; end if;
    begin acc := (am->>'account_id')::uuid; exception when others then acc := null; end;
    if acc is null or not exists (select 1 from public.accounts where id = acc) then raise exception 'Konto nicht gefunden.'; end if;
    if r = 'kid' and exists (select 1 from public.accounts where id = acc and type = 'single') then raise exception 'Ein Einzelkonto hat keine Kinder.'; end if;
    uname := local_part;
  else
    v_code := upper(btrim(coalesce(um->>'invite_code', '')));
    if v_code = '' then raise exception 'Registrierung nur mit Einladungscode.'; end if;
    if lower(new.email) like '%.local' then raise exception 'Bitte eine echte E-Mail-Adresse angeben.'; end if;
    if coalesce(um->>'consent', '') <> 'true' then raise exception 'Einwilligung fehlt.'; end if;
    update public.invites set uses = uses + 1
    where invites.code = v_code and not revoked and uses < max_uses and (expires_at is null or expires_at > now())
    returning * into inv;
    if inv.code is null then raise exception 'Der Einladungscode ist ungültig oder abgelaufen.'; end if;
    r := 'parent'; consent := now();
    if (um->>'consent_version') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then cver := um->>'consent_version'; end if;   -- F44: Version des Datenschutztextes
    if dname is null then dname := initcap(local_part); end if;
    if inv.account_id is not null then
      acc := inv.account_id;
    else
      insert into public.accounts (type, name, plan, invite_code)
      values (inv.kind, case when inv.kind = 'family' then left('Familie ' || dname, 60) else left(dname, 60) end, inv.plan, inv.code)
      returning id into acc;
    end if;
    -- interner Benutzername: lokaler Teil der E-Mail, bereinigt, bei Kollision mit Zahl
    uname := regexp_replace(local_part, '[^a-z0-9_]', '', 'g');
  end if;
  base := left(coalesce(nullif(uname, ''), 'eltern'), 20);   -- F76: 20 Zeichen wie in usernameOk (vorher 18: Kinder mit 19-20 Zeichen bekamen einen gekürzten Namen)
  if char_length(base) < 3 then base := rpad(base, 3, '0'); end if;
  if r = 'kid' then
    uname := base;   -- Kinder: genau der gewählte Name, bei Kollision bricht die Anlage ab
  else
    uname := base;
    while exists (select 1 from public.profiles where username = uname) loop
      n := n + 1; uname := left(base, 18) || n::text;
    end loop;
  end if;
  insert into public.profiles (id, username, display_name, account_id, role, is_operator, consent_at, consent_version)
  values (new.id, uname, coalesce(dname, initcap(uname)), acc, r, false, consent, cver)
  on conflict (id) do nothing;
  return new;
end;
$$;

commit;
