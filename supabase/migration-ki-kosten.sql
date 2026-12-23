-- F49a: KI-Kosten messen und Jahreskontingente. Im Supabase SQL-Editor ausführen (wiederholbar) oder per "Live deployen".
-- Nach migration-tarife.sql und migration-offene-registrierung.sql. Danach: `supabase functions deploy vokabeln-foto vokabeln-saetze`
-- (die Functions schreiben die Tokenzahlen; bis dahin bleibt alles wie vorher, die neuen Spalten bleiben leer).
-- Neu:
--  * ai_usage.input_tokens/output_tokens/refunded: nur Zahlen, keine Inhalte. record_ai_tokens() setzt sie (nur Edge Functions).
--  * ai_model_prices: Preise je Modell in Cent je Million Tokens (Annahme 1 US-$ = 0,90 €), vom Betreiber im SQL-Editor änderbar.
--  * ai_costs_by_feature(p_days), ai_costs_by_account(p_days): Kosten für den Betreiber (betreiber-system.html, betreiber.html).
--  * plan_limits.period 'year' = die letzten 365 Tage (gleitend). Familie und Einzel bekommen Jahresvorräte,
--    neue Tarife family_month und single_month das heruntergebrochene Monatskontingent. Gilt nur, solange die Zahlen noch die Startwerte sind.
-- Nicht erneut ausführen, nachdem der Betreiber die Zahlen von family/single absichtlich wieder auf 30/10 bzw. 20/10 pro Monat gesetzt hat.
begin;

-- 1. Tokenzahlen je Aufruf. refunded = Aufruf zählt nicht aufs Kontingent, hat aber Geld gekostet (z. B. Claude lehnte ab oder lieferte zu viel).
alter table public.ai_usage add column if not exists input_tokens  int check (input_tokens  is null or input_tokens  >= 0);
alter table public.ai_usage add column if not exists output_tokens int check (output_tokens is null or output_tokens >= 0);
alter table public.ai_usage add column if not exists refunded boolean not null default false;

-- 2. Preise je Modell (Cent je Million Tokens). Ein Modellname mit Datumsanhang (-20261201) gilt wie das Modell ohne.
create table if not exists public.ai_model_prices (
  model text primary key check (model ~ '^[a-z0-9.-]{1,80}$'),
  input_cents_per_mtok  numeric not null check (input_cents_per_mtok  >= 0),
  output_cents_per_mtok numeric not null check (output_cents_per_mtok >= 0),
  note text
);
alter table public.ai_model_prices enable row level security;
revoke all on public.ai_model_prices from anon, authenticated;
grant select on public.ai_model_prices to authenticated;
drop policy if exists ai_model_prices_read on public.ai_model_prices;
create policy ai_model_prices_read on public.ai_model_prices for select to authenticated using (public.is_operator());
-- Startwerte nach der Preisseite von Anthropic (23.12.2026), 1 US-$ = 0,90 €. Ändern: update public.ai_model_prices set ... im SQL-Editor.
insert into public.ai_model_prices (model, input_cents_per_mtok, output_cents_per_mtok, note) values
  ('claude-opus-5-6',   360, 1800, '4 $ / 20 $'),   ('claude-opus-5-5',   360, 1800, '4 $ / 20 $'),
  ('claude-sonnet-5-6', 180,  900, '2 $ / 10 $'),   ('claude-sonnet-5-5', 180,  900, '2 $ / 10 $'), ('claude-sonnet-5', 180, 900, '2 $ / 10 $'),
  ('claude-haiku-5-5',    9,   45, '0,10 $ / 0,50 $ (Prompts bis 100.000 Tokens)'),
  ('claude-fable-5-2',  720, 3600, '8 $ / 40 $')
on conflict (model) do nothing;

-- 3. Tokenzahlen eintragen. Nur die Edge Functions (service_role): sonst könnte man die Kostenanzeige verfälschen.
create or replace function public.record_ai_tokens(p_id bigint, p_in int, p_out int, p_model text default null)
returns void language sql security definer set search_path = public as $$
  update public.ai_usage set input_tokens = greatest(p_in, 0), output_tokens = greatest(p_out, 0),
         model = coalesce(left(p_model, 80), model)
   where id = p_id and created_at > now() - interval '1 hour';
$$;
revoke all on function public.record_ai_tokens(bigint, int, int, text) from public, anon, authenticated;
grant execute on function public.record_ai_tokens(bigint, int, int, text) to service_role;

