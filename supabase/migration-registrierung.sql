-- Migration: Registrierung mit Einladungscode (F43), Dezember 2026
-- Einmal im Supabase SQL Editor ausführen (zuerst im lokalen Test, dann live), BEVOR die neue App-Version online geht.
-- Kann gefahrlos mehrfach ausgeführt werden. Läuft in einer Transaktion.
-- Braucht migration-konten.sql. Wer danach migration-konten.sql noch einmal ausführt, muss diese Datei erneut ausführen
-- (die alte Datei legt wieder den Trigger "ältestes Konto" an).
-- Danach: Edge Function "personen" veröffentlichen, im Dashboard "Sign ups" und "Confirm email" einschalten (siehe README).
--
begin;

-- Eltern und Einzelpersonen registrieren sich mit einem Einladungscode selbst und bekommen ein eigenes Konto.
-- Kinder und weitere Eltern legt die Edge Function "personen" an (mit app_metadata, das ein Browser nicht setzen kann).
-- Wer ohne gültigen Code und ohne app_metadata einen Benutzer anlegen will (auch direkt über die Auth-API), scheitert im Trigger.
-- Danach ist "Sign ups" im Supabase-Dashboard sicher einschaltbar. Ohne Einwilligungshaken (user_metadata.consent) gibt es kein Konto.

-- 1. Einladungscodes
create table if not exists public.invites (
  code        text primary key check (code ~ '^VOKA-[A-Z0-9]{4}-[A-Z0-9]{4}$'),
  kind        text not null default 'family' check (kind in ('family','single')),
  account_id  uuid references public.accounts(id) on delete cascade,   -- gesetzt = Eltern-Code für dieses Konto, leer = legt ein neues Konto an
  plan        text not null default 'beta' check (plan ~ '^[a-z0-9_]{1,24}$'),
  max_uses    int  not null default 1 check (max_uses between 1 and 1000),
  uses        int  not null default 0 check (uses >= 0),
  expires_at  timestamptz,
  note        text check (note is null or char_length(note) <= 120),
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  revoked     boolean not null default false
);
alter table public.invites enable row level security;
revoke all on public.invites from anon, authenticated;
grant select on public.invites to authenticated;
drop policy if exists "invites_read" on public.invites;
create policy "invites_read" on public.invites for select to authenticated
  using (public.is_operator() or (public.is_parent() and account_id = public.my_account()));
-- Schreiben nur über create_invite / revoke_invite / handle_new_user (security definer).

alter table public.accounts add column if not exists invite_code text;   -- mit welchem Code das Konto entstand (für die Betreiber-Liste)
alter table public.profiles add column if not exists consent_version text;   -- F44: Version des Datenschutztextes bei der Einwilligung (z. B. 2026-12-22)
alter table public.profiles add column if not exists consent_at timestamptz;   -- Einwilligung (Haken bei der Registrierung); bestehende Personen leer
-- Spalte nur lesbar, nicht änderbar (die Spaltenrechte auf profiles bleiben bei display_name, siehe F41).

-- 2. Code erzeugen: VOKA-XXXX-XXXX aus 31 eindeutigen Zeichen (ohne 0/O, 1/I, L)
create or replace function public.gen_invite_code()
returns text language plpgsql volatile as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  c text; i int;
begin
  loop
    c := 'VOKA-';
    for i in 1..8 loop
      c := c || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
      if i = 4 then c := c || '-'; end if;
    end loop;
    exit when not exists (select 1 from public.invites where code = c);
  end loop;
  return c;
end;
$$;
revoke all on function public.gen_invite_code() from public, anon, authenticated;

