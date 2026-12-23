-- F46a: Tarife mit Grenzen und Kontingenten. Im Supabase SQL-Editor ausführen (wiederholbar).
-- Nach migration-betreiber, migration-sets-eigentuemer und migration-ranglisten-gruppen ausführen; wird eine davon erneut ausgeführt, diese Datei danach nochmal.
-- Bestehende Konten (Tarif 'beta') verhalten sich wie vorher.

alter table public.accounts add column if not exists plan_until timestamptz;   -- null = unbefristet

-- 1. Grenzen je Tarif: die einzige Quelle der Zahlen. value null = unbegrenzt, 0 = nicht enthalten.
--    period gilt nur für KI-Funktionen: 'month' = je Kalendermonat, 'total' = einmalig. Ändern: hier im SQL-Editor (update), ohne Deploy.
create table if not exists public.plan_limits (
  plan   text not null check (plan ~ '^[a-z0-9_]{1,24}$'),
  key    text not null check (key ~ '^[a-z_]{1,30}$'),
  value  int check (value is null or value >= 0),
  period text check (period is null or period in ('month','total')),
  primary key (plan, key)
);
alter table public.plan_limits enable row level security;
revoke all on public.plan_limits from anon, authenticated;
grant select on public.plan_limits to authenticated;
drop policy if exists plan_limits_read on public.plan_limits;
create policy plan_limits_read on public.plan_limits for select to authenticated using (true);

-- Startwerte. "do nothing": eigene Änderungen bleiben beim erneuten Ausführen erhalten.
insert into public.plan_limits (plan, key, value, period) values
  ('beta',   'kids', 6, null),    ('beta',   'decks', null, null), ('beta',   'shared_in', null, null), ('beta',   'rank_groups', 5, null),
  ('beta',   'photo_import', 0, 'month'), ('beta',   'example_sentences', 0, 'month'),
  ('free',   'kids', 1, null),    ('free',   'decks', 3, null),    ('free',   'shared_in', 3, null),    ('free',   'rank_groups', 1, null),
  ('free',   'photo_import', 3, 'total'), ('free',   'example_sentences', 0, 'month'),
  ('family', 'kids', 5, null),    ('family', 'decks', 50, null),   ('family', 'shared_in', null, null), ('family', 'rank_groups', 5, null),
  ('family', 'photo_import', 30, 'month'), ('family', 'example_sentences', 10, 'month'),
  ('single', 'kids', 0, null),    ('single', 'decks', 50, null),   ('single', 'shared_in', null, null), ('single', 'rank_groups', 5, null),
  ('single', 'photo_import', 20, 'month'), ('single', 'example_sentences', 10, 'month')
on conflict (plan, key) do nothing;

