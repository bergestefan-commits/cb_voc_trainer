-- F57: Beispielsatz pro Wort. Wiederholbar.
-- Neue optionale Spalte vocab.example (Satz in der Fremdsprache, höchstens 200 Zeichen, leer erlaubt).
-- Keine RLS-Änderungen: die bestehenden Policies auf vocab gelten auch für die neue Spalte.
-- Die App läuft auch ohne diese Migration (sie lädt dann ohne Beispielsätze).

alter table public.vocab add column if not exists example text;
alter table public.vocab drop constraint if exists vocab_example_len;
alter table public.vocab add constraint vocab_example_len check (example is null or char_length(example) <= 200);
