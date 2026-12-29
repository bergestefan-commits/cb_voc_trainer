-- F145: Unit-Check und Etappen-Check sind feste Schritte im Lernpfad. Im Supabase SQL-Editor ausführen (wiederholbar), nach migration-pfad-gewichtung.sql.
-- path_done kennt zusätzlich "check" (Unit-Check einer Unit) und "scheck" (Etappen-Check, steht an der letzten Unit des Pfads).
-- Ohne diese Migration bleiben die Häkchen auf dem Gerät; hochgeladen wird erst nach dem Ausführen.

alter table public.path_done drop constraint if exists path_done_kind_check;
alter table public.path_done add constraint path_done_kind_check check (kind in ('dictate','puzzle','dictate2','puzzle2','check','scheck'));
