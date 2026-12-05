-- Migration: Belohnungen (Tagesserie, Punkte, vorbereitete Rangliste) – Dezember 2026
-- Einmal im Supabase SQL Editor ausführen, nach migration-karteikasten.sql.
-- Kann gefahrlos mehrfach ausgeführt werden. Bestehende Tabellen und Regeln bleiben unverändert;
-- es kommen nur neue Tabellen, deren Regeln und eine Funktion für die Rangliste dazu.

-- ---------- Übungstage (für Serie und Punkte) ----------
-- Eine Zeile pro Kind und Kalendertag, an dem geübt wurde.
create table if not exists public.practice_days (
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  datum       date not null,
  words       integer not null default 0 check (words >= 0),    -- geübte Wörter an dem Tag
  points      integer not null default 0 check (points >= 0),   -- Punkte inkl. Tagesbonus
  qualified   boolean not null default false,                   -- Tag zählt für die Serie
  updated_at  timestamptz not null default now(),
  primary key (profile_id, datum)
);
alter table public.practice_days enable row level security;

-- Regeln wie bei progress: jedes Kind nur die eigenen Zeilen, Admin liest alle.
drop policy if exists "practice_days_read"   on public.practice_days;
drop policy if exists "practice_days_insert" on public.practice_days;
drop policy if exists "practice_days_update" on public.practice_days;
drop policy if exists "practice_days_delete" on public.practice_days;
create policy "practice_days_read"   on public.practice_days for select to authenticated using (profile_id = auth.uid() or public.is_admin());
create policy "practice_days_insert" on public.practice_days for insert to authenticated with check (profile_id = auth.uid());
create policy "practice_days_update" on public.practice_days for update to authenticated using (profile_id = auth.uid()) with check (profile_id = auth.uid());
create policy "practice_days_delete" on public.practice_days for delete to authenticated using (profile_id = auth.uid());
revoke all on public.practice_days from anon;

-- ---------- Einstellungen (eine Zeile) ----------
create table if not exists public.app_settings (
  id               boolean primary key default true check (id),
  ranking_enabled  boolean not null default false
);
insert into public.app_settings (id) values (true) on conflict do nothing;
alter table public.app_settings enable row level security;

-- Alle Angemeldeten dürfen lesen (die App muss wissen, ob die Rangliste an ist), nur der Admin ändern.
drop policy if exists "app_settings_read"  on public.app_settings;
drop policy if exists "app_settings_admin" on public.app_settings;
create policy "app_settings_read"  on public.app_settings for select to authenticated using (true);
create policy "app_settings_admin" on public.app_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.app_settings from anon;

-- ---------- Rangliste (standardmäßig aus) ----------
-- security definer: liest die Punkte aller Kinder, gibt aber NUR Anzeigename und Punktsummen heraus,
-- und nur, wenn der Admin die Rangliste eingeschaltet hat. Sonst kommt eine leere Liste zurück.
create or replace function public.ranking()
returns table (display_name text, points bigint, week_points bigint, is_me boolean)
language sql stable security definer set search_path = public as $$
  select p.display_name,
         coalesce(sum(d.points), 0)::bigint,
         coalesce(sum(d.points) filter (where d.datum >= current_date - 6), 0)::bigint,
         p.id = auth.uid()
  from public.profiles p
  left join public.practice_days d on d.profile_id = p.id
  where p.role = 'kid'
    and auth.uid() is not null
    and exists (select 1 from public.app_settings s where s.ranking_enabled)
  group by p.id, p.display_name
  order by 3 desc, 2 desc, p.display_name;
$$;
revoke all on function public.ranking() from public, anon;
grant execute on function public.ranking() to authenticated;
