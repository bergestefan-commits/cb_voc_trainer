-- F06: Formen unregelmäßiger Verben (vocab.past / participle, migration-verben.sql). Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/verben.sql
begin;

insert into public.decks (id, name, lang, lang_name) values ('d-verben', 'Verben', 'en-GB', 'Englisch');

do $$
begin
  -- beide Formen oder keine
  insert into public.vocab (id, deck, unit, en, de, past, participle, sort) values ('v1', 'd-verben', '1', 'go', 'gehen', 'went', 'gone', 1);
  insert into public.vocab (id, deck, unit, en, de, sort) values ('v2', 'd-verben', '1', 'dog', 'Hund', 2);
  begin
    insert into public.vocab (id, deck, unit, en, de, past, sort) values ('v3', 'd-verben', '1', 'see', 'sehen', 'saw', 3);
    raise exception 'nur eine Form hätte abgelehnt werden müssen';
  exception when check_violation then null; end;
  begin
    update public.vocab set participle = null where id = 'v1';
    raise exception 'Form löschen ohne die andere hätte abgelehnt werden müssen';
  exception when check_violation then null; end;
  -- leere oder zu lange Formen
  begin
    insert into public.vocab (id, deck, unit, en, de, past, participle, sort) values ('v4', 'd-verben', '1', 'x', 'y', ' ', 'z', 4);
    raise exception 'leere Form hätte abgelehnt werden müssen';
  exception when check_violation then null; end;
  begin
    insert into public.vocab (id, deck, unit, en, de, past, participle, sort) values ('v5', 'd-verben', '1', 'x', 'y', repeat('a', 61), 'z', 5);
    raise exception 'zu lange Form hätte abgelehnt werden müssen';
  exception when check_violation then null; end;
  -- beide zugleich löschen geht (aus dem Verb wird wieder ein normales Wort)
  update public.vocab set past = null, participle = null where id = 'v1';
  -- das Zurücknehmen im Verlauf (F133) kennt die neuen Spalten
  if position('past = rv.past' in pg_get_functiondef('public.undo_content_tx(bigint, text)'::regprocedure)) = 0 then
    raise exception 'undo_content_tx schreibt past/participle nicht zurück';
  end if;
  raise notice 'verben.sql: alles in Ordnung';
end $$;

rollback;
