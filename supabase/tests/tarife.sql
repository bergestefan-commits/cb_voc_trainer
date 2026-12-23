-- F46a: Test der Tarife (Grenzen, Ablauf, geteilte Sets, Kontingente). Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/tarife.sql
begin;

insert into public.accounts (id, name, type, plan) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'Gratis A', 'family', 'free'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'Beta B', 'family', 'beta'),
  ('eeeeeeee-0000-0000-0000-00000000000e', 'Betreiber', 'family', 'beta');
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'eltern_a@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('a0000000-0000-0000-0000-000000000002', 'kind_a@test.local',   '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000001', 'eltern_b@test.local', '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}'),
  ('e0000000-0000-0000-0000-000000000001', 'betreiber@test.local','{"account_id":"eeeeeeee-0000-0000-0000-00000000000e","role":"kid"}');
update public.profiles set role = 'parent' where username in ('eltern_a', 'eltern_b', 'betreiber');
update public.profiles set is_operator = true where username = 'betreiber';
-- 5 Sets der Familie B, die sie mit A teilt (feste Reihenfolge)
insert into public.decks (id, name, lang, lang_name, owner_account)
  select 'b-' || i, 'B ' || i, 'fr-FR', 'Französisch', 'bbbbbbbb-0000-0000-0000-00000000000b' from generate_series(1,5) i;
insert into public.vocab (id, deck, unit, en, de) select 'b-' || i || '-1', 'b-' || i, '1', 'chat', 'Katze' from generate_series(1,5) i;
insert into public.deck_shares (deck_id, account_id, created_at)
  select 'b-' || i, 'aaaaaaaa-0000-0000-0000-00000000000a', now() - interval '10 days' + i * interval '1 hour' from generate_series(1,5) i;

do $$
declare
  ea uuid := 'a0000000-0000-0000-0000-000000000001'; ka uuid := 'a0000000-0000-0000-0000-000000000002';
  eb uuid := 'b0000000-0000-0000-0000-000000000001'; op uuid := 'e0000000-0000-0000-0000-000000000001';
  acc_a uuid := 'aaaaaaaa-0000-0000-0000-00000000000a'; acc_b uuid := 'bbbbbbbb-0000-0000-0000-00000000000b';
  n int; j jsonb; i int; uid_ bigint; code_a text;