-- 3. Code anlegen. Betreiber: Konto-Code (family/single) mit beliebiger Nutzungszahl, oder Eltern-Code für das eigene Konto.
-- Eltern: nur Eltern-Code für das eigene Konto (eine Nutzung, höchstens 14 Tage, höchstens 10 offene).
create or replace function public.create_invite(p_kind text, p_max_uses int default 1, p_days int default 30, p_note text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  me_acc uuid := public.my_account();
  op boolean := public.is_operator();
  c text; acc uuid := null; k text; plan_ text := 'beta'; days int := p_days; v_uses int := coalesce(p_max_uses, 1);
begin
  if auth.uid() is null or not public.is_parent() then raise exception 'Nur für Eltern.'; end if;
  if p_kind = 'parent' then
    acc := me_acc;
    select type, plan into k, plan_ from public.accounts where id = acc;
    if not op then
      v_uses := 1; days := least(coalesce(nullif(days, 0), 14), 14);
      if (select count(*) from public.invites where account_id = acc and not revoked and uses < max_uses
            and (expires_at is null or expires_at > now())) >= 10 then
        raise exception 'Du hast schon 10 offene Codes. Widerrufe zuerst einen.';
      end if;
    end if;
  elsif p_kind in ('family','single') then
    if not op then raise exception 'Nur der Betreiber legt neue Konten an.'; end if;
    k := p_kind;
  else
    raise exception 'Unbekannte Art.';
  end if;
  if v_uses < 1 or v_uses > 1000 then raise exception 'Nutzungen: 1 bis 1000.'; end if;
  insert into public.invites (code, kind, account_id, plan, max_uses, expires_at, note, created_by)
  values (public.gen_invite_code(), k, acc, plan_, v_uses,
          case when days is null or days <= 0 then null else now() + make_interval(days => least(days, 365)) end,
          nullif(btrim(p_note), ''), auth.uid())
  returning code into c;
  return c;
end;
$$;
revoke all on function public.create_invite(text, int, int, text) from public, anon;
grant execute on function public.create_invite(text, int, int, text) to authenticated;

create or replace function public.revoke_invite(p_code text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_parent() then raise exception 'Nur für Eltern.'; end if;
  update public.invites set revoked = true
  where code = upper(btrim(p_code)) and (public.is_operator() or account_id = public.my_account());
end;
$$;
revoke all on function public.revoke_invite(text) from public, anon;
grant execute on function public.revoke_invite(text) to authenticated;

-- 4. Prüfen, ob ein Code gilt (für die Registrierungsseite, auch ohne Anmeldung). Gibt nur die Art preis:
-- 'family', 'single' (neues Konto) oder 'parent' (Beitritt zu einem bestehenden Konto), sonst null.
create or replace function public.check_invite(p_code text)
returns text language sql stable security definer set search_path = public as $$
  select case when account_id is not null then 'parent' else kind end
  from public.invites
  where code = upper(btrim(p_code)) and not revoked and uses < max_uses and (expires_at is null or expires_at > now());
$$;
revoke all on function public.check_invite(text) from public;
grant execute on function public.check_invite(text) to anon, authenticated;

-- 5. Welche der Benutzernamen sind schon vergeben? (für Vorschläge wie clara2; nur Eltern)
create or replace function public.usernames_taken(p_names text[])
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(username), '{}') from public.profiles
  where public.is_parent() and username = any (p_names);
$$;
revoke all on function public.usernames_taken(text[]) from public, anon;
grant execute on function public.usernames_taken(text[]) to authenticated;

-- F76: Der Auth-Dienst legt app_metadata beim Anlegen eines Benutzers erst NACH dem Insert in auth.users an, der Trigger sah sie also nicht
-- ("Registrierung nur mit Einladungscode"). Darum meldet die Edge Function ein Kind vorher hier an (nur Service-Schlüssel, kein Zugriff für Browser)
-- und gibt dem Benutzer ein Einmal-Kennzeichen (user_metadata.kid_nonce) mit, das der Trigger gegen diese Zeile prüft.
create table if not exists public.kid_pending (
  email      text primary key,
  nonce      text not null,
  account_id uuid not null references public.accounts(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.kid_pending enable row level security;
revoke all on public.kid_pending from public, anon, authenticated;

-- 6. Neue Benutzer. Zwei Wege, unterschieden an den App-Metadaten (setzt nur der Service-Schlüssel, nie ein Browser):
--  a) app_metadata.account_id + role ('kid'|'parent'): von der Edge Function angelegt, kein Code nötig.
--  b) user_metadata.invite_code (+ consent = true): Selbstregistrierung, Rolle immer 'parent', nie Betreiber.
-- Sonst bricht die Anlage ab (kein Benutzer entsteht). Der alte Weg "ältestes Konto" (F41) ist weg.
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

-- Kontrolle:
-- select code, kind, account_id, uses, max_uses, expires_at, revoked from public.invites order by created_at desc;

commit;
