-- F49b: Bezahlen mit Stripe (Testmodus zuerst). Einmalig ausführen, wiederholbar.
-- Schalter app_settings.payments_enabled (Standard aus): solange er aus ist, sehen nur Betreiber das Kaufen,
-- und die Functions lehnen Käufe normaler Konten ab. Geschrieben wird nur über service_role (Stripe-Webhook).

alter table public.app_settings add column if not exists payments_enabled boolean not null default false;
alter table public.accounts add column if not exists billing_customer_id text;

-- Preise: einzige Quelle für Checkout und Anzeige (Cent, Währung, Intervall)
create table if not exists public.price_list (
  plan text primary key,
  "interval" text not null check ("interval" in ('year','month')),
  amount_cents int not null check (amount_cents > 0),
  currency text not null default 'eur' check (currency ~ '^[a-z]{3}$'),
  label text not null
);
insert into public.price_list (plan, "interval", amount_cents, label) values
  ('family', 'year', 3900, 'Familie, Jahresplan'),
  ('single', 'year', 1900, 'Einzel, Jahresplan'),
  ('family_month', 'month', 400, 'Familie, Monatsplan'),
  ('single_month', 'month', 200, 'Einzel, Monatsplan')
on conflict (plan) do nothing;
alter table public.price_list enable row level security;
drop policy if exists price_list_read on public.price_list;
create policy price_list_read on public.price_list for select to authenticated using (true);
drop policy if exists price_list_operator on public.price_list;
create policy price_list_operator on public.price_list for all to authenticated
  using (public.is_operator()) with check (public.is_operator());

-- Abo je Konto (Spiegel von Stripe, nur der Webhook schreibt)
create table if not exists public.subscriptions (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  customer_id text not null,
  subscription_id text not null,
  plan text not null references public.price_list(plan),
  status text not null,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  cancel_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.subscriptions add column if not exists cancel_at timestamptz;   -- neuere Stripe-Versionen melden die Kündigung als Datum
create index if not exists subscriptions_customer_idx on public.subscriptions (customer_id);
alter table public.subscriptions enable row level security;
drop policy if exists subscriptions_read on public.subscriptions;
create policy subscriptions_read on public.subscriptions for select to authenticated
  using (public.is_operator() or (public.is_parent() and account_id = public.my_account()));

-- Zahlungen (je bezahlter Rechnung eine Zeile; provider_event_id sorgt für Idempotenz bei Wiederholungen)
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  account_id uuid references public.accounts(id) on delete set null,
  provider_event_id text not null unique,
  invoice_id text,
  amount_cents int not null,
  currency text not null,
  plan text,
  period_to timestamptz,
  status text not null,
  created_at timestamptz not null default now()
);
alter table public.payments enable row level security;
drop policy if exists payments_read on public.payments;
create policy payments_read on public.payments for select to authenticated
  using (public.is_operator() or (public.is_parent() and account_id = public.my_account()));

revoke insert, update, delete on public.subscriptions, public.payments, public.price_list from anon, authenticated;
grant select on public.subscriptions, public.payments, public.price_list to authenticated;
grant insert, update, delete on public.price_list to authenticated;   -- RLS: nur Betreiber

-- Tarif freischalten (nur service_role, aus dem Webhook). plan_until wird nie verkürzt.
create or replace function public.grant_paid_plan(p_account uuid, p_plan text, p_until timestamptz)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then raise exception 'Nur für den Server.' using errcode = '42501'; end if;
  if not exists (select 1 from public.price_list where plan = p_plan) then
    raise exception 'Unbekannter Tarif.' using errcode = '22023';
  end if;
  update public.accounts
     set plan = p_plan, plan_until = greatest(coalesce(plan_until, p_until), p_until)
   where id = p_account;
  if not found then raise exception 'Konto nicht gefunden.' using errcode = '22023'; end if;
end;
$$;

-- Tarif beenden (Abo gekündigt/beendet): ab jetzt gilt free, nichts wird gelöscht
create or replace function public.revoke_paid_plan(p_account uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then raise exception 'Nur für den Server.' using errcode = '42501'; end if;
  update public.accounts set plan_until = now() where id = p_account
     and plan in (select plan from public.price_list);
end;
$$;

-- Für die Konto-Seite: darf dieses Konto kaufen, was kostet es, wie ist der Abo-Stand? (nur Eltern)
create or replace function public.my_billing()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  acc uuid := public.my_account();
  a public.accounts;
  s public.subscriptions;
  on_ boolean;
begin
  if not public.is_parent() then raise exception 'Nur für Eltern.' using errcode = '42501'; end if;
  select * into a from public.accounts where id = acc;
  select * into s from public.subscriptions where account_id = acc;
  select coalesce(payments_enabled, false) into on_ from public.app_settings where id;
  on_ := coalesce(on_, false);
  return jsonb_build_object(
    'enabled', on_ or public.is_operator(),
    'test_only', (not on_) and public.is_operator(),
    'plan', a.plan, 'plan_until', a.plan_until,
    'subscription', case when s.account_id is null then null else jsonb_build_object(
      'plan', s.plan, 'status', s.status, 'current_period_end', s.current_period_end,
      'cancel_at_period_end', s.cancel_at_period_end, 'cancel_at', s.cancel_at) end,
    'prices', coalesce((select jsonb_agg(jsonb_build_object('plan', p.plan, 'interval', p."interval",
        'amount_cents', p.amount_cents, 'currency', p.currency, 'label', p.label) order by p."interval" desc, p.amount_cents)
      from public.price_list p
      where (a.type = 'family' and p.plan like 'family%') or (a.type = 'single' and p.plan like 'single%')), '[]'::jsonb));
end;
$$;

revoke all on function public.grant_paid_plan(uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.revoke_paid_plan(uuid) from public, anon, authenticated;
grant execute on function public.grant_paid_plan(uuid, text, timestamptz) to service_role;
grant execute on function public.revoke_paid_plan(uuid) to service_role;
grant execute on function public.my_billing() to authenticated;