-- 2. Gültiger Tarif eines Kontos: abgelaufen oder unbekannt = 'free'. Gelöscht wird dabei nie etwas.
create or replace function public.effective_plan(p_account uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when a.plan_until is not null and a.plan_until <= now() then 'free'
    when not exists (select 1 from public.plan_limits l where l.plan = a.plan) then 'free'
    else a.plan end
  from public.accounts a where a.id = p_account;
$$;

-- Grenze eines Kontos (null = unbegrenzt). Nur für die Datenbank und die Edge Functions (service_role).
create or replace function public.plan_limit(p_account uuid, p_key text)
returns int language sql stable security definer set search_path = public as $$
  select l.value from public.plan_limits l where l.plan = public.effective_plan(p_account) and l.key = p_key;
$$;
revoke all on function public.effective_plan(uuid), public.plan_limit(uuid, text) from public, anon, authenticated;
grant execute on function public.effective_plan(uuid), public.plan_limit(uuid, text) to service_role;

-- 3. Eigene Sets: Obergrenze beim Anlegen (nicht für den Betreiber; Starter-Sets zählen nicht).
create or replace function public.decks_plan_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare lim int;
begin
  if auth.uid() is null or public.is_operator() then return new; end if;
  lim := public.plan_limit(new.owner_account, 'decks');
  if lim is not null and (select count(*) from public.decks where owner_account = new.owner_account and not starter) >= lim then
    raise exception 'Dein Tarif hat eine Grenze für eigene Sets: %.', lim using errcode = 'VH001';
  end if;
  return new;
end;
$$;
-- Läuft nach decks_guard_trg (alphabetisch), owner_account ist dann gesetzt.
drop trigger if exists decks_plan_limit_trg on public.decks;
create trigger decks_plan_limit_trg before insert on public.decks
  for each row execute function public.decks_plan_limit();

-- 4. Geteilte Sets anderer Familien: Teilen geht immer, begrenzt ist die Nutzung beim Empfänger.
--    Die ältesten Freigaben haben Platz, weitere warten. Sets, die für alle freigegeben sind, zählen nicht.
create or replace function public.share_has_room(p_deck text, p_account uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  lim int := public.plan_limit(p_account, 'shared_in');
  since timestamptz;
begin
  if lim is null then return true; end if;
  select created_at into since from public.deck_shares where deck_id = p_deck and account_id = p_account;
  if since is null then return false; end if;
  return (select count(*) from public.deck_shares s join public.decks k on k.id = s.deck_id
          where s.account_id = p_account and k.visibility <> 'shared' and k.owner_account <> p_account
            and (s.created_at, s.deck_id) <= (since, p_deck)) <= lim;
end;
$$;
revoke all on function public.share_has_room(text, uuid) from public, anon, authenticated;

create or replace function public.deck_visible(d text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.decks k
    where k.id = d and (
      k.owner_account = public.my_account()
      or k.visibility = 'shared'
      or (exists (select 1 from public.deck_shares s where s.deck_id = k.id and s.account_id = public.my_account())
          and public.share_has_room(k.id, public.my_account()))
      or (k.visibility = 'premium' and exists (
            select 1 from public.account_decks a
            where a.deck_id = k.id and a.account_id = public.my_account()
              and (a.valid_until is null or a.valid_until > now())))
    )
  );
$$;

-- Geteilte Sets, für die gerade kein Platz ist (nur Name und Sprache, keine Wörter).
create or replace function public.waiting_shares()
returns table (deck_id text, name text, lang_name text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select k.id, k.name, k.lang_name, s.created_at
  from public.deck_shares s join public.decks k on k.id = s.deck_id
  where public.is_parent() and s.account_id = public.my_account() and k.visibility <> 'shared' and k.owner_account <> s.account_id
    and not public.share_has_room(k.id, s.account_id)
  order by s.created_at, k.id;
$$;

-- 5. Ranglisten: Obergrenze aus dem Tarif statt fest 5 (sonst wie in migration-ranglisten-gruppen.sql).
create or replace function public.create_rank_group(p_name text, p_deck text default null, p_profiles uuid[] default '{}')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  acc uuid := public.my_account();
  lim int;
  gid uuid; pid uuid; nm text := btrim(coalesce(p_name, ''));
begin
  if not public.is_parent() then raise exception 'Nur Eltern legen Ranglisten an.' using errcode = '42501'; end if;
  if char_length(nm) < 1 or char_length(nm) > 30 then raise exception 'Der Name braucht 1 bis 30 Zeichen.' using errcode = '22023'; end if;
  lim := public.plan_limit(acc, 'rank_groups');
  if lim is not null and (select count(*) from public.rank_groups where owner_account = acc) >= lim then
    raise exception 'Dein Tarif hat eine Grenze für eigene Ranglisten: %.', lim using errcode = '54000';
  end if;
  if p_deck is not null and not public.can_see_deck(p_deck) then raise exception 'Dieses Set ist nicht sichtbar.' using errcode = '42501'; end if;
  if coalesce(array_length(p_profiles, 1), 0) > 30 then raise exception 'Höchstens 30 Mitglieder.' using errcode = '54000'; end if;
  insert into public.rank_groups (name, owner_account, deck_id, join_code)
  values (nm, acc, p_deck, public.gen_group_code()) returning id into gid;
  foreach pid in array coalesce(p_profiles, '{}') loop
    if not public.can_manage(pid) then raise exception 'Das ist nicht deine Person.' using errcode = '42501'; end if;
    insert into public.rank_group_members (group_id, profile_id) values (gid, pid) on conflict do nothing;
  end loop;
  return gid;
end;
$$;

-- 6. KI-Funktionen: prüfen und in einem Schritt zählen (sonst könnten parallele Aufrufe die Grenze überlisten).
--    Betreiber und eine Freigabe (account_features) gehen am Tarif vorbei. Antwort: ok, reason ('ok'|'plan'|'quota'), used, limit, period, usage_id.
create or replace function public.use_feature(p_feature text, p_model text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  acc uuid := public.my_account();
  lim int; per text; used int; uid_ bigint;
  granted boolean;
begin
  if not public.is_parent() or p_feature is null or p_feature !~ '^[a-z_]{1,30}$' then
    return jsonb_build_object('ok', false, 'reason', 'plan');
  end if;
  perform pg_advisory_xact_lock(hashtext('use_feature:' || acc::text));
  granted := public.is_operator() or exists (select 1 from public.account_features f
    where f.account_id = acc and f.feature = p_feature and (f.until is null or f.until > now()));
  if not granted then
    select l.value, l.period into lim, per from public.plan_limits l where l.plan = public.effective_plan(acc) and l.key = p_feature;
    if not found or lim = 0 then return jsonb_build_object('ok', false, 'reason', 'plan'); end if;
    if lim is not null then
      used := public.ai_used(acc, p_feature, per);
      if used >= lim then return jsonb_build_object('ok', false, 'reason', 'quota', 'used', used, 'limit', lim, 'period', per); end if;
    end if;
  end if;
  insert into public.ai_usage (account_id, profile_id, feature, model)
  values (acc, auth.uid(), p_feature, left(p_model, 80)) returning id into uid_;
  return jsonb_build_object('ok', true, 'reason', 'ok', 'usage_id', uid_);
end;
$$;

-- Verbrauch eines Kontos: im laufenden Kalendermonat (deutsche Zeit) oder insgesamt.
create or replace function public.ai_used(p_account uuid, p_feature text, p_period text)
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from public.ai_usage u
  where u.account_id = p_account and u.feature = p_feature
    and (p_period = 'total' or u.created_at >= date_trunc('month', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin');
$$;
revoke all on function public.ai_used(uuid, text, text) from public, anon, authenticated;

-- Fehlgeschlagene Aufrufe zählen nicht. Nur die Edge Functions (service_role), sonst könnte man sich Kontingent zurückholen.
create or replace function public.refund_ai_usage(p_id bigint)
returns void language sql security definer set search_path = public as $$
  delete from public.ai_usage where id = p_id and created_at > now() - interval '1 hour';
$$;
revoke all on function public.refund_ai_usage(bigint) from public, anon, authenticated;
grant execute on function public.refund_ai_usage(bigint) to service_role;

-- 7. Der eigene Tarif mit Grenzen und Verbrauch (für die Oberfläche der Eltern).
create or replace function public.my_plan()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  acc uuid := public.my_account();
  a public.accounts;
  eff text;
begin
  if not public.is_parent() then raise exception 'Nur für Eltern.' using errcode = '42501'; end if;
  select * into a from public.accounts where id = acc;
  eff := public.effective_plan(acc);
  return jsonb_build_object(
    'plan', a.plan, 'effective_plan', eff, 'plan_until', a.plan_until,
    'limits', coalesce((select jsonb_object_agg(l.key, jsonb_build_object('value', l.value, 'period', l.period))
                        from public.plan_limits l where l.plan = eff), '{}'::jsonb),
    'used', jsonb_build_object(
      'kids', (select count(*) from public.profiles where account_id = acc and role = 'kid'),
      'decks', (select count(*) from public.decks where owner_account = acc and not starter),
      'shared_in', (select count(*) from public.deck_shares s join public.decks k on k.id = s.deck_id
                    where s.account_id = acc and k.visibility <> 'shared' and k.owner_account <> acc),
      'rank_groups', (select count(*) from public.rank_groups where owner_account = acc),
      'photo_import', public.ai_used(acc, 'photo_import',
         (select period from public.plan_limits where plan = eff and key = 'photo_import')),
      'example_sentences', public.ai_used(acc, 'example_sentences',
         (select period from public.plan_limits where plan = eff and key = 'example_sentences'))),
    'granted', to_jsonb(public.my_features()));
end;
$$;

-- 8. Betreiber: Ablaufdatum setzen und alle Konten mit Tarifstand lesen.
create or replace function public.set_account_plan_until(p_account uuid, p_until timestamptz)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_operator() then raise exception 'Nur für den Betreiber.' using errcode = '42501'; end if;
  update public.accounts set plan_until = p_until where id = p_account;
  if not found then raise exception 'Konto nicht gefunden.' using errcode = '22023'; end if;
end;
$$;

create or replace function public.plans_overview()
returns table (account_id uuid, plan_until timestamptz, effective_plan text, kids_limit int, decks_limit int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_operator() then raise exception 'Nur für den Betreiber.' using errcode = '42501'; end if;
  return query
  select a.id, a.plan_until, public.effective_plan(a.id), public.plan_limit(a.id, 'kids'), public.plan_limit(a.id, 'decks')
  from public.accounts a;
end;
$$;

revoke all on function public.waiting_shares(), public.use_feature(text, text), public.my_plan(),
  public.set_account_plan_until(uuid, timestamptz), public.plans_overview() from public, anon;
grant execute on function public.waiting_shares(), public.use_feature(text, text), public.my_plan(),
  public.set_account_plan_until(uuid, timestamptz), public.plans_overview() to authenticated;
