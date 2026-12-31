-- F162: Konjugieren üben. Wiederholbar, nach migration-verben-formen.sql.
-- Jede Zeit hat eine eigene Richtung im Lernstand (progress.direction 'conj_pres', später 'conj_perf', 'conj_impf', 'conj_fut', 'conj_indef'):
-- eine Zeile je Verb und Zeit, Stufen wie beim Schreiben. Sterne, „gelernt“ und Lernpfad bleiben bei der Grundform (recognize/recall).
-- Weitere Zeiten brauchen keine neue Migration. Der Antwortverlauf (F146) protokolliert Konjugation nicht.
alter table public.progress drop constraint if exists progress_direction_check;
alter table public.progress add constraint progress_direction_check
  check (direction in ('recognize', 'recall', 'forms') or direction ~ '^conj_[a-z]{2,8}$');
