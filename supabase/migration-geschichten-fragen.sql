-- F165: Verständnisfragen zu Geschichten (stories.questions). Wiederholbar, nach migration-geschichten.sql.
-- Format (jsonb-Liste, 1 bis 5 Einträge): [{ "q": Frage, "options": [3 Antworten], "answer": 0–2, "quote": Textstelle (optional) }]
-- Die App prüft die Fragen beim Lesen noch einmal (storyQuestionsClean) und ignoriert Kaputtes; hier nur grobe Grenzen.
-- Keine RLS-Änderungen: wer die Geschichte lesen darf, liest auch die Fragen; schreiben darf, wer das Set bearbeiten darf.
-- Die App läuft auch ohne diese Migration (Fehler 42703: Geschichten ohne Fragen, wie bisher).

alter table public.stories add column if not exists questions jsonb;
alter table public.stories drop constraint if exists stories_questions_ok;
alter table public.stories add constraint stories_questions_ok check (
  questions is null or (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) between 1 and 5 and char_length(questions::text) <= 4000));
