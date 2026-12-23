-- F49b: Test von Preisliste, Abo-Tabellen, grant/revoke_paid_plan und my_billing. Ändert nichts (rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/zahlung.sql
begin;

insert into public.accounts (id, name, type, plan) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'Familie A', 'family', 'beta'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'Einzel B', 'single', 'free'),
  ('eeeeeeee-0000-0000-0000-00000000000e', 'Betreiber', 'family', 'beta');
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'eltern_a@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('a0000000-0000-0000-0000-000000000002', 'kind_a@test.local',   '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('b0000000-0000-0000-0000-000000000001', 'eltern_b@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('e0000000-0000-0000-0000-000000000001', 'betreiber@test.local','{"account_id":"eeeeeeee-0000-0000-0000-00000000000e","role":"kid"}');
update public.profiles set role = 'parent' where username in ('eltern_a', 'eltern_b', 'betreiber');
update public.profiles set account_id = 'bbbbbbbb-0000-0000-0000-00000000000b' where username = 'eltern_b';   -- Einzelkonto (der Trigger erlaubt dort nur Eltern)
update public.profiles set is_operator = true where username = 'betreiber';

do $$
declare
  ea uuid := 'a0000000-0000-0000-0000-000000000001'; kid uuid := 'a0000000-0000-0000-0000-000000000002';
  eb uuid := 'b0000000-0000-0000-0000-000000000001'; op uuid := 'e0000000-0000-0000-0000-000000000001';
  acc_a uuid := 'aaaaaaaa-0000-0000-0000-00000000000a'; acc_b uuid := 'bbbbbbbb-0000-0000-0000-00000000000b';
  j jsonb; n int; u timestamptz;
begin
  -- Startwerte
  if (select count(*) from public.price_list) <> 4 then raise exception 'Preisliste'; end if;
  if (select amount_cents from public.price_list where plan = 'family') <> 3900 then raise exception 'Preis Familie'; end if;
  if (select payments_enabled from public.app_settings) then raise exception 'Schalter muss aus sein'; end if;

  -- my_billing: Eltern, Schalter aus -> nicht freigegeben, nur Preise des eigenen Kontotyps
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  j := public.my_billing();
  if (j->>'enabled')::boolean then raise exception 'normales Konto darf nicht kaufen'; end if;
  if jsonb_array_length(j->'prices') <> 2 or (j->'prices'->0->>'plan') <> 'family' then raise exception 'Preise Familie: %', j; end if;
  if j->'subscription' <> 'null'::jsonb then raise exception 'kein Abo erwartet'; end if;
  -- Einzelkonto sieht Einzelpreise
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true);
  j := public.my_billing();
  if (j->'prices'->0->>'plan') <> 'single' or (j->'prices'->1->>'plan') <> 'single_month' then raise exception 'Preise Einzel: %', j; end if;
  -- Kinder: nein
  perform set_config('request.jwt.claims', json_build_object('sub', kid, 'role', 'authenticated')::text, true);
  begin perform public.my_billing(); raise exception 'Kind darf my_billing nicht'; exception when insufficient_privilege then null; end;
  -- Betreiber: freigegeben (nur zum Testen)
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true);
  j := public.my_billing();
  if not (j->>'enabled')::boolean or not (j->>'test_only')::boolean then raise exception 'Betreiber: %', j; end if;
  reset role;

  -- Schalter an: alle Eltern, kein Testhinweis
  update public.app_settings set payments_enabled = true;
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  j := public.my_billing();
  if not (j->>'enabled')::boolean or (j->>'test_only')::boolean then raise exception 'Schalter an: %', j; end if;
  -- Browser darf Tarif nicht selbst setzen oder schreiben
  begin perform public.grant_paid_plan(acc_a, 'family', now() + interval '1 year'); raise exception 'grant aus dem Browser'; exception when insufficient_privilege then null; end;
  begin insert into public.payments (provider_event_id, amount_cents, currency, status) values ('evt_x', 1, 'eur', 'paid'); raise exception 'payments schreibbar'; exception when insufficient_privilege then null; end;
  begin update public.price_list set amount_cents = 1; if found then raise exception 'Preis durch Eltern änderbar'; end if; exception when insufficient_privilege then null; end;
  reset role;

  -- grant_paid_plan (service_role: auth.uid() ist null)
  perform set_config('request.jwt.claims', '{}', true);
  perform public.grant_paid_plan(acc_a, 'family', now() + interval '1 year');
  if (select plan from public.accounts where id = acc_a) <> 'family' then raise exception 'Plan nicht gesetzt'; end if;
  u := (select plan_until from public.accounts where id = acc_a);
  if u < now() + interval '364 days' then raise exception 'plan_until zu früh'; end if;
  -- nie verkürzen
  perform public.grant_paid_plan(acc_a, 'family', now() + interval '1 month');
  if (select plan_until from public.accounts where id = acc_a) <> u then raise exception 'plan_until verkürzt'; end if;
  -- verlängern
  perform public.grant_paid_plan(acc_a, 'family', u + interval '1 year');
  if (select plan_until from public.accounts where id = acc_a) <= u then raise exception 'nicht verlängert'; end if;
  -- unbekannter Tarif / Konto
  begin perform public.grant_paid_plan(acc_a, 'gold', now()); raise exception 'unbekannter Tarif'; exception when invalid_parameter_value then null; end;
  begin perform public.grant_paid_plan(gen_random_uuid(), 'family', now()); raise exception 'unbekanntes Konto'; exception when invalid_parameter_value then null; end;
  -- Wirksamer Plan nach Ablauf = free (revoke)
  perform public.revoke_paid_plan(acc_a);
  if public.effective_plan(acc_a) <> 'free' then raise exception 'nach revoke nicht free: %', public.effective_plan(acc_a); end if;
  -- revoke lässt Beta/Betreiber-Konten in Ruhe
  update public.accounts set plan_until = now() + interval '1 day' where id = 'eeeeeeee-0000-0000-0000-00000000000e';
  perform public.revoke_paid_plan('eeeeeeee-0000-0000-0000-00000000000e');
  if (select plan_until from public.accounts where id = 'eeeeeeee-0000-0000-0000-00000000000e') < now() then raise exception 'revoke traf Beta-Konto'; end if;

  -- Abo-Zeile sichtbar nur für das eigene Konto
  insert into public.subscriptions (account_id, customer_id, subscription_id, plan, status, current_period_end)
    values (acc_a, 'cus_1', 'sub_1', 'family', 'active', now() + interval '1 year');
  insert into public.payments (account_id, provider_event_id, amount_cents, currency, status) values (acc_a, 'evt_1', 3900, 'eur', 'paid');
  begin insert into public.payments (account_id, provider_event_id, amount_cents, currency, status) values (acc_a, 'evt_1', 3900, 'eur', 'paid'); raise exception 'Doppelte Zahlung'; exception when unique_violation then null; end;
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  if (select count(*) from public.subscriptions) <> 1 or (select count(*) from public.payments) <> 1 then raise exception 'eigenes Abo nicht sichtbar'; end if;
  if (public.my_billing()->'subscription'->>'status') <> 'active' then raise exception 'Abo in my_billing'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', eb, 'role', 'authenticated')::text, true);
  if (select count(*) from public.subscriptions) <> 0 or (select count(*) from public.payments) <> 0 then raise exception 'fremdes Abo sichtbar'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', kid, 'role', 'authenticated')::text, true);
  if (select count(*) from public.subscriptions) <> 0 then raise exception 'Kind sieht Abo'; end if;
  reset role;

  raise notice 'Zahlung: alle Tests bestanden';
end $$;

rollback;