begin
  select share_code into code_a from public.accounts where id = acc_a;
  -- Gratis: 3 geteilte Sets sichtbar, 2 warten (älteste zuerst), Wörter der wartenden bleiben unsichtbar
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  select count(*) into n from public.decks where id like 'b-%'; if n <> 3 then raise exception 'geteilt sichtbar: % statt 3', n; end if;
  select count(*) into n from public.vocab where deck like 'b-%'; if n <> 3 then raise exception 'Wörter sichtbar: %', n; end if;
  select count(*) into n from public.waiting_shares(); if n <> 2 then raise exception 'wartend: %', n; end if;
  if exists (select 1 from public.waiting_shares() where deck_id in ('b-1','b-2','b-3')) then raise exception 'falsche Sets warten'; end if;
  -- eines ausblenden: das nächste rückt nach
  delete from public.deck_shares where deck_id = 'b-1' and account_id = acc_a;
  if not public.deck_visible('b-4') or public.deck_visible('b-5') then raise exception 'Nachrücken falsch'; end if;

  -- eigene Sets: 3, das vierte geht nicht
  for i in 1..3 loop insert into public.decks (id, name, lang, lang_name, owner_account) values ('a-' || i, 'A', 'fr-FR', 'F', acc_a); end loop;
  begin insert into public.decks (id, name, lang, lang_name, owner_account) values ('a-4', 'A', 'fr-FR', 'F', acc_a);
    raise exception 'FEHLT: viertes Set im Gratis-Tarif';
  exception when sqlstate 'VH001' then null; end;

  -- Ranglisten: 1
  perform public.create_rank_group('Eins');
  begin perform public.create_rank_group('Zwei'); raise exception 'FEHLT: zweite Rangliste';
  exception when program_limit_exceeded then null; end;

  -- Foto-Import: 3 Scans insgesamt, auch alte zählen
  for i in 1..3 loop j := public.use_feature('photo_import', 'claude-sonnet-5-6'); if not (j->>'ok')::boolean then raise exception 'Scan % abgelehnt: %', i, j; end if; end loop;
  j := public.use_feature('photo_import'); if j->>'reason' <> 'quota' or (j->>'limit')::int <> 3 then raise exception 'Kontingent: %', j; end if;
  j := public.use_feature('example_sentences'); if j->>'reason' <> 'plan' then raise exception 'Beispielsätze nicht enthalten: %', j; end if;
  -- niemand holt sich Kontingent zurück, niemand liest die Grenze anderer
  begin perform public.refund_ai_usage(1); raise exception 'FEHLT: Eltern erstatten'; exception when insufficient_privilege then null; end;
  begin perform public.plan_limit(acc_b, 'kids'); raise exception 'FEHLT: fremde Grenze'; exception when insufficient_privilege then null; end;
  begin update public.plan_limits set value = 99; raise exception 'FEHLT: Grenzen ändern'; exception when insufficient_privilege then null; end;
  begin perform public.set_account_plan_until(acc_a, null); raise exception 'FEHLT: Eltern setzen Ablauf'; exception when insufficient_privilege then null; end;
  begin perform * from public.plans_overview(); raise exception 'FEHLT: Eltern sehen alle Tarife'; exception when insufficient_privilege then null; end;
  j := public.my_plan();
  if j->>'effective_plan' <> 'free' or (j->'used'->>'decks')::int <> 3 or (j->'used'->>'photo_import')::int <> 3
     or (j->'used'->>'kids')::int <> 1 or (j->'limits'->'kids'->>'value')::int <> 1 then raise exception 'my_plan falsch: %', j; end if;
  reset role;

  -- Kind: keine Funktionen, kein Tarif
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true); set local role authenticated;
  if (public.use_feature('photo_import')->>'ok')::boolean then raise exception 'FEHLT: Kind nutzt Foto'; end if;
  begin perform public.my_plan(); raise exception 'FEHLT: Kind sieht Tarif'; exception when insufficient_privilege then null; end;
  select count(*) into n from public.waiting_shares(); if n <> 0 then raise exception 'Kind sieht wartende Sets'; end if;
  reset role;

  -- Erstattung durch die Function (service_role) gibt den Scan zurück
  select id into uid_ from public.ai_usage where account_id = acc_a order by id desc limit 1;
  set local role service_role; perform public.refund_ai_usage(uid_);
  if public.plan_limit(acc_a, 'kids') <> 1 then raise exception 'plan_limit für service_role'; end if;
  reset role;
  if public.ai_used(acc_a, 'photo_import', 'total') <> 2 then raise exception 'Erstattung wirkt nicht'; end if;

  -- Freigabe des Betreibers geht am Tarif vorbei
  insert into public.account_features (account_id, feature) values (acc_a, 'example_sentences');
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  if not (public.use_feature('example_sentences')->>'ok')::boolean then raise exception 'Freigabe wirkt nicht'; end if;
  reset role;

  -- Beta wie bisher: Sets und Freigaben unbegrenzt, KI nur mit Freigabe, 5 Ranglisten
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  for i in 1..6 loop insert into public.decks (id, name, lang, lang_name, owner_account) values ('b2-' || i, 'B', 'fr-FR', 'F', acc_b); end loop;
  for i in 1..5 loop perform public.create_rank_group('G' || i); end loop;
  begin perform public.create_rank_group('G6'); raise exception 'FEHLT: sechste Rangliste'; exception when program_limit_exceeded then null; end;
  -- F46c: Foto-Import ist im Beta-Tarif enthalten (30 je Monat, migration-foto-beta.sql, auch in schema.sql); Beispielsätze nur mit Freigabe
  if not (public.use_feature('photo_import')->>'ok')::boolean then raise exception 'Beta: Foto-Import fehlt'; end if;
  if public.use_feature('example_sentences')->>'reason' <> 'plan' then raise exception 'Beta ohne Freigabe'; end if;
  -- Teilen ist nie begrenzt
  if public.share_deck_with_code('b2-1', code_a) <> 'ok' then raise exception 'Teilen an Gratis-Konto muss gehen'; end if;
  reset role;

  -- Ablauf: Familie abgelaufen = Gratis, nichts wird gelöscht
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  perform public.set_account_plan(acc_b, 'family'); perform public.set_account_plan_until(acc_b, now() - interval '1 day');
  if (select effective_plan from public.plans_overview() where account_id = acc_b) <> 'free' then raise exception 'Ablauf wirkt nicht'; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  begin insert into public.decks (id, name, lang, lang_name, owner_account) values ('b3', 'B', 'fr-FR', 'F', acc_b); raise exception 'FEHLT: Set nach Ablauf';
  exception when sqlstate 'VH001' then null; end;
  select count(*) into n from public.decks where owner_account = acc_b; if n <> 11 then raise exception 'Sets verschwunden: %', n; end if;
  reset role;

end $$;

-- Betreiber: keine Set-Grenze, Funktionen immer

do $$
declare op uuid := 'e0000000-0000-0000-0000-000000000001'; i int;
begin
  update public.accounts set plan = 'free' where id = 'eeeeeeee-0000-0000-0000-00000000000e';
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  for i in 1..4 loop insert into public.decks (id, name, lang, lang_name, owner_account) values ('o-' || i, 'O', 'fr-FR', 'F', 'eeeeeeee-0000-0000-0000-00000000000e'); end loop;
  if not (public.use_feature('photo_import')->>'ok')::boolean then raise exception 'Betreiber immer'; end if;
  reset role;
end $$;

select 'Tarife: alle Tests bestanden' as ergebnis;
rollback;
