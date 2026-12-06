-- Migration: neue Tagesaufgabe (F01, F02, F03) und Serien-Joker (F32) – Dezember 2026
-- Einmal im Supabase SQL Editor ausführen, BEVOR die neue App-Version online geht
-- (nach migration-ebenen.sql). Kann gefahrlos mehrfach ausgeführt werden.
--
-- Nur zwei neue Spalten in practice_days, beide mit Standardwert. Bestehende Tage bleiben unverändert
-- (qualified wird nicht neu berechnet). Eine alte App-Version kann weiter hochladen: Sie schickt die
-- neuen Spalten nicht mit, beim Anlegen greift der Standardwert, beim Aktualisieren bleiben sie stehen.
-- Zugriffsregeln (RLS) und der Constraint points in (0, 50) bleiben unverändert.

-- Gewertete Antworten beim Schreiben (Abrufen) an dem Tag; Weg (a) verlangt davon mindestens 5.
alter table public.practice_days add column if not exists recall_words integer not null default 0;
alter table public.practice_days drop constraint if exists practice_days_recall_words_check;
alter table public.practice_days add constraint practice_days_recall_words_check check (recall_words >= 0);
comment on column public.practice_days.recall_words is 'gewertete Antworten beim Schreiben (Abrufen) an dem Tag';

-- Tag wurde durch einen Serien-Joker überbrückt. Ein Joker-Tag ist nie geschafft und hat keinen Bonus.
alter table public.practice_days add column if not exists joker boolean not null default false;
alter table public.practice_days drop constraint if exists practice_days_joker_check;
alter table public.practice_days add constraint practice_days_joker_check check (not joker or (not qualified and points = 0));
comment on column public.practice_days.joker is 'Tag durch einen Serien-Joker überbrückt (dann qualified = false, points = 0)';

-- Kontrolle:
-- select count(*) filter (where joker) as joker_tage, sum(recall_words) as schreib_antworten from public.practice_days;
