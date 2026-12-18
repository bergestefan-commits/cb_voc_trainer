-- Migration: Konten und Rollen (F41), Dezember 2026
-- Einmal im Supabase SQL Editor ausführen (zuerst im lokalen Test, dann live), BEVOR die neue App-Version online geht.
-- Kann gefahrlos mehrfach ausgeführt werden. Läuft in einer Transaktion.
-- Wichtig: Wer danach migration-ebenen.sql oder migration-freischaltungen.sql noch einmal ausführt,
-- muss anschließend diese Datei erneut ausführen (die alten Dateien legen alte Regeln und eine alte ranking() an).
--
begin;

-- Konten und Rollen (F41): Jede Person gehört zu genau einem Konto (Familie oder Einzelperson).
-- Rollen: 'kid' und 'parent'. Das Merkmal profiles.is_operator macht jemanden zum Betreiber der App.
-- Betreiber dürfen Sets und Wörter pflegen und Konten lesen/ändern, Lernstand sehen sie aber nur im eigenen Konto.
-- Eltern sehen Personen, Lernstand und Set-Zuweisung des eigenen Kontos (bis F42 sehen sie alle Sets).

-- 1. Tabelle accounts
create table if not exists public.accounts (
  id          uuid primary key default gen_random_uuid(),
  type        text not null default 'family' check (type in ('family','single')),
  name        text not null check (char_length(name) between 1 and 60),
  plan        text not null default 'beta' check (plan ~ '^[a-z0-9_]{1,24}$'),   -- wird erst mit F46 ausgewertet
  created_at  timestamptz not null default now()
);
alter table public.accounts enable row level security;

-- 2. Spalten an profiles
alter table public.profiles add column if not exists account_id uuid references public.accounts(id) on delete restrict;
alter table public.profiles add column if not exists is_operator boolean not null default false;

-- 3. Startkonto und Zuordnung aller bisherigen Personen
insert into public.accounts (name, type, plan)
select 'Familie Berge', 'family', 'beta'
where not exists (select 1 from public.accounts);

update public.profiles
set account_id = (select id from public.accounts order by created_at, id limit 1)
where account_id is null;

-- 4. Rollen: admin -> parent (+ Betreiber, damit heute niemand Rechte verliert)
alter table public.profiles drop constraint if exists profiles_role_check;
update public.profiles set is_operator = true, role = 'parent' where role = 'admin';
alter table public.profiles add constraint profiles_role_check check (role in ('kid','parent'));

-- 5. Pflichtfeld und Index
alter table public.profiles alter column account_id set not null;
create index if not exists profiles_account_idx on public.profiles (account_id);

-- 6. Hilfsfunktionen (security definer, damit sie nicht selbst an den Zugriffsregeln hängen)
create or replace function public.my_account()
returns uuid language sql stable security definer set search_path = public as $$
  select account_id from public.profiles where id = auth.uid();
$$;

