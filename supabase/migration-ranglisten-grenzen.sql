-- Migration: Plausibilitätsgrenzen für Punkte und Übungstage (F28, Stufe 1), Dezember 2026
-- Einmal im Supabase SQL Editor ausführen (zuerst lokal, dann live) oder per "Live deployen". Kann gefahrlos mehrfach ausgeführt werden.
-- Hintergrund: Kinder schreiben deck_days und practice_days selbst (RLS "eigene Zeilen"). Ohne Grenzen könnte sich ein Kind per
-- Browser-Konsole beliebige Punkte eintragen, die ranking() summiert. Jetzt kappt die Datenbank offensichtlich Unmögliches:
--   * deck_days.words    höchstens 2000 gewertete Antworten je Tag und Set        (DAY_ANSWERS_MAX in rules.js)
--   * deck_days.points   höchstens 15 Punkte je Antwort, also words * 15           (POINTS_MAX_PER_ANSWER in rules.js)
--   * datum              nicht älter als 60 Tage und höchstens 1 Tag in der Zukunft (DAY_WINDOW_PAST in rules.js)
-- Wichtig: Es wird nie abgelehnt, sondern gekappt bzw. die Zeile stillschweigend übersprungen (return null). Ein Fehler würde den
-- ganzen Upload der Warteschlange eines ehrlichen Kindes blockieren. Bereits vorhandene Werte werden nie verkleinert
-- (greatest mit dem alten Wert). Schreibzugriffe ohne angemeldete Person (SQL Editor, Migrationen, service_role) bleiben unberührt.
-- practice_days.points ist schon per Constraint auf 0 oder 50 begrenzt; hier kommt nur das Datumsfenster dazu (words wird nicht
-- gekappt: der Tag zählt über alle Sets, und die Zahl hat keinen Einfluss auf die Rangliste).
-- Das ist Schadensbegrenzung, kein Beweis: Wer schummelt, kommt weiter auf höchstens 30000 Punkte je Tag und Set.
-- Keine RLS-Änderung. Test: supabase/tests/ranglisten-grenzen.sql
begin;

create or replace function public.deck_days_plausibel()
returns trigger language plpgsql set search_path = public as $$
declare
  max_words  constant int := 2000;   -- DAY_ANSWERS_MAX
  max_points constant int := 15;     -- POINTS_MAX_PER_ANSWER
  past_days  constant int := 60;     -- DAY_WINDOW_PAST
  old_words int := 0; old_points int := 0;
begin
  if auth.uid() is null then return new; end if;   -- nur Schreibzugriffe aus dem Browser prüfen
  if tg_op = 'INSERT' or new.datum is distinct from old.datum then
    if new.datum < current_date - past_days or new.datum > current_date + 1 then return null; end if;
  end if;
  if tg_op = 'UPDATE' then old_words := old.words; old_points := old.points; end if;
  new.words  := least(new.words,  greatest(max_words, old_words));
  new.points := least(new.points, greatest(new.words * max_points, old_points));
  return new;
end;
$$;
drop trigger if exists deck_days_plausibel_trg on public.deck_days;
create trigger deck_days_plausibel_trg before insert or update on public.deck_days
  for each row execute function public.deck_days_plausibel();

create or replace function public.practice_days_plausibel()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' or new.datum is distinct from old.datum then
    if new.datum < current_date - 60 or new.datum > current_date + 1 then return null; end if;
  end if;
  return new;
end;
$$;
drop trigger if exists practice_days_plausibel_trg on public.practice_days;
create trigger practice_days_plausibel_trg before insert or update on public.practice_days
  for each row execute function public.practice_days_plausibel();

commit;
