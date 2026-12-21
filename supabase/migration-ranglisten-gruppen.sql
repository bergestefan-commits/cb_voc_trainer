-- Migration: Ranglisten-Gruppen (F30), Dezember 2026
-- Einmal im Supabase SQL Editor ausführen (zuerst im lokalen Test, dann live), BEVOR die neue App-Version online geht.
-- Setzt migration-konten.sql (F41), migration-sets-eigentuemer.sql (F42, share_attempts) und migration-person-verschieben.sql (F72) voraus.
-- Kann gefahrlos mehrfach ausgeführt werden.
--
-- Die Rangliste hängt nicht mehr am globalen Schalter app_settings.ranking_enabled, sondern an Gruppen:
-- rank_groups (Name, Eigentümerkonto, optional ein Set, Ein/Aus, Gruppen-Code) und rank_group_members (Kinder und Eltern).
-- Eine Person kann in mehreren Gruppen sein. Aus dem Browser wird nichts direkt geschrieben, alles läuft über Funktionen.
-- Einmalig beim ersten Lauf (erkannt über eine Transaktions-Einstellung, es entsteht keine Hilfstabelle): Ist ranking_enabled an, bekommt jedes Konto mit Kindern eine Gruppe "Familie …" mit seinen Kindern.
-- move_person() (F72) wird ersetzt: Eine verschobene Person verlässt alle Gruppen.
begin;

-- Erster Lauf? (nur dann werden Gruppen aus dem alten Schalter angelegt)
select set_config('f30.first', (to_regclass('public.rank_groups') is null)::text, true);   -- nur für diese Transaktion, keine Tabelle

create table if not exists public.rank_groups (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(btrim(name)) between 1 and 30),
  owner_account uuid not null references public.accounts(id) on delete cascade,
  deck_id       text references public.decks(id) on delete set null,
  enabled       boolean not null default true,
  join_code     text not null unique check (join_code ~ '^[A-Z0-9]{8}$'),
  created_at    timestamptz not null default now()
);
create table if not exists public.rank_group_members (
  group_id   uuid not null references public.rank_groups(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  added_at   timestamptz not null default now(),
  primary key (group_id, profile_id)
);
create index if not exists rank_group_members_profile on public.rank_group_members (profile_id);
alter table public.rank_groups enable row level security;
alter table public.rank_group_members enable row level security;
revoke all on public.rank_groups, public.rank_group_members from anon, authenticated;
-- Nur der Betreiber darf lesen (Moderation, Oberfläche dazu mit F47). Schreiben nie direkt.
grant select on public.rank_groups, public.rank_group_members to authenticated;
drop policy if exists "rank_groups_operator" on public.rank_groups;
create policy "rank_groups_operator" on public.rank_groups for select to authenticated using (public.is_operator());
drop policy if exists "rank_group_members_operator" on public.rank_group_members;
create policy "rank_group_members_operator" on public.rank_group_members for select to authenticated using (public.is_operator());

create or replace function public.gen_group_code()
returns text language plpgsql volatile as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  c text; i int;
begin
  loop
    c := '';
    for i in 1..8 loop c := c || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1); end loop;
    exit when not exists (select 1 from public.rank_groups where join_code = c);
  end loop;
  return c;
end;
$$;
revoke all on function public.gen_group_code() from public, anon, authenticated;

