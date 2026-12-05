-- Migration: Belohnungen (Tagesserie, Punkte, vorbereitete Rangliste) – Dezember 2026
-- Hinweis: ranking() kommt seit Phase 2 aus migration-ebenen.sql.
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

-- ---------- Rangliste ----------
-- Die Funktion ranking() wird seit Phase 2 in migration-ebenen.sql angelegt (mit Datum vom Gerät,
-- Punkte aus deck_days). Hier absichtlich nicht mehr, sonst entstünde eine zweite, mehrdeutige Version.
