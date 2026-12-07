-- Migration: Aufräumen (F14, Dezember 2026)
-- Einmal im Supabase SQL Editor ausführen (nach allen anderen Migrationen).
-- Kann gefahrlos mehrfach ausgeführt werden. Zugriffsregeln (RLS) werden NICHT geändert.
--
-- Gelöscht wird nur, was die App nicht mehr benutzt:
--   * profiles.new_per_day: seit Phase 2 ersetzt durch deck_access.new_per_day ("Neue pro Tag" pro Set)
--   * View progress_overview: seit F29 baut die Verwaltung die Übersicht selbst aus profiles und progress
-- Lernstand, Punkte, Abzeichen und Einstellungen bleiben unverändert.
-- Die App (alte und neue Version) liest weder die Spalte noch die View, die Reihenfolge zum Hochladen ist also egal.

drop view if exists public.progress_overview;

alter table public.profiles drop constraint if exists profiles_new_per_day_check;
alter table public.profiles drop column if exists new_per_day;

-- Kontrolle: Spalten von profiles (new_per_day darf nicht mehr dabei sein)
-- select column_name from information_schema.columns where table_schema = 'public' and table_name = 'profiles';