-- Grenzen der Beta (rules.js: GROUP_MAX_MEMBERS, GROUP_MAX_PER_ACCOUNT; später pro Tarif, F46)
-- Darf die angemeldete Person die Gruppe verwalten (Elternteil des Eigentümerkontos oder Betreiber)?
create or replace function public.group_owner(p_group uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_parent() and exists (
    select 1 from public.rank_groups g
    where g.id = p_group and (g.owner_account = public.my_account() or public.is_operator()));
$$;
-- Hat das eigene Konto etwas mit der Gruppe zu tun (Eigentümer oder mit mindestens einer Person Mitglied)?
create or replace function public.group_involved(p_group uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.rank_groups g where g.id = p_group and g.owner_account = public.my_account())
      or exists (select 1 from public.rank_group_members m join public.profiles p on p.id = m.profile_id
                 where m.group_id = p_group and p.account_id = public.my_account());
$$;
revoke all on function public.group_owner(uuid), public.group_involved(uuid) from public, anon;
grant execute on function public.group_owner(uuid), public.group_involved(uuid) to authenticated;

-- Gruppe anlegen. p_profiles = eigene Personen, die gleich Mitglied werden (z. B. alle Kinder).
create or replace function public.create_rank_group(p_name text, p_deck text default null, p_profiles uuid[] default '{}')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  acc uuid := public.my_account();
  gid uuid; pid uuid; nm text := btrim(coalesce(p_name, ''));
begin
  if not public.is_parent() then raise exception 'Nur Eltern legen Ranglisten an.' using errcode = '42501'; end if;
  if char_length(nm) < 1 or char_length(nm) > 30 then raise exception 'Der Name braucht 1 bis 30 Zeichen.' using errcode = '22023'; end if;
  if (select count(*) from public.rank_groups where owner_account = acc) >= 5 then
    raise exception 'Ein Konto kann höchstens 5 Ranglisten haben.' using errcode = '54000';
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

create or replace function public.update_rank_group(p_group uuid, p_name text, p_deck text, p_enabled boolean)
returns void language plpgsql security definer set search_path = public as $$
declare nm text := btrim(coalesce(p_name, ''));
begin
  if not public.group_owner(p_group) then raise exception 'Das ist nicht deine Rangliste.' using errcode = '42501'; end if;
  if char_length(nm) < 1 or char_length(nm) > 30 then raise exception 'Der Name braucht 1 bis 30 Zeichen.' using errcode = '22023'; end if;
  if p_deck is not null and not public.can_see_deck(p_deck) then raise exception 'Dieses Set ist nicht sichtbar.' using errcode = '42501'; end if;
  update public.rank_groups set name = nm, deck_id = p_deck, enabled = coalesce(p_enabled, enabled) where id = p_group;
end;
$$;

create or replace function public.delete_rank_group(p_group uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.group_owner(p_group) then raise exception 'Das ist nicht deine Rangliste.' using errcode = '42501'; end if;
  delete from public.rank_groups where id = p_group;
end;
$$;

create or replace function public.regenerate_group_code(p_group uuid)
returns text language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not public.group_owner(p_group) then raise exception 'Das ist nicht deine Rangliste.' using errcode = '42501'; end if;
  c := public.gen_group_code();
  update public.rank_groups set join_code = c where id = p_group;
  return c;
end;
$$;

-- Mitglied hinzufügen oder entfernen.
-- Hinzufügen: nur eigene Personen, und nur in Gruppen, mit denen das Konto etwas zu tun hat (Beitritt fremder Gruppen läuft über den Code).
-- Entfernen: eigene Personen jederzeit; der Eigentümer zusätzlich jedes Mitglied.
create or replace function public.set_group_member(p_group uuid, p_profile uuid, p_in boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_parent() then raise exception 'Nur für Eltern.' using errcode = '42501'; end if;
  if p_in then
    if not public.can_manage(p_profile) then raise exception 'Das ist nicht deine Person.' using errcode = '42501'; end if;
    if not public.group_involved(p_group) then raise exception 'Du kennst diese Rangliste nicht. Tritt mit dem Code bei.' using errcode = '42501'; end if;
    if not exists (select 1 from public.rank_group_members where group_id = p_group and profile_id = p_profile)
       and (select count(*) from public.rank_group_members where group_id = p_group) >= 30 then
      raise exception 'Die Rangliste ist voll (30 Mitglieder).' using errcode = '54000';
    end if;
    insert into public.rank_group_members (group_id, profile_id) values (p_group, p_profile) on conflict do nothing;
  else
    if not (public.can_manage(p_profile) or public.group_owner(p_group)) then raise exception 'Das darfst du nicht.' using errcode = '42501'; end if;
    delete from public.rank_group_members where group_id = p_group and profile_id = p_profile;
  end if;
end;
$$;

-- Code prüfen (Schritt 1 des Beitritts): gibt {status, name} zurück. status = 'ok' | 'unbekannt' | 'gesperrt'.
-- Fehlversuche zählen wie bei share_deck_with_code (10 pro Stunde und Konto).
create or replace function public.rank_group_preview(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  acc uuid := public.my_account();
  g public.rank_groups;
begin
  if not public.is_parent() then raise exception 'Nur Eltern treten Ranglisten bei.' using errcode = '42501'; end if;
  delete from public.share_attempts where created_at < now() - interval '1 day';
  if (select count(*) from public.share_attempts where account_id = acc and created_at > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('status', 'gesperrt');
  end if;
  select * into g from public.rank_groups where join_code = upper(btrim(coalesce(p_code, '')));
  if g.id is null then
    insert into public.share_attempts (account_id) values (acc);
    return jsonb_build_object('status', 'unbekannt');
  end if;
  return jsonb_build_object('status', 'ok', 'name', g.name,
    'deck', (select name from public.decks where id = g.deck_id), 'members', (select count(*) from public.rank_group_members where group_id = g.id));
end;
$$;

-- Beitritt (Schritt 2): die gewählten eigenen Personen werden Mitglied. Gibt 'ok', 'unbekannt', 'gesperrt' oder 'voll' zurück.
create or replace function public.join_group_by_code(p_code text, p_profiles uuid[])
returns text language plpgsql security definer set search_path = public as $$
declare
  acc uuid := public.my_account();
  g public.rank_groups; pid uuid; added int := 0;
begin
  if not public.is_parent() then raise exception 'Nur Eltern treten Ranglisten bei.' using errcode = '42501'; end if;
  delete from public.share_attempts where created_at < now() - interval '1 day';
  if (select count(*) from public.share_attempts where account_id = acc and created_at > now() - interval '1 hour') >= 10 then return 'gesperrt'; end if;
  select * into g from public.rank_groups where join_code = upper(btrim(coalesce(p_code, '')));
  if g.id is null then
    insert into public.share_attempts (account_id) values (acc);
    return 'unbekannt';
  end if;
  if coalesce(array_length(p_profiles, 1), 0) = 0 then raise exception 'Wähle mindestens eine Person.' using errcode = '22023'; end if;
  foreach pid in array p_profiles loop
    if not public.can_manage(pid) then raise exception 'Das ist nicht deine Person.' using errcode = '42501'; end if;
  end loop;
  -- Platz prüfen (nur wirklich neue Mitglieder zählen)
  if (select count(*) from public.rank_group_members where group_id = g.id)
     + (select count(distinct x) from unnest(p_profiles) x where not exists (select 1 from public.rank_group_members where group_id = g.id and profile_id = x)) > 30 then
    return 'voll';
  end if;
  foreach pid in array p_profiles loop
    insert into public.rank_group_members (group_id, profile_id) values (g.id, pid) on conflict do nothing;
  end loop;
  return 'ok';
end;
$$;

-- Gruppen für die Verwaltung: alle, die dem Konto gehören oder in denen eigene Personen Mitglied sind.
-- Den Gruppen-Code sieht nur das Eigentümerkonto.
create or replace function public.rank_groups_of_account()
returns table (id uuid, name text, deck_id text, enabled boolean, join_code text, is_owner boolean, member_count bigint)
language sql stable security definer set search_path = public as $$
  select g.id, g.name, g.deck_id, g.enabled,
         case when g.owner_account = public.my_account() then g.join_code end,
         g.owner_account = public.my_account(),
         (select count(*) from public.rank_group_members m where m.group_id = g.id)
  from public.rank_groups g
  where public.is_parent() and public.group_involved(g.id)
  order by g.created_at, g.name;
$$;

-- Mitglieder für die Verwaltung. Eigentümerkonto: alle (mit profile_id zum Entfernen). Andere Konten: nur die eigenen Personen.
create or replace function public.rank_group_members_of(p_group uuid)
returns table (profile_id uuid, display_name text, role text, is_mine boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.display_name, p.role, p.account_id = public.my_account()
  from public.rank_group_members m join public.profiles p on p.id = m.profile_id
  where public.is_parent() and public.group_involved(p_group) and m.group_id = p_group
    and (p.account_id = public.my_account()
         or exists (select 1 from public.rank_groups g where g.id = p_group and g.owner_account = public.my_account()))
  order by p.display_name;
$$;

-- Gruppen, in denen die angemeldete Person selbst Mitglied ist (nur eingeschaltete). Für die Kinder-App.
create or replace function public.my_rank_groups()
returns table (id uuid, name text, deck_name text, member_count bigint)
language sql stable security definer set search_path = public as $$
  select g.id, g.name, d.name,
         (select count(*) from public.rank_group_members x where x.group_id = g.id)
  from public.rank_groups g
  join public.rank_group_members m on m.group_id = g.id and m.profile_id = auth.uid()
  left join public.decks d on d.id = g.deck_id
  where g.enabled and auth.uid() is not null
  order by g.name, g.created_at;
$$;

-- Rangliste einer Gruppe: nur für Mitglieder, nur wenn die Gruppe eingeschaltet ist.
-- Mit Set zählen nur die Wortpunkte dieses Sets (deck_days, ohne Tagesbonus), sonst wie bisher deck_days + Tagesbonus.
drop function if exists public.ranking(date);
drop function if exists public.ranking(uuid, date);
create or replace function public.ranking(p_group uuid, p_today date default null)
returns table (display_name text, points bigint, week_points bigint, is_me boolean, avatar text, title text)
language sql stable security definer set search_path = public as $$
  with t as (
    select greatest(least(coalesce(p_today, current_date), current_date + 1), current_date - 1) as today
  ), g as (
    select gr.id, gr.deck_id from public.rank_groups gr
    where gr.id = p_group and gr.enabled and auth.uid() is not null
      and exists (select 1 from public.rank_group_members me where me.group_id = gr.id and me.profile_id = auth.uid())
  ), pts as (
    select d.profile_id, d.datum, d.points from public.deck_days d, g where g.deck_id is null or d.deck_id = g.deck_id
    union all
    select x.profile_id, x.datum, x.points from public.practice_days x, g where g.deck_id is null
  )
  select p.display_name,
         coalesce(sum(x.points), 0)::bigint,
         coalesce(sum(x.points) filter (where x.datum between (select today from t) - 6 and (select today from t)), 0)::bigint,
         p.id = auth.uid(),
         p.avatar,
         p.title
  from g
  join public.rank_group_members m on m.group_id = g.id
  join public.profiles p on p.id = m.profile_id
  left join pts x on x.profile_id = p.id
  group by p.id, p.display_name, p.avatar, p.title
  order by 3 desc, 2 desc, p.display_name;
$$;

revoke all on function public.create_rank_group(text, text, uuid[]), public.update_rank_group(uuid, text, text, boolean),
  public.delete_rank_group(uuid), public.regenerate_group_code(uuid), public.set_group_member(uuid, uuid, boolean),
  public.rank_group_preview(text), public.join_group_by_code(text, uuid[]), public.rank_groups_of_account(),
  public.rank_group_members_of(uuid), public.my_rank_groups(), public.ranking(uuid, date) from public, anon;
grant execute on function public.create_rank_group(text, text, uuid[]), public.update_rank_group(uuid, text, text, boolean),
  public.delete_rank_group(uuid), public.regenerate_group_code(uuid), public.set_group_member(uuid, uuid, boolean),
  public.rank_group_preview(text), public.join_group_by_code(text, uuid[]), public.rank_groups_of_account(),
  public.rank_group_members_of(uuid), public.my_rank_groups(), public.ranking(uuid, date) to authenticated;

-- Einmalig: war die alte Rangliste an, bekommt jedes Konto mit Kindern eine Familien-Gruppe (nur Kinder, keine Eltern).
do $$
declare a record; gid uuid;
begin
  if current_setting('f30.first', true) = 'true'
     and coalesce((select ranking_enabled from public.app_settings where id), false) then
    for a in select ac.id, ac.name from public.accounts ac
             where exists (select 1 from public.profiles p where p.account_id = ac.id and p.role = 'kid') loop
      insert into public.rank_groups (name, owner_account, join_code)
      values (left(case when a.name ilike 'familie%' then a.name else 'Familie ' || a.name end, 30), a.id, public.gen_group_code())
      returning id into gid;
      insert into public.rank_group_members (group_id, profile_id)
      select gid, p.id from public.profiles p where p.account_id = a.id and p.role = 'kid';
    end loop;
  end if;
end $$;

-- F72: move_person() ersetzt (wie migration-person-verschieben.sql, dazu: die Person verlässt alle Ranglisten-Gruppen,
-- weil die Eltern des Zielkontos nicht zugestimmt haben). Zusätzlich im Ergebnis: groups = Anzahl verlassener Gruppen.
create or replace function public.move_person(p_person uuid, p_target uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  src uuid;
  removed text[];
  kept int;
  left_groups int;
begin
  if not public.is_operator() then raise exception 'Nur der Betreiber darf Personen verschieben.' using errcode = '42501'; end if;
  select account_id into src from public.profiles where id = p_person and role = 'kid';
  if not found then raise exception 'Nur Kinder können verschoben werden.' using errcode = '22023'; end if;
  if not exists (select 1 from public.accounts where id = p_target and type = 'family') then
    raise exception 'Das Zielkonto muss eine Familie sein.' using errcode = '22023';
  end if;
  if src = p_target then raise exception 'Das Kind ist schon in diesem Konto.' using errcode = '22023'; end if;

  with gone as (
    delete from public.deck_access da
    where da.user_id = p_person
      and not exists (
        select 1 from public.decks k
        where k.id = da.deck_id and (
          k.owner_account = p_target
          or k.visibility = 'shared'
          or exists (select 1 from public.deck_shares s where s.deck_id = k.id and s.account_id = p_target)
          or (k.visibility = 'premium' and exists (
                select 1 from public.account_decks a
                where a.deck_id = k.id and a.account_id = p_target
                  and (a.valid_until is null or a.valid_until > now())))
        ))
    returning da.deck_id
  )
  select coalesce(array_agg(coalesce(k.name, g.deck_id) order by coalesce(k.name, g.deck_id)), '{}')
    into removed from gone g left join public.decks k on k.id = g.deck_id;

  select count(*) into kept from public.deck_access where user_id = p_person;
  with l as (delete from public.rank_group_members where profile_id = p_person returning 1) select count(*) into left_groups from l;
  update public.profiles set account_id = p_target where id = p_person;
  return jsonb_build_object('removed', to_jsonb(removed), 'kept', kept, 'groups', left_groups);
end;
$$;
revoke all on function public.move_person(uuid, uuid) from public, anon;
grant execute on function public.move_person(uuid, uuid) to authenticated;

commit;
