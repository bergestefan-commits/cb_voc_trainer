-- F18: Grammatik-Lückentexte (und unregelmäßige Plurale). Wiederholbar (läuft nach migration-verben.sql).
-- Ein Lückensatz ist ein normales Wort im Set: vocab.cloze = Satz mit Lücke "___" (z. B. "She ___ (go) to school."),
-- en = die Lösung ("goes"; Alternativen mit " / "), de = deutsche Übersetzung, hint = Hinweis nach falscher Antwort.
-- Plurale sind derselbe Weg: cloze "one mouse, two ___" mit Lösung "mice".
-- So laufen Stufen, Punkte, Wiederholung, Units, Import und Lernpfad ohne eigene Tabelle (wie bei F06).
-- Keine RLS-Änderungen. Die App läuft auch ohne diese Migration (sie lädt und speichert dann ohne Lückensätze).

alter table public.vocab add column if not exists cloze text;
alter table public.vocab drop constraint if exists vocab_cloze_ok;
alter table public.vocab add constraint vocab_cloze_ok check (
  cloze is null or (char_length(cloze) <= 200 and position('___' in cloze) > 0));

-- Das Verlauf-Zurücknehmen (undo_content_tx, F133) schreibt Wörter Spalte für Spalte zurück: cloze ergänzen
-- (die Funktion wird nicht neu geschrieben, sondern an einer Stelle ergänzt, nur wenn das noch nicht geschehen ist).
do $$
declare def text;
begin
  select pg_get_functiondef('public.undo_content_tx(bigint, text)'::regprocedure) into def;
  if def is not null and position('cloze = rv.cloze' in def) = 0 and position('participle = rv.participle,' in def) > 0 then
    def := replace(def, 'participle = rv.participle,', 'participle = rv.participle, cloze = rv.cloze,');
    execute def;
  end if;
end $$;
