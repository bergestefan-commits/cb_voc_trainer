-- ACHTUNG (F41): Diese Datei legt alte Zugriffsregeln und eine alte ranking() an. Wer sie nach F41 noch einmal ausführt,
-- muss danach supabase/migration-konten.sql erneut ausführen.
-- Migration: Freischaltungen pro Level (F31) – Dezember 2026
-- Einmal im Supabase SQL Editor ausführen, BEVOR die neue App-Version online geht.
-- Kann gefahrlos mehrfach ausgeführt werden. Falls migration-ebenen.sql später noch einmal läuft,
-- danach diese Datei erneut ausführen (sonst fehlen Avatar und Titel in der Rangliste).
--
-- Drei neue, leere Spalten in profiles, eine Funktion set_look() zum Speichern der eigenen Auswahl
-- und ranking() mit Avatar und Titel. Zugriffsregeln (RLS) bleiben unverändert.
-- Ohne diese Migration läuft die App weiter, die Auswahl bleibt dann nur auf dem Gerät.

-- Avatar, Farbe und Titel, die das Kind im Reiter „Ich“ aussucht (freigeschaltet über das Level).
-- Gespeichert wird nur die id aus UNLOCKS in js/shared/rules.js, z. B. 'panda', 'ozean', 'woerterfan'.
-- null = nichts gewählt (kein Avatar, Standardfarbe, kein Titel).
alter table public.profiles add column if not exists avatar text;
alter table public.profiles add column if not exists theme  text;
alter table public.profiles add column if not exists title  text;
alter table public.profiles drop constraint if exists profiles_look_check;
alter table public.profiles add constraint profiles_look_check check (
  (avatar is null or avatar ~ '^[a-z0-9_]{1,24}$') and
  (theme  is null or theme  ~ '^[a-z0-9_]{1,24}$') and
  (title  is null or title  ~ '^[a-z0-9_]{1,24}$'));
comment on column public.profiles.avatar is 'gewählter Avatar (id aus UNLOCKS in rules.js), null = keiner';
comment on column public.profiles.theme  is 'gewählte Farbe der App (id aus UNLOCKS), null = Standard';
comment on column public.profiles.title  is 'gewählter Titel (id aus UNLOCKS), null = keiner';

-- Kinder dürfen ihr Profil sonst nicht ändern (nur der Admin). Diese Funktion ändert ausschließlich
-- die drei Spalten der eigenen Zeile. Ob das Level reicht, prüft die App (Punkte stehen im Browser, siehe F28).
create or replace function public.set_look(p_avatar text, p_theme text, p_title text)
returns void language sql security definer set search_path = public as $$
  update public.profiles set avatar = p_avatar, theme = p_theme, title = p_title where id = auth.uid();
$$;
revoke all on function public.set_look(text, text, text) from public, anon;
grant execute on function public.set_look(text, text, text) to authenticated;

-- Rangliste zeigt zusätzlich Avatar und Titel. Neue Rückgabespalten: Funktion vorher löschen.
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
    and auth.uid() is not null
    and exists (select 1 from public.app_settings s where s.ranking_enabled)
  group by p.id, p.display_name, p.avatar, p.title
  order by 3 desc, 2 desc, p.display_name;
$$;
revoke all on function public.ranking(date) from public, anon;
grant execute on function public.ranking(date) to authenticated;

-- Kontrolle:
-- select username, avatar, theme, title from public.profiles order by username;
