-- F49a: Test der KI-Kostenmessung und der Jahres-/Monatskontingente. Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/ki-kosten.sql
begin;

insert into public.accounts (id, name, type, plan) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'Jahr A', 'family', 'family'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'Monat B', 'family', 'family_month'),
  ('eeeeeeee-0000-0000-0000-00000000000e', 'Betreiber', 'family', 'beta');
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'eltern_a@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000001', 'eltern_b@test.local', '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}'),
  ('e0000000-0000-0000-0000-000000000001', 'betreiber@test.local','{"account_id":"eeeeeeee-0000-0000-0000-00000000000e","role":"kid"}');
update public.profiles set role = 'parent' where username in ('eltern_a', 'eltern_b', 'betreiber');
update public.profiles set is_operator = true where username = 'betreiber';

do $$
declare
  ea uuid := 'a0000000-0000-0000-0000-000000000001'; eb uuid := 'b0000000-0000-0000-0000-000000000001'; op uuid := 'e0000000-0000-0000-0000-000000000001';
  acc_a uuid := 'aaaaaaaa-0000-0000-0000-00000000000a'; acc_b uuid := 'bbbbbbbb-0000-0000-0000-00000000000b';
  j jsonb; i int; id1 bigint; id2 bigint; id3 bigint; r record; n int;
