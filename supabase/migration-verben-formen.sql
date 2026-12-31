-- F158: Verbformen als eigene Übung (progress.direction 'forms'). Wiederholbar, nach migration-verben.sql und migration-pfad-anpassung.sql.
-- Erst wird die Grundform gelernt wie jede Vokabel (Erkennen, Schreiben), dann kommen die Formen (went – gone) mit eigenem Lernstand dran.
-- Einmaliger Datenschritt (nur beim ersten Lauf, erkennbar an der Prüfregel): Bisher stand der Lernstand eines Verbs mit Formen in den
-- Richtungen Erkennen und Schreiben, denn die Formen-Karten ersetzten die Wort-Karten. Dieser Stand wird zum Lernstand der Formen:
--   Formen = Kopie der Zeile „Schreiben“ (sonst „Erkennen“) mit allen Zählern.
-- Die Zeilen Erkennen und Schreiben der Grundform bleiben unverändert (auch gelernte Wörter bleiben gelernt, der Langzeit-Check fängt Lücken später auf);
-- niemand steht nach dem Update schlechter da. Punkte und Tage ändern sich nicht.

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'progress_direction_check' and conrelid = 'public.progress'::regclass
                 and pg_get_constraintdef(oid) like '%forms%') then
    alter table public.progress drop constraint if exists progress_direction_check;
    alter table public.progress add constraint progress_direction_check check (direction in ('recognize', 'recall', 'forms'));

    insert into public.progress (user_id, word_id, direction, box, right_count, wrong_count, last_seen, checks, first_ok, updated_at)
    select p.user_id, p.word_id, 'forms', p.box, p.right_count, p.wrong_count, p.last_seen, p.checks, p.first_ok, now()
    from public.progress p
    join public.vocab v on v.id = p.word_id and v.past is not null
    where p.direction = 'recall' and p.box >= 1
    on conflict (user_id, word_id, direction) do nothing;

    insert into public.progress (user_id, word_id, direction, box, right_count, wrong_count, last_seen, checks, first_ok, updated_at)
    select p.user_id, p.word_id, 'forms', p.box, p.right_count, p.wrong_count, p.last_seen, 0, p.first_ok, now()
    from public.progress p
    join public.vocab v on v.id = p.word_id and v.past is not null
    where p.direction = 'recognize' and p.box >= 1
    on conflict (user_id, word_id, direction) do nothing;

  end if;
end $$;

-- Antwortverlauf (F146): die Richtung 'forms' darf protokolliert werden (nur wenn die Tabelle schon da ist; sonst nichts zu tun).
do $$
begin
  if to_regclass('public.answer_log') is not null then
    alter table public.answer_log drop constraint if exists answer_log_dir_check;
    alter table public.answer_log add constraint answer_log_dir_check check (dir in ('recognize','recall','dictate','puzzle','forms'));
  end if;
end $$;
