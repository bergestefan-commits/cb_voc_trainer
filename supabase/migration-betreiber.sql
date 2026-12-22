-- Migration: Betreiber-Ansicht (F47), Dezember 2026
-- Einmal im Supabase SQL Editor ausführen (zuerst im lokalen Test, dann live). Kann gefahrlos mehrfach ausgeführt werden.
-- Neu: app_settings.photo_enabled, Tabellen account_features und ai_usage, Funktionen has_feature, my_features, log_ai_usage,
-- set_account_feature, set_account_plan, accounts_overview, rank_groups_all, moderate_rank_group. Keine bestehenden Rechte ändern sich.
-- Danach: `supabase functions deploy vokabeln-foto vokabeln-saetze` (die Functions prüfen jetzt die Freigabe und schreiben das Protokoll).
-- Bis dahin laufen die alten Functions unverändert weiter.
begin;

-- F47: Betreiber-Ansicht. Konten-Liste, Tarif von Hand, Funktionsfreigaben je Konto, KI-Nutzungsprotokoll,
-- Ranglisten-Moderation und globaler Schalter für die Foto-Funktion.
-- Rechte: alles Schreibende läuft über security-definer-Funktionen; der Betreiber sieht nur Zählwerte und das letzte Datum, keine Lerndaten.

-- 1. Foto-Schalter (Notbremse bei Kosten)
alter table public.app_settings add column if not exists photo_enabled boolean not null default true;

-- 2. Funktionsfreigaben je Konto (Schlüssel siehe FEATURES in rules.js)
create table if not exists public.account_features (
  account_id uuid not null references public.accounts(id) on delete cascade,
  feature    text not null check (feature ~ '^[a-z_]{1,30}$'),
  until      timestamptz,
  note       text check (note is null or char_length(note) <= 200),
  created_at timestamptz not null default now(),
  primary key (account_id, feature)
);
alter table public.account_features enable row level security;
revoke all on public.account_features from anon, authenticated;
grant select on public.account_features to authenticated;
drop policy if exists account_features_read on public.account_features;
create policy account_features_read on public.account_features for select to authenticated
  using (public.is_operator() or (public.is_parent() and account_id = public.my_account()));

-- 3. KI-Nutzungsprotokoll (nur Zähler: wer, welche Funktion, welches Modell; keine Inhalte)
create table if not exists public.ai_usage (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  account_id uuid references public.accounts(id) on delete cascade,
  profile_id uuid,
  feature    text not null check (feature ~ '^[a-z_]{1,30}$'),
  model      text check (model is null or char_length(model) <= 80)
);
create index if not exists ai_usage_account_idx on public.ai_usage (account_id, created_at desc);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

-- 4. Hat die angemeldete Person die Funktion? Betreiber immer, Eltern nur mit gültiger Freigabe ihres Kontos.
create or replace function public.has_feature(p_feature text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_operator() or (
    public.is_parent() and exists (
      select 1 from public.account_features f
      where f.account_id = public.my_account() and f.feature = p_feature and (f.until is null or f.until > now())));
$$;

-- Freigegebene Funktionen des eigenen Kontos (für die Oberfläche; Betreiber bekommt die Liste seiner eigenen Zeilen)
create or replace function public.my_features()
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(f.feature order by f.feature), '{}')
  from public.account_features f
  where public.is_parent() and f.account_id = public.my_account() and (f.until is null or f.until > now());
$$;

