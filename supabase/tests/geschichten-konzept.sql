-- F167: Story-Konzept (migration-geschichten-konzept.sql). Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/geschichten-konzept.sql
begin;

insert into public.decks (id, name, lang, lang_name) values ('d-konz', 'Konzept', 'en-GB', 'Englisch');

do $$
begin
  insert into public.story_concepts (deck_id, characters, plot) values ('d-konz', 'Mia und Tom', 'Sie suchen einen Schlüssel.');
  begin
    update public.story_concepts set plot = repeat('x', 1501) where deck_id = 'd-konz';
    raise exception 'ein zu langes Feld hätte abgelehnt werden müssen';
  exception when check_violation then null; end;
  if not (select relrowsecurity from pg_class where oid = 'public.story_concepts'::regclass) then
    raise exception 'RLS für story_concepts fehlt';
  end if;
  -- Kinder und anonyme Nutzer lesen das Konzept nie: es gibt nur die eine Richtlinie über can_edit_deck
  if (select count(*) from pg_policies where tablename = 'story_concepts' and cmd <> 'ALL') > 0 then
    raise exception 'story_concepts darf nur die eine Richtlinie über can_edit_deck haben';
  end if;
  if not exists (select 1 from pg_policies where tablename = 'story_concepts' and qual like '%can_edit_deck%') then
    raise exception 'Richtlinie ohne can_edit_deck';
  end if;
  begin
    insert into public.stories (deck_id, unit, title, text, summary) values ('d-konz', '1', 'T', 'x', repeat('y', 401));
    raise exception 'eine zu lange Kurzfassung hätte abgelehnt werden müssen';
  exception when check_violation then null; end;
  raise notice 'geschichten-konzept.sql: alles in Ordnung';
end $$;

rollback;
