-- F18: Lückensätze (vocab.cloze, migration-luecken.sql). Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/luecken.sql
begin;

insert into public.decks (id, name, lang, lang_name) values ('d-gram', 'Grammatik', 'en-GB', 'Englisch');

do $$
begin
  insert into public.vocab (id, deck, unit, en, de, cloze, hint, sort)
    values ('g1', 'd-gram', '1', 'goes', 'Sie geht zur Schule.', 'She ___ (go) to school.', 'he/she/it bekommt ein -s', 1);
  insert into public.vocab (id, deck, unit, en, de, sort) values ('g2', 'd-gram', '1', 'dog', 'Hund', 2);
  begin
    insert into public.vocab (id, deck, unit, en, de, cloze, sort) values ('g3', 'd-gram', '1', 'x', 'y', 'Kein Platzhalter hier.', 3);
    raise exception 'Satz ohne Lücke hätte abgelehnt werden müssen';
  exception when check_violation then null; end;
  begin
    insert into public.vocab (id, deck, unit, en, de, cloze, sort) values ('g4', 'd-gram', '1', 'x', 'y', '___' || repeat('a', 200), 4);
    raise exception 'zu langer Satz hätte abgelehnt werden müssen';
  exception when check_violation then null; end;
  update public.vocab set cloze = null where id = 'g1';   -- aus dem Lückensatz wird wieder ein normales Wort
  if position('cloze = rv.cloze' in pg_get_functiondef('public.undo_content_tx(bigint, text)'::regprocedure)) = 0 then
    raise exception 'undo_content_tx schreibt cloze nicht zurück';
  end if;
  raise notice 'luecken.sql: alles in Ordnung';
end $$;

rollback;