-- Eintrag für das Protokoll; die Edge Functions rufen das mit dem Token der Person auf.
create or replace function public.log_ai_usage(p_feature text, p_model text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_parent() then return; end if;
  insert into public.ai_usage (account_id, profile_id, feature, model)
  values (public.my_account(), auth.uid(), left(coalesce(p_feature, ''), 30), left(p_model, 80));
end;
$$;

-- 5. Freigabe setzen oder entziehen (nur Betreiber)
create or replace function public.set_account_feature(p_account uuid, p_feature text, p_on boolean, p_until timestamptz default null, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_operator() then raise exception 'Nur für den Betreiber.' using errcode = '42501'; end if;
  if p_feature is null or p_feature !~ '^[a-z_]{1,30}$' then raise exception 'Ungültige Funktion.' using errcode = '22023'; end if;
  if not exists (select 1 from public.accounts where id = p_account) then raise exception 'Konto nicht gefunden.' using errcode = '22023'; end if;
  if p_on then
    insert into public.account_features (account_id, feature, until, note) values (p_account, p_feature, p_until, nullif(btrim(p_note), ''))
    on conflict (account_id, feature) do update set until = excluded.until, note = excluded.note;
  else
    delete from public.account_features where account_id = p_account and feature = p_feature;
  end if;
end;
$$;

-- 6. Tarif von Hand (wirkt erst mit F46, bis dahin nur Anzeige)
create or replace function public.set_account_plan(p_account uuid, p_plan text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_operator() then raise exception 'Nur für den Betreiber.' using errcode = '42501'; end if;
  if p_plan is null or p_plan !~ '^[a-z0-9_]{1,24}$' then raise exception 'Ungültiger Tarif.' using errcode = '22023'; end if;
  update public.accounts set plan = p_plan where id = p_account;
  if not found then raise exception 'Konto nicht gefunden.' using errcode = '22023'; end if;
end;
$$;

-- 7. Konten-Liste: nur Zählwerte und das letzte Datum (RLS zeigt dem Betreiber fremde Lernstände bewusst nicht, F41)
create or replace function public.accounts_overview()
returns table (id uuid, name text, type text, plan text, created_at timestamptz, parents int, kids int, decks int, words int,
               last_active timestamptz, ai_30d int, features text[])
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.is_operator() then raise exception 'Nur für den Betreiber.' using errcode = '42501'; end if;
  return query
  select a.id, a.name, a.type, a.plan, a.created_at,
    (select count(*)::int from public.profiles p where p.account_id = a.id and p.role = 'parent'),
    (select count(*)::int from public.profiles p where p.account_id = a.id and p.role = 'kid'),
    (select count(*)::int from public.decks d where d.owner_account = a.id),
    (select count(*)::int from public.vocab v join public.decks d on d.id = v.deck where d.owner_account = a.id),
    greatest(
      (select max(u.last_sign_in_at) from public.profiles p join auth.users u on u.id = p.id where p.account_id = a.id),
      (select max(dd.datum)::timestamptz from public.practice_days dd join public.profiles p on p.id = dd.profile_id where p.account_id = a.id)),
    (select count(*)::int from public.ai_usage au where au.account_id = a.id and au.created_at > now() - interval '30 days'),
    coalesce((select array_agg(f.feature order by f.feature) from public.account_features f
              where f.account_id = a.id and (f.until is null or f.until > now())), '{}')
  from public.accounts a
  order by a.name;
end;
$$;

-- 8. Ranglisten-Moderation: alle Gruppen mit Eigentümer und Mitgliederzahl (ohne Beitrittscode)
create or replace function public.rank_groups_all()
returns table (id uuid, name text, owner_account uuid, owner_name text, deck_id text, enabled boolean, members int, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_operator() then raise exception 'Nur für den Betreiber.' using errcode = '42501'; end if;
  return query
  select g.id, g.name, g.owner_account, a.name, g.deck_id, g.enabled,
    (select count(*)::int from public.rank_group_members m where m.group_id = g.id), g.created_at
  from public.rank_groups g join public.accounts a on a.id = g.owner_account
  order by g.created_at desc;
end;
$$;

create or replace function public.moderate_rank_group(p_group uuid, p_enabled boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_operator() then raise exception 'Nur für den Betreiber.' using errcode = '42501'; end if;
  update public.rank_groups set enabled = coalesce(p_enabled, enabled) where id = p_group;
  if not found then raise exception 'Rangliste nicht gefunden.' using errcode = '22023'; end if;
end;
$$;

revoke all on function public.has_feature(text), public.my_features(), public.log_ai_usage(text, text),
  public.set_account_feature(uuid, text, boolean, timestamptz, text), public.set_account_plan(uuid, text),
  public.accounts_overview(), public.rank_groups_all(), public.moderate_rank_group(uuid, boolean) from public, anon;
grant execute on function public.has_feature(text), public.my_features(), public.log_ai_usage(text, text),
  public.set_account_feature(uuid, text, boolean, timestamptz, text), public.set_account_plan(uuid, text),
  public.accounts_overview(), public.rank_groups_all(), public.moderate_rank_group(uuid, boolean) to authenticated;

commit;
