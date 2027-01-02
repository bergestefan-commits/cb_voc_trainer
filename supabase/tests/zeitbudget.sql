-- F187: Zeitbudget (migration-zeitbudget.sql): Prüfregel und Rechte von set_daily_minutes. Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/zeitbudget.sql
begin;
insert into public.accounts (id, name, type, plan) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'Familie A', 'family', 'beta'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'Familie B', 'family', 'beta');
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'eltern_a@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('a0000000-0000-0000-0000-000000000002', 'kind_a@test.local',   '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000001', 'eltern_b@test.local', '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000002', 'kind_b@test.local',   '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}');
update public.profiles set role = 'parent' where username in ('eltern_a', 'eltern_b');

do $$
declare
  ea uuid := 'a0000000-0000-0000-0000-000000000001'; ka uuid := 'a0000000-0000-0000-0000-000000000002';
  eb uuid := 'b0000000-0000-0000-0000-000000000001'; kb uuid := 'b0000000-0000-0000-0000-000000000002';
  v smallint;
begin
  select daily_minutes into v from public.profiles where id = ka; if v is not null then raise exception 'Standard soll null sein'; end if;
  -- direkt ungültig geht nicht (Prüfregel)
  begin update public.profiles set daily_minutes = 7 where id = ka; raise exception 'FEHLT: 7 Minuten'; exception when check_violation then null; end;
  -- Fremde und anon dürfen nicht
  perform set_config('request.jwt.claims', json_build_object('sub', kb, 'role', 'authenticated')::text, true); set local role authenticated;
  begin perform public.set_daily_minutes(ka, 15); raise exception 'FEHLT: fremdes Kind'; exception when insufficient_privilege then null; end;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true); set local role authenticated;
  begin perform public.set_daily_minutes(ka, 15); raise exception 'FEHLT: fremde Eltern'; exception when insufficient_privilege then null; end;
  reset role;
  set local role anon;
  begin perform public.set_daily_minutes(ka, 15); raise exception 'FEHLT: anon'; exception when insufficient_privilege then null; end;
  reset role;
  -- das Kind stellt sich selbst ein; ungültige Werte gehen nicht
  perform set_config('request.jwt.claims', json_build_object('sub', ka, 'role', 'authenticated')::text, true); set local role authenticated;
  begin perform public.set_daily_minutes(ka, 20); raise exception 'FEHLT: 20 Minuten'; exception when invalid_parameter_value then null; end;
  perform public.set_daily_minutes(ka, 5);
  reset role;
  select daily_minutes into v from public.profiles where id = ka; if v is distinct from 5 then raise exception 'Kind: %', v; end if;
  -- Eltern stellen ihr Kind ein und können den Wert wieder löschen
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  perform public.set_daily_minutes(ka, 15);
  reset role;
  select daily_minutes into v from public.profiles where id = ka; if v is distinct from 15 then raise exception 'Eltern: %', v; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  perform public.set_daily_minutes(ka, null);
  reset role;
  select daily_minutes into v from public.profiles where id = ka; if v is not null then raise exception 'Löschen: %', v; end if;
  raise notice 'zeitbudget.sql: alles in Ordnung';
end $$;

rollback;
