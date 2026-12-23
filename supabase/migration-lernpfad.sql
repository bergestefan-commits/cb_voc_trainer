-- F87a: Lernpfad. Im Supabase SQL-Editor ausführen (wiederholbar). Nach migration-tarife.sql und migration-ki-kosten.sql.
-- path_templates: Vorlagen (vom Betreiber eingelesen), learning_paths: der Pfad einer Person, plan_limits.path_units: wie viele
-- Schritte der Tarif freischaltet (Gratis = 2 "Schnuppern", sonst null = alle). Bestehende Daten ändern sich nicht.

create table if not exists public.path_templates (
  id         text primary key check (id ~ '^[a-z0-9-]{1,40}$'),
  title      text not null check (char_length(title) between 1 and 60),
  lang       text not null check (lang ~ '^[a-z]{2}$'),
  level      text not null check (level in ('A1','A2','B1','B2')),
  goal       text not null check (goal ~ '^[a-z_]{1,24}$'),
  steps      jsonb not null check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) between 1 and 30),
  created_at timestamptz not null default now()
);
alter table public.path_templates enable row level security;
drop policy if exists path_templates_read  on public.path_templates;
drop policy if exists path_templates_write on public.path_templates;
create policy path_templates_read  on public.path_templates for select to authenticated using (true);
create policy path_templates_write on public.path_templates for all to authenticated
  using (public.is_operator()) with check (public.is_operator());

-- Ein Pfad pro Person gleichzeitig (aktiv oder pausiert). Eltern stellen ihn ein (für sich und ihre Kinder), die Person liest ihn.
create table if not exists public.learning_paths (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  template_id text not null references public.path_templates(id) on delete cascade,
  target_date date,
  tempo       text not null default 'normal' check (tempo in ('locker','normal','intensiv')),
  status      text not null default 'active' check (status in ('active','paused','ended')),
  started_at  date not null default current_date,
  created_at  timestamptz not null default now()
);
create unique index if not exists learning_paths_one_open on public.learning_paths (profile_id) where status <> 'ended';
alter table public.learning_paths enable row level security;
drop policy if exists learning_paths_read  on public.learning_paths;
drop policy if exists learning_paths_write on public.learning_paths;
create policy learning_paths_read  on public.learning_paths for select to authenticated
  using (profile_id = auth.uid() or public.can_manage(profile_id));
create policy learning_paths_write on public.learning_paths for all to authenticated
  using (public.is_parent() and public.can_manage(profile_id)) with check (public.is_parent() and public.can_manage(profile_id));

-- Grenze des Tarifs: Anzahl Schritte, die der Pfad freischaltet. null = alle. "do nothing": eigene Änderungen bleiben.
insert into public.plan_limits (plan, key, value, period) values
  ('free', 'path_units', 2, null), ('beta', 'path_units', null, null), ('family', 'path_units', null, null), ('single', 'path_units', null, null),
  ('family_month', 'path_units', null, null), ('single_month', 'path_units', null, null)
on conflict (plan, key) do nothing;

-- Für Kinder und Eltern: wie viele Schritte schaltet mein Tarif frei? { "value": 2 | null }. Der Betreiber hat keine Grenze.
create or replace function public.my_path_units()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('value',
    case when public.is_operator() then null
         else (select l.value from public.plan_limits l where l.plan = public.effective_plan(public.my_account()) and l.key = 'path_units') end);
$$;
revoke all on function public.my_path_units() from public, anon;
grant execute on function public.my_path_units() to authenticated;
