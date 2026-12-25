-- Eigene Lernpfade der Eltern. Im Supabase SQL-Editor ausführen (wiederholbar). Nach migration-lernpfad.sql und migration-pfad-schritte.sql.
-- path_templates bekommt einen Eigentümer: owner_account leer = zentraler Pfad (vom Betreiber), sonst der Pfad einer Familie, den nur
-- diese Familie sieht, anlegt, ändert und löscht. Level und Ziel sind bei eigenen Pfaden freiwillig. Bestehende Pfade bleiben zentral.

alter table public.path_templates add column if not exists owner_account uuid references public.accounts(id) on delete cascade;
alter table public.path_templates add column if not exists sort int not null default 0;
alter table public.path_templates alter column level drop not null;
alter table public.path_templates alter column goal  drop not null;

-- Lesen: zentrale Pfade alle, eigene Pfade nur die Familie (Eltern und Kinder). Schreiben: zentral nur der Betreiber, eigene nur Eltern des Kontos.
drop policy if exists path_templates_read  on public.path_templates;
drop policy if exists path_templates_write on public.path_templates;
drop policy if exists path_templates_central_write on public.path_templates;
drop policy if exists path_templates_own_write on public.path_templates;
create policy path_templates_read on public.path_templates for select to authenticated
  using (owner_account is null or owner_account = public.my_account());
create policy path_templates_central_write on public.path_templates for all to authenticated
  using (owner_account is null and public.is_operator()) with check (owner_account is null and public.is_operator());
create policy path_templates_own_write on public.path_templates for all to authenticated
  using (owner_account is not null and owner_account = public.my_account() and public.is_parent())
  with check (owner_account is not null and owner_account = public.my_account() and public.is_parent());

-- Einen Pfad starten darf man nur mit einem Pfad, den man sieht (zentral oder der eigenen Familie).
drop policy if exists learning_paths_write on public.learning_paths;
create policy learning_paths_write on public.learning_paths for all to authenticated
  using (public.is_parent() and public.can_manage(profile_id))
  with check (public.is_parent() and public.can_manage(profile_id)
              and exists (select 1 from public.path_templates t where t.id = template_id));

-- Prüfung beim Speichern: Form der Schritte, bei eigenen Pfaden nur Sets, die die Familie sehen darf, Id-Präfix je Konto, höchstens 20 je Konto.
-- Ohne angemeldete Person (SQL-Editor, service_role) wird nur die Form geprüft.
create or replace function public.path_templates_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare s jsonb; seen text[] := '{}'; k text; prefix text;
begin
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id then raise exception 'Die Id eines Pfads ändert sich nicht.' using errcode = '42501'; end if;
    if new.owner_account is distinct from old.owner_account then raise exception 'Der Eigentümer eines Pfads ändert sich nicht.' using errcode = '42501'; end if;
  end if;
  for s in select * from jsonb_array_elements(new.steps) loop
    if jsonb_typeof(s) <> 'object' or coalesce(s->>'deck', '') = '' or coalesce(s->>'unit', '') = ''
       or coalesce(s->>'typ', 'vokabeln') <> 'vokabeln' then
      raise exception 'Jeder Schritt braucht ein Set und eine Unit.' using errcode = '23514';
    end if;
    k := (s->>'deck') || '|' || (s->>'unit');
    if k = any(seen) then raise exception 'Die Unit % steht schon im Pfad.', s->>'unit' using errcode = '23514'; end if;
    seen := seen || k;
    if new.owner_account is not null and auth.uid() is not null and not public.deck_visible(s->>'deck') then
      raise exception 'Das Set % ist für dich nicht sichtbar.', s->>'deck' using errcode = '42501';
    end if;
  end loop;
  prefix := 'e' || left(replace(coalesce(new.owner_account::text, ''), '-', ''), 4) || '-';
  if new.owner_account is not null then
    if left(new.id, 6) <> prefix then raise exception 'Die Id eigener Pfade beginnt mit %.', prefix using errcode = '23514'; end if;
    if tg_op = 'INSERT' and (select count(*) from public.path_templates where owner_account = new.owner_account) >= 20 then
      raise exception 'Eine Familie kann höchstens 20 eigene Pfade haben.' using errcode = '23514';
    end if;
  elsif new.id ~ '^e[0-9a-f]{4}-' then
    raise exception 'Zentrale Pfade dürfen nicht mit e + 4 Zeichen + - beginnen (das ist für Familien reserviert).' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists path_templates_guard_trg on public.path_templates;
create trigger path_templates_guard_trg before insert or update on public.path_templates
  for each row execute function public.path_templates_guard();

-- Löschen nur, wenn der Pfad bei niemandem mehr läuft (aktiv oder pausiert). Beendete Pfade verschwinden mit. Beim Löschen eines
-- ganzen Kontos (Kaskade) wird nicht geprüft.
create or replace function public.path_templates_delete_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if pg_trigger_depth() > 1 then return old; end if;
  select count(*) into n from public.learning_paths where template_id = old.id and status <> 'ended';
  if n > 0 then
    raise exception 'Der Pfad läuft noch bei % %. Beende ihn dort zuerst.', n, case when n = 1 then 'Person' else 'Personen' end using errcode = '23001';
  end if;
  return old;
end $$;
drop trigger if exists path_templates_delete_guard_trg on public.path_templates;
create trigger path_templates_delete_guard_trg before delete on public.path_templates
  for each row execute function public.path_templates_delete_guard();
