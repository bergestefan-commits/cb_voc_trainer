-- ACHTUNG (F41): Diese Datei legt alte Zugriffsregeln und eine alte ranking() an. Wer sie nach F41 noch einmal ausführt,
-- muss danach supabase/migration-konten.sql erneut ausführen.
-- Migration: Belohnungen auf drei Ebenen (Unit / Set / gesamt) – Phase 2, Dezember 2026
-- Einmal im Supabase SQL Editor ausführen, BEVOR die neue App-Version online geht
-- (nach migration-karteikasten.sql, migration-belohnungen.sql und migration-richtungen.sql).
-- Kann gefahrlos mehrfach ausgeführt werden: Die Umrechnung der Punkte läuft nur beim ersten Mal.
--
-- Was sich ändert:
--   * deck_access.new_per_day: "Neue pro Tag" pro Kind UND Set (übernommen aus profiles.new_per_day)
--   * neue Tabelle deck_days: Wörter und Punkte pro Kind, Tag und Set
--   * neue Tabelle badges: Abzeichen pro Kind (Set-Abzeichen mit Set-id im Schlüssel)
--   * practice_days.points enthält ab jetzt NUR noch den Tagesbonus (0 oder 50).
--     Die bisherigen Wortpunkte werden dem Set "englisch" in deck_days gutgeschrieben.
--   * ranking() rechnet mit deck_days + Tagesbonus und bekommt das lokale Datum vom Gerät (Fix 15)
--   * Bereits erreichte Serien von 7 / 30 / 100 Tagen werden als Abzeichen nachgetragen

-- ---------- 1) Neue pro Tag pro Set ----------
-- Beim ersten Lauf wird der bisherige Wert des Kindes in alle seine Sets übernommen.
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'deck_access' and column_name = 'new_per_day') then
    alter table public.deck_access add column new_per_day smallint not null default 10;
    -- Alten Wert nur übernehmen, solange es profiles.new_per_day noch gibt (seit F14 gelöscht).
    if exists (select 1 from information_schema.columns
               where table_schema = 'public' and table_name = 'profiles' and column_name = 'new_per_day') then
      execute 'update public.deck_access a set new_per_day = p.new_per_day
               from public.profiles p where p.id = a.user_id and p.new_per_day is not null';
    end if;
  end if;
end $$;
alter table public.deck_access drop constraint if exists deck_access_new_per_day_check;
-- Seit migration-neue-pro-tag.sql: leer (null) = ohne Limit, keine Obergrenze mehr.
alter table public.deck_access add constraint deck_access_new_per_day_check check (new_per_day is null or new_per_day >= 0);
-- profiles.new_per_day wird nicht mehr benutzt und mit F14 gelöscht (migration-aufraeumen.sql).

-- ---------- 2) Punkte pro Set und Tag ----------
create table if not exists public.deck_days (
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  datum       date not null,                                    -- lokales Datum des Geräts
  deck_id     text not null references public.decks(id) on delete cascade on update cascade,
  words       integer not null default 0 check (words >= 0),    -- gewertete Antworten in diesem Set
  points      integer not null default 0 check (points >= 0),   -- Punkte in diesem Set (ohne Tagesbonus)
  updated_at  timestamptz not null default now(),
  primary key (profile_id, datum, deck_id)
);
alter table public.deck_days enable row level security;
drop policy if exists "deck_days_read"   on public.deck_days;
drop policy if exists "deck_days_insert" on public.deck_days;
drop policy if exists "deck_days_update" on public.deck_days;
drop policy if exists "deck_days_delete" on public.deck_days;
create policy "deck_days_read"   on public.deck_days for select to authenticated using (profile_id = auth.uid() or public.is_admin());
create policy "deck_days_insert" on public.deck_days for insert to authenticated with check (profile_id = auth.uid());
create policy "deck_days_update" on public.deck_days for update to authenticated using (profile_id = auth.uid()) with check (profile_id = auth.uid());
create policy "deck_days_delete" on public.deck_days for delete to authenticated using (profile_id = auth.uid());
revoke all on public.deck_days from anon;

-- ---------- 3) Abzeichen ----------
-- badge_key z. B. "streak_7" (gesamt) oder "set_words_50:englisch" (pro Set, deck_id gesetzt).
-- Einmal verdient, bleibt ein Abzeichen erhalten, auch wenn die Bedingung später nicht mehr gilt.
create table if not exists public.badges (
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  badge_key   text not null,
  deck_id     text references public.decks(id) on delete cascade on update cascade,
  earned_at   timestamptz not null default now(),
  primary key (profile_id, badge_key)
);
alter table public.badges enable row level security;
drop policy if exists "badges_read"   on public.badges;
drop policy if exists "badges_insert" on public.badges;
drop policy if exists "badges_update" on public.badges;
drop policy if exists "badges_delete" on public.badges;
create policy "badges_read"   on public.badges for select to authenticated using (profile_id = auth.uid() or public.is_admin());
create policy "badges_insert" on public.badges for insert to authenticated with check (profile_id = auth.uid());
create policy "badges_update" on public.badges for update to authenticated using (profile_id = auth.uid()) with check (profile_id = auth.uid());
create policy "badges_delete" on public.badges for delete to authenticated using (profile_id = auth.uid());
revoke all on public.badges from anon;