-- 4. Erstattung: ein Aufruf mit bekannten Tokens hat Geld gekostet und bleibt für die Kosten erhalten, zählt aber nicht mehr aufs Kontingent.
create or replace function public.refund_ai_usage(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.ai_usage set refunded = true
   where id = p_id and created_at > now() - interval '1 hour' and (input_tokens is not null or output_tokens is not null);
  delete from public.ai_usage
   where id = p_id and created_at > now() - interval '1 hour' and input_tokens is null and output_tokens is null;
end;
$$;
revoke all on function public.refund_ai_usage(bigint) from public, anon, authenticated;
grant execute on function public.refund_ai_usage(bigint) to service_role;

-- 5. Jahreskontingent: period 'year' = die letzten 365 Tage (gleitend), 'month' = Kalendermonat, 'total' = einmalig.
alter table public.plan_limits drop constraint if exists plan_limits_period_check;
alter table public.plan_limits add constraint plan_limits_period_check check (period is null or period in ('month','year','total'));

create or replace function public.ai_used(p_account uuid, p_feature text, p_period text)
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from public.ai_usage u
  where u.account_id = p_account and u.feature = p_feature and not u.refunded
    and case p_period
          when 'total' then true
          when 'year'  then u.created_at >= now() - interval '365 days'
          else u.created_at >= date_trunc('month', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin' end;
$$;
revoke all on function public.ai_used(uuid, text, text) from public, anon, authenticated;

-- 6. Zahlen: Jahrestarife als Vorrat, Monatstarife heruntergebrochen (Jahresvorrat / 12, Einzel Sätze mindestens 1).
update public.plan_limits set value = 120, period = 'year' where plan = 'family' and key = 'photo_import'      and value = 30 and period = 'month';
update public.plan_limits set value = 24,  period = 'year' where plan = 'family' and key = 'example_sentences' and value = 10 and period = 'month';
update public.plan_limits set value = 60,  period = 'year' where plan = 'single' and key = 'photo_import'      and value = 20 and period = 'month';
update public.plan_limits set value = 12,  period = 'year' where plan = 'single' and key = 'example_sentences' and value = 10 and period = 'month';
insert into public.plan_limits (plan, key, value, period) values
  ('family_month', 'kids', 5, null),    ('family_month', 'decks', 50, null), ('family_month', 'shared_in', null, null), ('family_month', 'rank_groups', 5, null),
  ('family_month', 'photo_import', 10, 'month'), ('family_month', 'example_sentences', 2, 'month'),
  ('single_month', 'kids', 0, null),    ('single_month', 'decks', 50, null), ('single_month', 'shared_in', null, null), ('single_month', 'rank_groups', 5, null),
  ('single_month', 'photo_import', 5, 'month'),  ('single_month', 'example_sentences', 1, 'month')
on conflict (plan, key) do nothing;

-- 7. Kosten für den Betreiber. Nur Aufrufe mit bekannten Tokens und bekanntem Preis haben Kosten; die anderen stehen als "ohne Messung" bzw. "ohne Preis".
create or replace function public.ai_costs_by_feature(p_days int default 30)
returns table (feature text, model text, calls int, measured int, unpriced int, input_tokens bigint, output_tokens bigint, cost_cents numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_operator() then raise exception 'Nur für den Betreiber.' using errcode = '42501'; end if;
  return query
  select u.feature, coalesce(u.model, '?'), count(*)::int,
         (count(*) filter (where u.input_tokens is not null))::int,
         (count(*) filter (where u.input_tokens is not null and p.model is null))::int,
         coalesce(sum(u.input_tokens), 0)::bigint, coalesce(sum(u.output_tokens), 0)::bigint,
         coalesce(sum((u.input_tokens * p.input_cents_per_mtok + u.output_tokens * p.output_cents_per_mtok) / 1000000.0), 0)
  from public.ai_usage u
  left join public.ai_model_prices p on p.model = u.model or u.model ~ ('^' || p.model || '-[0-9]{8}$')
  where u.created_at >= now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 366)))
  group by u.feature, coalesce(u.model, '?')
  order by 8 desc, 1, 2;
end;
$$;

create or replace function public.ai_costs_by_account(p_days int default 30)
returns table (account_id uuid, calls int, measured int, cost_cents numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_operator() then raise exception 'Nur für den Betreiber.' using errcode = '42501'; end if;
  return query
  select u.account_id, count(*)::int, (count(*) filter (where u.input_tokens is not null))::int,
         coalesce(sum((u.input_tokens * p.input_cents_per_mtok + u.output_tokens * p.output_cents_per_mtok) / 1000000.0), 0)
  from public.ai_usage u
  left join public.ai_model_prices p on p.model = u.model or u.model ~ ('^' || p.model || '-[0-9]{8}$')
  where u.account_id is not null and u.created_at >= now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 366)))
  group by u.account_id
  order by 4 desc;
end;
$$;
revoke all on function public.ai_costs_by_feature(int), public.ai_costs_by_account(int) from public, anon;
grant execute on function public.ai_costs_by_feature(int), public.ai_costs_by_account(int) to authenticated;

commit;
