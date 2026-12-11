-- Migration: Kein Standard-Limit für neue Wörter (Dezember 2026)
-- Einmal im Supabase SQL Editor ausführen. Kann gefahrlos mehrfach ausgeführt werden.
-- Zugriffsregeln (RLS) werden NICHT geändert.
--
--   * deck_access.new_per_day darf leer sein (null = kein Limit) und ist es jetzt standardmäßig.
--   * Die Obergrenze 50 entfällt; erlaubt ist leer oder eine Zahl ab 0.
--   * Nur beim ersten Lauf: Wer noch den alten Standard 10 hat, bekommt "kein Limit".
--     Andere Werte (z. B. 5 oder 20) bleiben. Bei weiteren Läufen wird nichts mehr umgestellt,
--     eine später bewusst eingetragene 10 bleibt also erhalten.
-- Die alte App-Version kommt mit leeren Werten zurecht (sie nimmt dann 10), die Reihenfolge ist:
-- erst diese Migration, dann die neue App-Version hochladen.

do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'deck_access'
               and column_name = 'new_per_day' and is_nullable = 'NO') then
    alter table public.deck_access alter column new_per_day drop not null;
    update public.deck_access set new_per_day = null where new_per_day = 10;
  end if;
end $$;
alter table public.deck_access alter column new_per_day set default null;
alter table public.deck_access drop constraint if exists deck_access_new_per_day_check;
alter table public.deck_access add constraint deck_access_new_per_day_check check (new_per_day is null or new_per_day >= 0);

-- Kontrolle: leer = ohne Limit
-- select user_id, deck_id, new_per_day from public.deck_access order by user_id, deck_id;
