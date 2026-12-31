-- Migration: Challenges mit drei Stufen (F68b) – Dezember 2026
-- Einmal im Supabase SQL Editor ausführen (oder per „Live deployen“), nach migration-tagesaufgabe.sql. Kann gefahrlos mehrfach ausgeführt werden.
--
-- Eine neue Spalte in practice_days: richtige Antworten beim Schreiben an dem Tag (für die Schreib-Woche).
-- Bewusst ohne Standardwert: NULL = „nicht erfasst“. Die App rechnet bei NULL mit allen Schreib-Antworten (recall_words),
-- so fällt keine laufende Woche zurück. Die Tagesaufgabe nutzt weiter recall_words und ändert sich nicht.
-- Eine alte App-Version lädt die Spalte nicht mit hoch, dann bleibt der Wert stehen. Zugriffsregeln (RLS) unverändert.
-- Die Stufen selbst brauchen nichts: Silber/Gold sind Abzeichen in `badges` mit Endung ":s" / ":g" am Schlüssel
-- (Bronze behält den alten Schlüssel, bereits verdiente Abzeichen bleiben also unverändert).

alter table public.practice_days add column if not exists recall_right integer;
alter table public.practice_days drop constraint if exists practice_days_recall_right_check;
alter table public.practice_days add constraint practice_days_recall_right_check check (recall_right is null or recall_right >= 0);
comment on column public.practice_days.recall_right is 'richtige gewertete Antworten beim Schreiben an dem Tag (NULL = nicht erfasst, dann gilt recall_words)';

-- Kontrolle:
-- select datum, words, recall_words, recall_right from public.practice_days order by datum desc limit 10;
