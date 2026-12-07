-- Migration: Karteikasten mit 6 Stufen (Dezember 2026)
-- Einmal im Supabase SQL Editor ausführen, BEVOR die neue App-Version online geht.
-- Kann gefahrlos mehrfach ausgeführt werden. Bestehender Lernstand bleibt unverändert:
-- Stufe 1–5 behalten ihre Nummer und bekommen die neuen Abstände (1, 3, 7, 14, 30 Tage).
-- Zugriffsregeln (RLS) werden NICHT geändert.

-- 1) Stufen 0 (neu) bis 6 (gelernt) erlauben, bisher 1 bis 5.
--    Stufe 0 mit Zeile entsteht, wenn ein neues Wort "fast richtig" war.
alter table public.progress drop constraint if exists progress_box_check;
alter table public.progress add constraint progress_box_check check (box between 0 and 6);

-- 2) Wie viele neue Wörter ein Kind pro Tag lernen darf. Stellt der Admin in admin.html ein.
--    Veraltet: seit Phase 2 pro Set in deck_access.new_per_day, die Spalte wird mit F14
--    (migration-aufraeumen.sql) wieder gelöscht.
--    Kinder können ihr eigenes Profil lesen, aber nicht ändern (bestehende Regeln).
alter table public.profiles add column if not exists new_per_day smallint not null default 10;
alter table public.profiles drop constraint if exists profiles_new_per_day_check;
alter table public.profiles add constraint profiles_new_per_day_check check (new_per_day between 0 and 50);

-- Kontrolle: Verteilung des bisherigen Lernstands über die Stufen
-- select box, count(*) from public.progress group by box order by box;
