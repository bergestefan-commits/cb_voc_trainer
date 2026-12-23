-- F91a: Deutsche Übersetzung des Beispielsatzes. Wiederholbar.
-- Neue optionale Spalte vocab.example_de (Satz auf Deutsch, höchstens 200 Zeichen, leer erlaubt).
-- Sie wird vom Satz-Puzzle (F91b) gebraucht: das Kind sieht den deutschen Satz und baut den Satz der Fremdsprache.
-- Keine RLS-Änderungen: die bestehenden Policies auf vocab gelten auch für die neue Spalte.
-- Die App läuft auch ohne diese Migration (sie lädt und speichert dann ohne Übersetzung).

alter table public.vocab add column if not exists example_de text;
alter table public.vocab drop constraint if exists vocab_example_de_len;
alter table public.vocab add constraint vocab_example_de_len check (example_de is null or char_length(example_de) <= 200);
