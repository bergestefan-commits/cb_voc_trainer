-- Migration: Langzeit-Check gelernter Wörter (F05, Dezember 2026)
-- Einmal im Supabase SQL Editor ausführen, BEVOR die neue App-Version hochgeladen wird.
-- Kann gefahrlos mehrfach ausgeführt werden. Zugriffsregeln (RLS) werden NICHT geändert.
--
-- Neu: progress.checks = wie oft ein gelerntes Wort (Schreiben = Stufe 6) den Langzeit-Check seit dem
-- letzten Erreichen von Stufe 6 bestanden hat. 0 = noch keiner: nächster Check 90 Tage nach der letzten
-- Übung; ab 1: 180 Tage. Ein falscher Check setzt das Wort auf Stufe 4 und checks auf 0.
-- Bestehender Lernstand bleibt unverändert; alle gelernten Wörter starten mit 0.
-- Die App funktioniert auch ohne diese Spalte (dann zählt jeder Check wie der erste).

alter table public.progress add column if not exists checks smallint not null default 0;
alter table public.progress drop constraint if exists progress_checks_check;
alter table public.progress add constraint progress_checks_check check (checks >= 0);

-- Kontrolle: gelernte Wörter und ihre Checks
-- select direction, box, checks, count(*) from public.progress where box = 6 group by 1, 2, 3 order by 1, 3;
