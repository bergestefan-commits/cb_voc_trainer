-- F06: Unregelmäßige Verben. Wiederholbar (läuft nach migration-inhalte-schutz.sql).
-- Ein Verb ist ein normales Wort im Set: en = Grundform (go), de = Deutsch (gehen), neu: past (went) und participle (gone).
-- Beide Formen dürfen Alternativen mit " / " enthalten (got / gotten). Beide oder keine; höchstens 60 Zeichen.
-- So laufen Stufen, Punkte, Wiederholung, Units, Import und Lernpfad ohne eigene Tabelle (F18 und F102 bauen darauf auf).
-- Keine RLS-Änderungen: die bestehenden Policies auf vocab gelten auch für die neuen Spalten.
-- Die App läuft auch ohne diese Migration (sie lädt und speichert dann ohne die Formen).

alter table public.vocab add column if not exists past text;
alter table public.vocab add column if not exists participle text;
alter table public.vocab drop constraint if exists vocab_forms_ok;
alter table public.vocab add constraint vocab_forms_ok check (
  (past is null) = (participle is null)
  and (past is null or (char_length(btrim(past)) between 1 and 60 and char_length(btrim(participle)) between 1 and 60)));

-- Das Verlauf-Zurücknehmen (undo_content_tx, F133) schreibt Wörter Spalte für Spalte zurück: past und participle ergänzen.
-- Die Funktion wird nicht neu geschrieben, sondern an einer Stelle ergänzt (nur wenn das noch nicht geschehen ist).
do $$
declare def text;
begin
  select pg_get_functiondef('public.undo_content_tx(bigint, text)'::regprocedure) into def;
  if def is not null and position('past = rv.past' in def) = 0 and position('example_de = rv.example_de,' in def) > 0 then
    def := replace(def, 'example_de = rv.example_de,', 'example_de = rv.example_de, past = rv.past, participle = rv.participle,');
    execute def;
  end if;
end $$;