begin
  -- Startwerte (Jahresvorrat Familie/Einzel, Monatstarife heruntergebrochen)
  if (select value || period from (select value::text as value, period from public.plan_limits where plan = 'family' and key = 'photo_import') x) <> '120year' then raise exception 'Familie Foto'; end if;
  if (select count(*) from public.plan_limits where (plan, key, value, period) in
      (('family','example_sentences',24,'year'), ('single','photo_import',60,'year'), ('single','example_sentences',12,'year'),
       ('family_month','photo_import',10,'month'), ('family_month','example_sentences',2,'month'),
       ('single_month','photo_import',5,'month'), ('single_month','example_sentences',1,'month'))) <> 7 then raise exception 'Startwerte'; end if;
  -- für den Test kleine Zahlen
  update public.plan_limits set value = 3 where plan in ('family','family_month') and key = 'photo_import';

  -- Jahr: ein Scan von vor 300 Tagen zählt, einer von vor 366 Tagen nicht; mit zwei neuen ist das Limit von 3 erreicht
  insert into public.ai_usage (account_id, feature, model, created_at) values (acc_a, 'photo_import', 'claude-sonnet-5-6', now() - interval '366 days');
  insert into public.ai_usage (account_id, feature, model, created_at) values (acc_a, 'photo_import', 'claude-sonnet-5-6', now() - interval '300 days');
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  j := public.use_feature('photo_import', 'claude-sonnet-5-6'); if not (j->>'ok')::boolean then raise exception 'Jahr 1: %', j; end if;
  id1 := (j->>'usage_id')::bigint;
  j := public.use_feature('photo_import', 'claude-sonnet-5-6'); if not (j->>'ok')::boolean then raise exception 'Jahr 2: %', j; end if;
  j := public.use_feature('photo_import', 'claude-sonnet-5-6'); if j->>'reason' <> 'quota' or j->>'period' <> 'year' or (j->>'limit')::int <> 3 then raise exception 'Jahr voll: %', j; end if;
  j := public.my_plan(); if (j->'used'->>'photo_import')::int <> 3 or j->'limits'->'photo_import'->>'period' <> 'year' then raise exception 'my_plan Jahr: %', j; end if;
  -- Eltern können weder Tokens eintragen noch erstatten noch Preise lesen oder ändern
  begin perform public.record_ai_tokens(id1, 1, 1); raise exception 'FEHLT: Eltern tragen Tokens ein'; exception when insufficient_privilege then null; end;
  begin perform public.refund_ai_usage(id1); raise exception 'FEHLT: Eltern erstatten'; exception when insufficient_privilege then null; end;
  begin perform * from public.ai_costs_by_feature(30); raise exception 'FEHLT: Eltern sehen Kosten'; exception when insufficient_privilege then null; end;
  begin perform * from public.ai_costs_by_account(30); raise exception 'FEHLT: Eltern sehen Kosten je Konto'; exception when insufficient_privilege then null; end;
  begin update public.ai_model_prices set input_cents_per_mtok = 0; raise exception 'FEHLT: Eltern ändern Preise'; exception when insufficient_privilege then null; end;
  select count(*) into n from public.ai_model_prices; if n <> 0 then raise exception 'Eltern lesen Preise'; end if;
  reset role;

  -- Function trägt Tokens ein; Erstattung mit Tokens behält die Zeile, zählt aber nicht mehr
  set local role service_role;
  perform public.record_ai_tokens(id1, 5000, 2500, 'claude-sonnet-5-6-20261201');
  perform public.refund_ai_usage(id1);
  reset role;
  if not exists (select 1 from public.ai_usage where id = id1 and refunded and input_tokens = 5000 and output_tokens = 2500 and model = 'claude-sonnet-5-6-20261201') then raise exception 'Erstattung mit Tokens'; end if;
  if public.ai_used(acc_a, 'photo_import', 'year') <> 2 then raise exception 'erstattet zählt noch: %', public.ai_used(acc_a, 'photo_import', 'year'); end if;
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  j := public.use_feature('photo_import', 'claude-sonnet-5-6'); if not (j->>'ok')::boolean then raise exception 'wieder frei: %', j; end if;
  id2 := (j->>'usage_id')::bigint;
  reset role;
  -- ohne Tokens wird die Zeile gelöscht wie bisher
  set local role service_role; perform public.refund_ai_usage(id2); reset role;
  if exists (select 1 from public.ai_usage where id = id2) then raise exception 'ohne Tokens nicht gelöscht'; end if;
  -- ein zu altes Eintragen ändert nichts (nur die letzte Stunde)
  id3 := (select id from public.ai_usage where account_id = acc_a and created_at < now() - interval '300 days' limit 1);
  set local role service_role; perform public.record_ai_tokens(id3, 9, 9); reset role;
  if (select input_tokens from public.ai_usage where id = id3) is not null then raise exception 'altes Protokoll geändert'; end if;

  -- Monat: family_month 3 im Test, vierter nicht; Vormonat zählt nicht
  insert into public.ai_usage (account_id, feature, model, created_at) values (acc_b, 'photo_import', 'claude-sonnet-5-6', now() - interval '40 days');
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  for i in 1..3 loop if not (public.use_feature('photo_import', 'claude-sonnet-5-6')->>'ok')::boolean then raise exception 'Monat %', i; end if; end loop;
  j := public.use_feature('photo_import'); if j->>'reason' <> 'quota' or j->>'period' <> 'month' then raise exception 'Monat voll: %', j; end if;
  reset role;

  -- Kosten (Betreiber): Sonnet 5000 ein / 2500 aus = (5000*180 + 2500*900) / 1e6 = 3,15 Cent; Modell mit Datumsanhang gilt wie ohne
  update public.ai_usage set input_tokens = 5000, output_tokens = 2500 where account_id = acc_b and created_at > now() - interval '1 day';
  update public.ai_usage set model = 'claude-sonnet-5-6-20261201' where account_id = acc_b and created_at > now() - interval '1 day' and id = (select min(id) from public.ai_usage where account_id = acc_b and created_at > now() - interval '1 day');
  insert into public.ai_usage (account_id, feature, model, input_tokens, output_tokens) values
    (acc_b, 'example_sentences', 'claude-unbekannt-9', 1000, 1000),      -- ohne Preis
    (acc_b, 'example_sentences', 'claude-sonnet-5', 1000000, 0);          -- 'claude-sonnet-5' ist nicht 'claude-sonnet-5-6': eigener Preis 180 Cent
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  select * into r from public.ai_costs_by_feature(30) where feature = 'photo_import' and model = 'claude-sonnet-5-6';
  if r.calls <> 3 or r.measured <> 2 or round(r.cost_cents, 2) <> 6.30 then raise exception 'Kosten Foto: %', row_to_json(r); end if;
  -- mit Datum: ein Aufruf von acc_b, dazu der erstattete von acc_a (seine Kosten bleiben erhalten)
  select * into r from public.ai_costs_by_feature(30) where feature = 'photo_import' and model = 'claude-sonnet-5-6-20261201';
  if r.calls <> 2 or round(r.cost_cents, 2) <> 6.30 then raise exception 'Kosten Foto mit Datum: %', row_to_json(r); end if;
  select * into r from public.ai_costs_by_feature(30) where model = 'claude-unbekannt-9';
  if r.unpriced <> 1 or r.cost_cents <> 0 or r.input_tokens <> 1000 then raise exception 'ohne Preis: %', row_to_json(r); end if;
  select * into r from public.ai_costs_by_feature(30) where model = 'claude-sonnet-5';
  if round(r.cost_cents, 2) <> 180.00 then raise exception 'Präfix-Modell: %', row_to_json(r); end if;
  select * into r from public.ai_costs_by_account(30) where account_id = acc_b;
  if r.measured <> 5 or round(r.cost_cents, 2) <> 189.45 then raise exception 'je Konto: %', row_to_json(r); end if;
  -- Zeitraum: 40 Tage alter Eintrag nur bei 60 Tagen
  select calls into n from public.ai_costs_by_feature(60) where feature = 'photo_import' and model = 'claude-sonnet-5-6'; if n <> 4 then raise exception 'Zeitraum 60: %', n; end if;
  select count(*) into n from public.ai_model_prices; if n < 6 then raise exception 'Betreiber liest Preise nicht'; end if;
  reset role;
end $$;

select 'KI-Kosten: alle Tests bestanden' as ergebnis;
rollback;