-- ---------- 4) Bisherige Punkte aufteilen (nur beim ersten Lauf) ----------
-- Ein Tag mit geschaffter Tagesaufgabe enthält genau einmal +50 Bonus. Der bleibt in practice_days,
-- der Rest sind Wortpunkte und geht als deck_days an das Set "englisch".
-- Der Constraint danach erlaubt in practice_days.points nur noch 0 oder 50. Damit schlagen Uploads
-- einer noch nicht aktualisierten App (alte Gesamtpunkte) fehl, statt Punkte doppelt zu zählen;
-- sie warten auf dem Gerät und werden von der neuen App-Version umgerechnet.
do $$
begin
  if not exists (select 1 from pg_constraint
                 where conrelid = 'public.practice_days'::regclass and conname = 'practice_days_points_bonus_check') then
    if exists (select 1 from public.decks where id = 'englisch') then
      insert into public.deck_days (profile_id, datum, deck_id, words, points, updated_at)
      select profile_id, datum, 'englisch', words,
             points - (case when qualified and points >= 50 then 50 else 0 end), now()
      from public.practice_days
      where words > 0 or points - (case when qualified and points >= 50 then 50 else 0 end) > 0
      on conflict (profile_id, datum, deck_id) do nothing;
    end if;
    update public.practice_days
      set points = case when qualified and points >= 50 then 50 else 0 end;
    alter table public.practice_days add constraint practice_days_points_bonus_check check (points in (0, 50));
  end if;
end $$;
comment on column public.practice_days.points is 'nur Tagesbonus (0 oder 50); Wortpunkte stehen pro Set in deck_days';
comment on column public.practice_days.words  is 'gewertete Antworten an dem Tag (alle Sets, ohne freies Üben)';

-- ---------- 5) Serien-Abzeichen nachtragen ----------
-- Längste Serien aus practice_days (aufeinanderfolgende Tage mit qualified = true).
-- earned_at = der Tag, an dem die Serie die Marke erreicht hat (erstes Mal).
with q as (
  select profile_id, datum,
         datum - (row_number() over (partition by profile_id order by datum))::int as grp
  from public.practice_days where qualified
), runs as (
  select profile_id, min(datum) as first_day, count(*) as len from q group by profile_id, grp
), hits as (
  select r.profile_id, m.n, min(r.first_day + (m.n - 1)) as reached
  from runs r join (values (7), (30), (100)) as m(n) on r.len >= m.n
  group by r.profile_id, m.n
)
insert into public.badges (profile_id, badge_key, deck_id, earned_at)
select profile_id, 'streak_' || n, null, reached::timestamptz + interval '12 hours'
from hits
on conflict (profile_id, badge_key) do nothing;

-- ---------- 6) Rangliste mit lokalem Datum (Fix 15) ----------
-- Die alte Funktion ohne Parameter muss weg, sonst wäre ein Aufruf ohne Argument mehrdeutig.
-- p_today = lokales Datum des Geräts; wird auf gestern…morgen (Server-Datum) begrenzt.
-- Punkte = Wortpunkte aus deck_days + Tagesboni aus practice_days. Ausgegeben werden weiterhin
-- nur Anzeigename und Summen, und nur bei eingeschalteter Rangliste.
drop function if exists public.ranking();
drop function if exists public.ranking(date);   -- seit F31 andere Rückgabespalten; danach migration-freischaltungen.sql erneut ausführen
create or replace function public.ranking(p_today date default null)
returns table (display_name text, points bigint, week_points bigint, is_me boolean)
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
         p.id = auth.uid()
  from public.profiles p
  left join pts x on x.profile_id = p.id
  where p.role = 'kid'
    and auth.uid() is not null
    and exists (select 1 from public.app_settings s where s.ranking_enabled)
  group by p.id, p.display_name
  order by 3 desc, 2 desc, p.display_name;
$$;
revoke all on function public.ranking(date) from public, anon;
grant execute on function public.ranking(date) to authenticated;

-- Kontrolle:
-- select sum(points) from public.practice_days;                  -- nur noch Boni (Vielfache von 50)
-- select deck_id, count(*), sum(points) from public.deck_days group by deck_id;
-- select badge_key, count(*) from public.badges group by badge_key;
