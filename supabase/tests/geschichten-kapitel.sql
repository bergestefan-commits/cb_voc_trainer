-- F166: Geschichten als Kapitel (migration-geschichten-kapitel.sql). Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/geschichten-kapitel.sql
begin;

insert into public.decks (id, name, lang, lang_name) values ('d-kap', 'Kapitel', 'en-GB', 'Englisch');

do $$
begin
  update public.decks set story_series = 'The Secret Key' where id = 'd-kap';
  begin
    update public.decks set story_series = '   ' where id = 'd-kap';
    raise exception 'ein leerer Serientitel hätte abgelehnt werden müssen';
  exception when check_violation then null; end;
  begin
    update public.decks set story_series = repeat('x', 61) where id = 'd-kap';
    raise exception 'ein zu langer Serientitel hätte abgelehnt werden müssen';
  exception when check_violation then null; end;
  update public.decks set story_series = null where id = 'd-kap';   -- zurück zu losen Geschichten
  if not exists (select 1 from information_schema.tables where table_schema = 'public' and table_name = 'story_reads') then
    raise exception 'story_reads fehlt';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.story_reads'::regclass) then
    raise exception 'RLS für story_reads fehlt';
  end if;
  raise notice 'geschichten-kapitel.sql: alles in Ordnung';
end $$;

rollback;