create or replace function public.is_parent()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'parent' from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.is_operator()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_operator from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.can_manage(p uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_parent()
     and exists (select 1 from public.profiles where id = p and account_id = public.my_account());
$$;

-- Name bleibt für die Edge Functions (vokabeln-foto, vokabeln-saetze); gemeint ist jetzt der Betreiber.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_operator();
$$;

create or replace function public.can_see_deck(d text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_parent()
      or exists (select 1 from public.deck_access where user_id = auth.uid() and deck_id = d);
$$;

revoke all on function public.my_account(), public.is_parent(), public.is_operator(),
  public.can_manage(uuid), public.is_admin(), public.can_see_deck(text) from public, anon;
grant execute on function public.my_account(), public.is_parent(), public.is_operator(),
  public.can_manage(uuid), public.is_admin(), public.can_see_deck(text) to authenticated;

-- 7. Zugriffsregeln (alle alten Regeln, auch die *_admin, werden ersetzt)
-- accounts
drop policy if exists "accounts_read"   on public.accounts;
drop policy if exists "accounts_insert" on public.accounts;
drop policy if exists "accounts_update" on public.accounts;
create policy "accounts_read"   on public.accounts for select to authenticated using (id = public.my_account() or public.is_operator());
create policy "accounts_insert" on public.accounts for insert to authenticated with check (public.is_operator());
create policy "accounts_update" on public.accounts for update to authenticated using (public.is_operator()) with check (public.is_operator());

-- profiles
drop policy if exists "profiles_read"   on public.profiles;
drop policy if exists "profiles_admin"  on public.profiles;
drop policy if exists "profiles_update" on public.profiles;
create policy "profiles_read"   on public.profiles for select to authenticated
  using (id = auth.uid() or public.can_manage(id) or public.is_operator());
create policy "profiles_update" on public.profiles for update to authenticated
  using (public.can_manage(id)) with check (public.can_manage(id));
-- Spaltenrechte: nur display_name ist über die API änderbar. Rolle, Konto und Betreiber-Merkmal setzt
-- bis F43/F47 nur der Betreiber per SQL im Dashboard; Avatar, Farbe und Titel gehen über set_look().
revoke insert, update, delete on public.profiles from authenticated;
grant update (display_name) on public.profiles to authenticated;

-- Lernstand und Belohnungen: lesen selbst oder Eltern des Kontos; schreiben nur selbst (Regeln für insert/update/delete bleiben)
drop policy if exists "progress_read"      on public.progress;
drop policy if exists "practice_days_read" on public.practice_days;
drop policy if exists "deck_days_read"     on public.deck_days;
drop policy if exists "badges_read"        on public.badges;
create policy "progress_read"      on public.progress      for select to authenticated using (user_id    = auth.uid() or public.can_manage(user_id));
create policy "practice_days_read" on public.practice_days for select to authenticated using (profile_id = auth.uid() or public.can_manage(profile_id));
create policy "deck_days_read"     on public.deck_days     for select to authenticated using (profile_id = auth.uid() or public.can_manage(profile_id));
create policy "badges_read"        on public.badges        for select to authenticated using (profile_id = auth.uid() or public.can_manage(profile_id));

-- deck_access
drop policy if exists "deck_access_read"   on public.deck_access;
drop policy if exists "deck_access_admin"  on public.deck_access;
drop policy if exists "deck_access_insert" on public.deck_access;
drop policy if exists "deck_access_update" on public.deck_access;
drop policy if exists "deck_access_delete" on public.deck_access;
create policy "deck_access_read"   on public.deck_access for select to authenticated using (user_id = auth.uid() or public.can_manage(user_id));
create policy "deck_access_insert" on public.deck_access for insert to authenticated
  with check (public.can_manage(user_id) and public.can_see_deck(deck_id));
create policy "deck_access_update" on public.deck_access for update to authenticated
  using (public.can_manage(user_id)) with check (public.can_manage(user_id) and public.can_see_deck(deck_id));
create policy "deck_access_delete" on public.deck_access for delete to authenticated using (public.can_manage(user_id));

-- decks und vocab: lesen nach Sichtbarkeit, schreiben nur der Betreiber
drop policy if exists "decks_read"    on public.decks;
drop policy if exists "decks_admin"   on public.decks;
drop policy if exists "decks_write"   on public.decks;
drop policy if exists "vocab_read"    on public.vocab;
drop policy if exists "vocab_admin"   on public.vocab;
drop policy if exists "vocab_write"   on public.vocab;
create policy "decks_read"  on public.decks for select to authenticated using (public.can_see_deck(id));
create policy "decks_write" on public.decks for all    to authenticated using (public.is_operator()) with check (public.is_operator());
create policy "vocab_read"  on public.vocab for select to authenticated using (public.can_see_deck(deck));
create policy "vocab_write" on public.vocab for all    to authenticated using (public.is_operator()) with check (public.is_operator());

-- app_settings: lesen alle Angemeldeten, ändern nur der Betreiber
drop policy if exists "app_settings_admin"  on public.app_settings;
drop policy if exists "app_settings_update" on public.app_settings;
create policy "app_settings_update" on public.app_settings for update to authenticated
  using (public.is_operator()) with check (public.is_operator());

revoke all on public.accounts from anon;

-- 8. Neue Personen (Übergang bis F43): account_id aus den Metadaten, sonst das älteste Konto.
-- Rolle immer 'kid', is_operator immer false.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  uname text := lower(split_part(new.email, '@', 1));
  acc uuid;
begin
  begin
    acc := (new.raw_user_meta_data->>'account_id')::uuid;
  exception when others then
    acc := null;
  end;
  if acc is null or not exists (select 1 from public.accounts where id = acc) then
    select id into acc from public.accounts order by created_at, id limit 1;
  end if;
  insert into public.profiles (id, username, display_name, account_id, role, is_operator)
  values (new.id, uname, initcap(uname), acc, 'kid', false)
  on conflict (id) do nothing;
  return new;
end;
$$;

-- 9. Rangliste: nur Kinder des eigenen Kontos
drop function if exists public.ranking(date);
create or replace function public.ranking(p_today date default null)
returns table (display_name text, points bigint, week_points bigint, is_me boolean, avatar text, title text)
language sql stable security definer set search_path = public as $$
  with t as (
    select greatest(least(coalesce(p_today, current_date), current_date + 1), current_date - 1) as today
  ), pts as (
    select profile_id, datum, points from public.deck_days
    union all
    select profile_id, datum, points from public.practice_days
  )
  select p.display_name,
         coalesce(sum(x.points), 0)::bigint,
         coalesce(sum(x.points) filter (where x.datum between (select today from t) - 6 and (select today from t)), 0)::bigint,
         p.id = auth.uid(),
         p.avatar,
         p.title
  from public.profiles p
  left join pts x on x.profile_id = p.id
  where p.role = 'kid'
    and p.account_id = public.my_account()
    and auth.uid() is not null
    and exists (select 1 from public.app_settings s where s.ranking_enabled)
  group by p.id, p.display_name, p.avatar, p.title
  order by 3 desc, 2 desc, p.display_name;
$$;
revoke all on function public.ranking(date) from public, anon;
grant execute on function public.ranking(date) to authenticated;

-- Kontrolle:
-- select username, role, is_operator, account_id from public.profiles order by username;
-- Nach der Migration einmalig: Betreiber-Merkmal bei allen außer dir entfernen, z. B.
-- update public.profiles set is_operator = false where username <> 'stefan';

commit;
