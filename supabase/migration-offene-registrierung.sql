-- F46b: Offene Registrierung ohne Einladungscode, mit Schutz. Einmal im SQL Editor ausführen (nach migration-tarife.sql
-- und migration-inaktive-konten.sql). Kann gefahrlos erneut ausgeführt werden.
-- Der Schalter ist AUS, bis der Betreiber ihn auf betreiber-system.html einschaltet.
-- Wird migration-konten, -registrierung oder -datenschutz erneut ausgeführt, ersetzt das handle_new_user():
-- danach diese Datei noch einmal ausführen (sonst ist nur die Anmeldung mit Code möglich).

begin;

-- 1. Schalter und Grenzen (nur der Betreiber ändert sie, betreiber-system.html)
alter table public.app_settings add column if not exists open_signup boolean not null default false;
alter table public.app_settings add column if not exists open_signup_daily_max int not null default 30;
alter table public.app_settings add column if not exists free_ai_daily_max int not null default 50;
alter table public.app_settings drop constraint if exists app_settings_signup_limits;
alter table public.app_settings add constraint app_settings_signup_limits
  check (open_signup_daily_max between 0 and 10000 and free_ai_daily_max between 0 and 10000);

-- Konten, die ohne Einladungscode entstanden sind (nur diese räumt konten-aufraeumen auf, wenn nie bestätigt)
alter table public.accounts add column if not exists self_signup boolean not null default false;

-- 2. Tageszähler (neue offene Konten, Gratis-KI-Versuche). Keine Personendaten.
create table if not exists public.daily_counter (
  day  date not null,
  kind text not null check (kind ~ '^[a-z_]{1,30}$'),
  n    int  not null check (n >= 0),
  primary key (day, kind)
);
alter table public.daily_counter enable row level security;
revoke all on public.daily_counter from anon, authenticated;
grant select on public.daily_counter to authenticated;
drop policy if exists daily_counter_operator on public.daily_counter;
create policy daily_counter_operator on public.daily_counter for select to authenticated using (public.is_operator());

-- Zählt um eins hoch, solange die Grenze nicht erreicht ist (in einem Schritt, auch bei gleichzeitigen Aufrufen).
create or replace function public.count_up(p_kind text, p_max int)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if coalesce(p_max, 0) <= 0 then return false; end if;
  insert into public.daily_counter as c (day, kind, n)
  values ((now() at time zone 'Europe/Berlin')::date, p_kind, 1)
  on conflict (day, kind) do update set n = c.n + 1 where c.n < p_max;
  return found;
end;
$$;
revoke all on function public.count_up(text, int) from public, anon, authenticated;

