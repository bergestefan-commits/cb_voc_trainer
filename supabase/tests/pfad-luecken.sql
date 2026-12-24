-- F108: Aufrufe der Set-Werkstatt (set_workshop) und "Lücken füllen" (path_gaps) werden für den Betreiber protokolliert und
-- tauchen in der Kostenübersicht auf; Eltern bekommen sie nicht (keine Freigabe, kein Kontingent). Ändert nichts (rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/pfad-luecken.sql
begin;
insert into public.accounts (id, name, type, plan) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'Familie A', 'family', 'free'),
  ('eeeeeeee-0000-0000-0000-00000000000e', 'Betreiber', 'family', 'beta');
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'eltern_a@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('e0000000-0000-0000-0000-000000000001', 'betreiber@test.local','{"account_id":"eeeeeeee-0000-0000-0000-00000000000e","role":"kid"}');
update public.profiles set role = 'parent' where username in ('eltern_a', 'betreiber');
update public.profiles set is_operator = true where username = 'betreiber';

do $$
declare r jsonb; r2 jsonb; n int; c record;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', 'e0000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true); set local role authenticated;
  r := public.use_feature('path_gaps', 'claude-sonnet-5-6');
  if not (r->>'ok')::boolean then raise exception 'Betreiber darf path_gaps: %', r; end if;
  r2 := public.use_feature('set_workshop', 'claude-sonnet-5-6');
  if not (r2->>'ok')::boolean then raise exception 'Betreiber darf set_workshop: %', r2; end if;
  -- Tokens eintragen darf nur die Function (service_role), nicht der Betreiber im Browser
  begin perform public.record_ai_tokens((r->>'usage_id')::bigint, 900, 2700, 'claude-sonnet-5-6'); raise exception 'Browser darf keine Tokens eintragen';
  exception when insufficient_privilege then null; end;
  reset role;
  perform public.record_ai_tokens((r->>'usage_id')::bigint, 900, 2700, 'claude-sonnet-5-6');
  perform set_config('request.jwt.claims', json_build_object('sub', 'e0000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true); set local role authenticated;
  select * into c from public.ai_costs_by_feature(30) where feature = 'path_gaps';
  if c.calls <> 1 or c.input_tokens <> 900 or c.output_tokens <> 2700 then raise exception 'Kosten path_gaps: % Aufrufe, % / % Tokens', c.calls, c.input_tokens, c.output_tokens; end if;
  -- 900 * 180 + 2700 * 900 = 2.592.000 / 1.000.000 = 2,592 Cent (Sonnet, Startpreise)
  if round(c.cost_cents, 3) <> 2.592 then raise exception 'Kosten in Cent: %', c.cost_cents; end if;
  select count(*) into n from public.ai_costs_by_feature(30) where feature = 'set_workshop'; if n <> 1 then raise exception 'set_workshop fehlt in der Übersicht'; end if;
  -- Eltern ohne Freigabe: keine Werkstatt, keine Lücken
  perform set_config('request.jwt.claims', json_build_object('sub', 'a0000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
  if (public.use_feature('path_gaps', 'x')->>'ok')::boolean then raise exception 'Eltern dürfen path_gaps nicht'; end if;
  if (public.use_feature('set_workshop', 'x')->>'ok')::boolean then raise exception 'Eltern dürfen set_workshop nicht'; end if;
  reset role;
end $$;
rollback;
\echo pfad-luecken.sql ok
