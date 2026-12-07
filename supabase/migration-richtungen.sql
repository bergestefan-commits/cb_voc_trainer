-- Migration: Lernstand pro Richtung (Erkennen / Abrufen) und Hinweisfeld – Dezember 2026
-- Einmal im Supabase SQL Editor ausführen, BEVOR die neue App-Version online geht
-- (nach migration-karteikasten.sql und migration-belohnungen.sql).
-- Kann gefahrlos mehrfach ausgeführt werden: Der Lernstand wird nur beim ersten Lauf verdoppelt.
-- Zugriffsregeln (RLS) bleiben unverändert: Sie prüfen nur user_id, das passt auch mit der neuen Spalte.

-- 1) Richtung je Lernstand-Zeile.
--    recognize = Erkennen (Fremdsprache → Deutsch, Multiple Choice)
--    recall    = Abrufen  (Deutsch → Fremdsprache, Tippen)
--    Bestehende Zeilen werden zu "recall": Sie wurden überwiegend im Schreib-Modus erarbeitet.
alter table public.progress add column if not exists direction text not null default 'recall';
alter table public.progress drop constraint if exists progress_direction_check;
alter table public.progress add constraint progress_direction_check check (direction in ('recognize', 'recall'));

-- 2) Primärschlüssel um die Richtung erweitern und für jede bestehende Zeile eine
--    Erkennen-Zeile mit derselben Stufe anlegen (wer schreiben kann, erkennt auch).
--    Zähler der Erkennen-Zeile starten bei 0, last_seen wird übernommen.
--    Läuft nur, solange der Schlüssel die Richtung noch nicht enthält, also genau einmal.
do $$
declare
  pk text;
begin
  if not exists (
    select 1
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
    where c.conrelid = 'public.progress'::regclass and c.contype = 'p' and a.attname = 'direction'
  ) then
    select conname into pk from pg_constraint
    where conrelid = 'public.progress'::regclass and contype = 'p';
    if pk is not null then
      execute format('alter table public.progress drop constraint %I', pk);
    end if;
    alter table public.progress add primary key (user_id, word_id, direction);

    insert into public.progress (user_id, word_id, direction, box, right_count, wrong_count, last_seen, updated_at)
    select user_id, word_id, 'recognize', box, 0, 0, last_seen, now()
    from public.progress
    where direction = 'recall'
    on conflict (user_id, word_id, direction) do nothing;
  end if;
end $$;

-- Ab jetzt muss die App die Richtung immer mitschicken.
alter table public.progress alter column direction drop default;

-- 3) Stufe 0 = neu ist der sinnvolle Standard (bisher 1). Behebt STAND.md Nr. 21.
alter table public.progress alter column box set default 0;

-- 4) Optionaler Hinweis für die Abrufen-Richtung bei mehrdeutigem Deutsch,
--    z. B. "zum Sitzen" bei "Bank". Wird nur beim Abrufen unter dem deutschen Wort angezeigt.
alter table public.vocab add column if not exists hint text;

-- 5) Admin-Übersicht: Zeilen gibt es jetzt doppelt (pro Richtung).
--    Veraltet: die View wird seit F29 nicht mehr benutzt und mit F14 (migration-aufraeumen.sql) gelöscht.
--    words_mastered = Abrufen auf Stufe 6 (gelernt), words_seen = Wörter mit irgendeinem Lernstand.
create or replace view public.progress_overview
with (security_invoker = true) as
select p.id as user_id, p.display_name, p.username,
       count(distinct pr.word_id) filter (where pr.direction = 'recall' and pr.box >= 6) as words_mastered,
       count(distinct pr.word_id)                                                      as words_seen,
       max(pr.last_seen)                                                               as last_practice
from public.profiles p
left join public.progress pr on pr.user_id = p.id
where p.role = 'kid'
group by p.id, p.display_name, p.username;
revoke all on public.progress_overview from anon;

-- Kontrolle: Jede Wort-Zeile sollte jetzt in beiden Richtungen da sein.
-- select direction, box, count(*) from public.progress group by direction, box order by direction, box;