-- 3. Wegwerf-Adressen. Erweitern im SQL Editor: insert into public.blocked_domains values ('beispiel.de');
create table if not exists public.blocked_domains (
  domain text primary key check (domain = lower(domain) and domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$')
);
alter table public.blocked_domains enable row level security;
revoke all on public.blocked_domains from anon, authenticated;
grant select, insert, delete on public.blocked_domains to authenticated;
drop policy if exists blocked_domains_operator on public.blocked_domains;
create policy blocked_domains_operator on public.blocked_domains for all to authenticated
  using (public.is_operator()) with check (public.is_operator());
insert into public.blocked_domains (domain) values
  ('10minutemail.com'), ('10minutemail.net'), ('dispostable.com'), ('emailondeck.com'), ('fakeinbox.com'),
  ('getairmail.com'), ('getnada.com'), ('guerrillamail.com'), ('guerrillamail.de'), ('guerrillamail.net'),
  ('mailcatch.com'), ('maildrop.cc'), ('mailinator.com'), ('mailnesia.com'), ('mintemail.com'),
  ('moakt.com'), ('mohmal.com'), ('sharklasers.com'), ('spamgourmet.com'), ('temp-mail.org'),
  ('tempmail.com'), ('tempmailo.com'), ('throwawaymail.com'), ('trashmail.com'), ('trashmail.de'),
  ('wegwerfmail.de'), ('wegwerfmail.net'), ('yopmail.com'), ('yopmail.fr')
on conflict (domain) do nothing;

-- Gesperrt ist die Domain selbst und jede Unterdomain davon.
create or replace function public.email_blocked(p_email text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.blocked_domains b
    where split_part(lower(p_email), '@', 2) = b.domain or split_part(lower(p_email), '@', 2) like '%.' || b.domain);
$$;
revoke all on function public.email_blocked(text) from public, anon, authenticated;

-- 4. Für die Registrierungsseite (ohne Anmeldung): ist offen, und würde diese Adresse gerade angenommen?
--    Nur für freundliche Meldungen. Durchgesetzt wird alles im Trigger unten.
create or replace function public.signup_mode()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('open', coalesce((select open_signup from public.app_settings where id), false));
$$;
create or replace function public.signup_check(p_email text)
returns text language sql stable security definer set search_path = public as $$
  select case
    when not coalesce(s.open_signup, false) then 'closed'
    when public.email_blocked(p_email) then 'domain'
    when coalesce((select c.n from public.daily_counter c where c.kind = 'signup' and c.day = (now() at time zone 'Europe/Berlin')::date), 0)
         >= s.open_signup_daily_max then 'full'
    else 'ok' end
  from public.app_settings s where s.id;
$$;
revoke all on function public.signup_mode(), public.signup_check(text) from public;
grant execute on function public.signup_mode(), public.signup_check(text) to anon, authenticated;

-- 5. Anlegen eines Kontos: wie bisher (Kind, Einladungscode), neu der Weg ohne Code.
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
  kind text := coalesce(um->>'account_type', ''); cfg public.app_settings; selbst boolean := false;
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
    if v_code = '' then
      -- F46b: ohne Code nur, wenn der Betreiber die offene Registrierung eingeschaltet hat
      select * into cfg from public.app_settings where id;
      if not coalesce(cfg.open_signup, false) or kind not in ('family','single') then
        raise exception 'Registrierung nur mit Einladungscode.';
      end if;
      selbst := true;
    end if;
    if lower(new.email) like '%.local' then raise exception 'Bitte eine echte E-Mail-Adresse angeben.'; end if;
    if coalesce(um->>'consent', '') <> 'true' then raise exception 'Einwilligung fehlt.'; end if;
    if selbst then
      if coalesce(new.email, '') !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'Bitte eine echte E-Mail-Adresse angeben.'; end if;
      if public.email_blocked(new.email) then raise exception 'Wegwerf-Adressen sind nicht erlaubt.'; end if;
      if not public.count_up('signup', cfg.open_signup_daily_max) then
        raise exception 'Heute sind leider keine neuen Anmeldungen mehr möglich, versuch es morgen wieder.';
      end if;
    else
      update public.invites set uses = uses + 1
      where invites.code = v_code and not revoked and uses < max_uses and (expires_at is null or expires_at > now())
      returning * into inv;
      if inv.code is null then raise exception 'Der Einladungscode ist ungültig oder abgelaufen.'; end if;
    end if;
    r := 'parent'; consent := now();
    if (um->>'consent_version') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then cver := um->>'consent_version'; end if;   -- F44: Version des Datenschutztextes
    if dname is null then dname := initcap(local_part); end if;
    if inv.account_id is not null then
      acc := inv.account_id;
    else
      if not selbst then kind := inv.kind; end if;
      insert into public.accounts (type, name, plan, invite_code, self_signup)
      values (kind, case when kind = 'family' then left('Familie ' || dname, 60) else left(dname, 60) end,
              case when selbst then 'free' else inv.plan end, inv.code, selbst)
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

-- 6. Gemeinsames Tagesbudget für KI-Versuche aller Gratis-Konten. Als Trigger auf ai_usage, damit er auch gilt,
--    wenn use_feature neu angelegt wird. Fehlgeschlagene Versuche zählen mit (sie können trotzdem Geld kosten).
create or replace function public.ai_usage_free_budget()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.account_id is null or public.is_operator() or public.effective_plan(new.account_id) <> 'free' then return new; end if;
  if exists (select 1 from public.account_features f where f.account_id = new.account_id and f.feature = new.feature
             and (f.until is null or f.until > now())) then return new; end if;
  if not public.count_up('free_ai', (select free_ai_daily_max from public.app_settings where id)) then
    raise exception 'Für heute sind alle Gratis-Versuche vergeben.' using errcode = 'VH002';
  end if;
  return new;
end;
$$;
drop trigger if exists ai_usage_free_budget_trg on public.ai_usage;
create trigger ai_usage_free_budget_trg before insert on public.ai_usage
  for each row execute function public.ai_usage_free_budget();

-- 7. Nie bestätigte offene Konten (für die Function konten-aufraeumen, nur service_role).
create or replace function public.unconfirmed_signups()
returns table (account_id uuid)
language sql stable security definer set search_path = public, auth as $$
  select a.id from public.accounts a
  where a.self_signup and a.created_at < now() - interval '7 days'
    and not exists (select 1 from public.profiles p join auth.users u on u.id = p.id
                    where p.account_id = a.id and (p.is_operator or u.email_confirmed_at is not null or u.last_sign_in_at is not null));
$$;
revoke all on function public.unconfirmed_signups() from public, anon, authenticated;
grant execute on function public.unconfirmed_signups() to service_role;

commit;
