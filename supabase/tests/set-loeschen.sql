-- F151: Set samt Wörtern löschen. Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/set-loeschen.sql
begin;
insert into public.accounts (id, name) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'Test A'), ('bbbbbbbb-0000-0000-0000-00000000000b', 'Test B');
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'eltern_a@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('a0000000-0000-0000-0000-000000000002', 'kind_a@test.local',   '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000001', 'eltern_b@test.local', '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}');
update public.profiles set role = 'parent' where username in ('eltern_a', 'eltern_b');
insert into public.decks (id, name, lang, lang_name, owner_account) values
  ('d-frei', 'Frei', 'en-GB', 'Englisch', 'aaaaaaaa-0000-0000-0000-00000000000a'),
  ('d-pfad', 'Pfad', 'en-GB', 'Englisch', 'aaaaaaaa-0000-0000-0000-00000000000a'),
  ('d-geteilt', 'Geteilt', 'en-GB', 'Englisch', 'aaaaaaaa-0000-0000-0000-00000000000a');
insert into public.vocab (id, deck, unit, en, de, sort) values
  ('w1', 'd-frei', '1', 'one', 'eins', 1), ('w2', 'd-frei', '1', 'two', 'zwei', 2),
  ('w3', 'd-pfad', '1', 'three', 'drei', 1), ('w4', 'd-geteilt', '1', 'four', 'vier', 1);
update public.vocab set archived_at = now() where id = 'w2';
insert into public.progress (user_id, word_id, direction, box) values
  ('a0000000-0000-0000-0000-000000000002', 'w1', 'recognize', 2), ('a0000000-0000-0000-0000-000000000002', 'w2', 'recognize', 2);
insert into public.deck_access (user_id, deck_id) values ('a0000000-0000-0000-0000-000000000002', 'd-frei');
insert into public.path_templates (id, title, lang, level, goal, steps, owner_account) values
  ('eaaaa-pfad', 'Mein Pfad', 'en', 'A1', 'reise', '[{"deck":"d-pfad","unit":"1"}]', 'aaaaaaaa-0000-0000-0000-00000000000a');
insert into public.deck_shares (deck_id, account_id) values ('d-geteilt', 'bbbbbbbb-0000-0000-0000-00000000000b');

do $$
declare ea uuid := 'a0000000-0000-0000-0000-000000000001'; eb uuid := 'b0000000-0000-0000-0000-000000000001'; n int;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  begin perform public.delete_deck_with_words('d-frei'); raise exception 'FEHLT: fremde Familie darf löschen';
  exception when sqlstate 'VH006' then null; end;

  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true);
  begin perform public.delete_deck_with_words('d-pfad'); raise exception 'FEHLT: Pfad-Set gelöscht';
  exception when sqlstate 'VH006' then if sqlerrm not like '%Mein Pfad%' then raise exception 'Grund fehlt: %', sqlerrm; end if; end;
  begin perform public.delete_deck_with_words('d-geteilt'); raise exception 'FEHLT: geteiltes Set gelöscht';
  exception when sqlstate 'VH006' then null; end;

  n := public.delete_deck_with_words('d-frei');
  if n <> 2 then raise exception 'Erwartet 2 Wörter, war %', n; end if;
  reset role;
  if exists (select 1 from public.decks where id = 'd-frei') or exists (select 1 from public.vocab where deck = 'd-frei')
     or exists (select 1 from public.progress where word_id in ('w1', 'w2')) or exists (select 1 from public.deck_access where deck_id = 'd-frei') then
    raise exception 'Reste nach dem Löschen';
  end if;
  if not exists (select 1 from public.decks where id = 'd-pfad') then raise exception 'Falsches Set gelöscht'; end if;
end $$;
select 'set-loeschen: OK';
rollback;
