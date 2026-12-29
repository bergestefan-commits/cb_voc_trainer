-- Großer Lernpfad mit Etappen (F140). Im Supabase SQL-Editor ausführen (wiederholbar), nach migration-pfad-ketten.sql und migration-inhalte-schutz.sql.
-- path_series = der große Pfad (z. B. "Italienisch für die Reise"); seine Etappen sind die bisherigen Pfad-Vorlagen (path_templates.series_id + stage_no).
-- next_id ("Danach weiter mit") wird bei Etappen automatisch aus der Reihenfolge gesetzt, so laufen advance_path, Einstufungstest,
-- Sprungtest und Rückmeldung unverändert. learning_paths, progress, path_done und placements ändern sich nicht: laufende Lernende bleiben auf ihrer Etappe.
-- Rückgängig: update public.path_templates set series_id = null, stage_no = null where series_id = 'it-reise'; delete from public.path_series where id = 'it-reise';

create table if not exists public.path_series (
  id          text primary key check (id ~ '^[a-z0-9-]{1,40}$'),
  title       text not null check (char_length(title) between 1 and 60),
  lang        text not null check (lang ~ '^[a-z]{2}$'),
  goal        text not null default 'reise' check (goal ~ '^[a-z_]{1,24}$'),
  description text check (description is null or char_length(description) <= 300),
  sort        int not null default 0,
  created_at  timestamptz not null default now()
);
alter table public.path_series enable row level security;
drop policy if exists path_series_read  on public.path_series;
drop policy if exists path_series_write on public.path_series;
create policy path_series_read  on public.path_series for select to authenticated using (true);
create policy path_series_write on public.path_series for all to authenticated
  using (public.is_operator()) with check (public.is_operator());

alter table public.path_templates add column if not exists series_id text references public.path_series(id) on delete set null;
alter table public.path_templates add column if not exists stage_no int check (stage_no is null or stage_no between 1 and 20);
alter table public.path_templates drop constraint if exists path_templates_stage_check;
-- (stage_no zählt nur zusammen mit series_id; löscht man einen großen Pfad, bleibt die Nummer stehen und wird ignoriert)
alter table public.path_templates drop constraint if exists path_templates_stage_unique;
alter table public.path_templates add constraint path_templates_stage_unique unique (series_id, stage_no) deferrable initially deferred;

-- Etappen: nur zentrale Pfade, gleiche Sprache wie der große Pfad
create or replace function public.path_series_check()
returns trigger language plpgsql security definer set search_path = public as $$
declare s public.path_series;
begin
  if new.series_id is null then return new; end if;
  if new.owner_account is not null then raise exception 'Nur zentrale Pfade können Etappe eines großen Pfads sein.' using errcode = '23514'; end if;
  select * into s from public.path_series where id = new.series_id;
  if not found then raise exception 'Den großen Pfad % gibt es nicht.', new.series_id using errcode = '23503'; end if;
  if s.lang <> new.lang then raise exception 'Die Etappe muss dieselbe Sprache haben wie der große Pfad.' using errcode = '23514'; end if;
  return new;
end $$;
drop trigger if exists path_templates_series_check_trg on public.path_templates;
create trigger path_templates_series_check_trg before insert or update of series_id, stage_no, lang on public.path_templates
  for each row execute function public.path_series_check();

-- next_id aus der Reihenfolge der Etappen ableiten (Etappe n -> n+1, letzte -> leer)
create or replace function public.path_series_relink(p_series text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_series is null then return; end if;
  -- erst alle Verbindungen lösen, dann neu setzen (sonst entstehen beim Umordnen kurz Kreise, die die Prüfung ablehnt)
  update public.path_templates t set next_id = null
   where t.series_id = p_series
     and t.next_id is distinct from (select n.id from public.path_templates n where n.series_id = p_series and n.stage_no > t.stage_no order by n.stage_no limit 1);
  update public.path_templates t set next_id = n.nid
    from (select id, lead(id) over (order by stage_no) as nid from public.path_templates where series_id = p_series) n
   where t.id = n.id and t.next_id is distinct from n.nid;
end $$;
revoke all on function public.path_series_relink(text) from public, anon, authenticated;

create or replace function public.path_series_sync()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then perform public.path_series_relink(old.series_id); return old; end if;
  if tg_op = 'UPDATE' and old.series_id is distinct from new.series_id then perform public.path_series_relink(old.series_id); end if;
  perform public.path_series_relink(new.series_id);
  return new;
end $$;
drop trigger if exists path_templates_series_sync_trg on public.path_templates;
create trigger path_templates_series_sync_trg after insert or update of series_id, stage_no or delete on public.path_templates
  for each row execute function public.path_series_sync();

-- Sperre für zentrale Pfade (F133): Zuordnung zu einem großen Pfad und Reihenfolge ändern den Inhalt nicht und bleiben ohne Entsperren möglich
create or replace function public.path_lock_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.owner_account is null and auth.uid() is not null then
      insert into public.content_unlocks (kind, key, until) values ('path', new.id, now() + interval '30 minutes')
        on conflict (kind, key) do update set until = excluded.until;
    end if;
    return new;
  end if;
  if public.lock_bypassed() or pg_trigger_depth() > 1 then return coalesce(new, old); end if;
  if tg_op = 'UPDATE' and (to_jsonb(new) - 'sort' - 'series_id' - 'stage_no') = (to_jsonb(old) - 'sort' - 'series_id' - 'stage_no') then return new; end if;
  if old.owner_account is null and public.path_locked(old.id) then
    raise exception 'Der Pfad ist veröffentlicht und gesperrt. Entsperre ihn zuerst.' using errcode = 'VH003';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

-- Reihenfolge der Etappen setzen (nur Betreiber): p_ids = alle Etappen in der neuen Reihenfolge. Pfade, die schon in der Serie
-- stehen und fehlen, werden herausgenommen (next_id leer). Alles in einer Transaktion.
create or replace function public.set_series_order(p_series text, p_ids text[])
returns void language plpgsql security definer set search_path = public as $$
declare i int; x text;
begin
  if not public.is_operator() then raise exception 'Nur der Betreiber ordnet große Pfade.' using errcode = '42501'; end if;
  if not exists (select 1 from public.path_series where id = p_series) then raise exception 'Den großen Pfad gibt es nicht.' using errcode = '23503'; end if;
  if coalesce(array_length(p_ids, 1), 0) > 20 then raise exception 'Höchstens 20 Etappen.' using errcode = '23514'; end if;
  if (select count(distinct v) from unnest(p_ids) v) <> coalesce(array_length(p_ids, 1), 0) then raise exception 'Eine Etappe steht doppelt in der Liste.' using errcode = '23514'; end if;
  perform set_config('vh.bypass_lock', '1', true);
  for x in select id from public.path_templates where series_id = p_series and not (id = any(coalesce(p_ids, '{}'))) loop
    update public.path_templates set series_id = null, stage_no = null, next_id = null where id = x;
  end loop;
  for i in 1 .. coalesce(array_length(p_ids, 1), 0) loop
    update public.path_templates set series_id = p_series, stage_no = i where id = p_ids[i] and owner_account is null;
    if not found then raise exception 'Den zentralen Pfad % gibt es nicht.', p_ids[i] using errcode = '23503'; end if;
  end loop;
  perform set_config('vh.bypass_lock', '', true);
end $$;
revoke all on function public.set_series_order(text, text[]) from public, anon;
grant execute on function public.set_series_order(text, text[]) to authenticated;

-- Bestand: die vier italienischen Reisepfade werden Etappen von "Italienisch für die Reise" (nur wenn alle vier da sind)
insert into public.path_series (id, title, lang, goal, description, sort)
select 'it-reise', 'Italienisch für die Reise', 'it', 'reise', 'Vom ersten Wort bis zum Gespräch unterwegs, in vier Etappen von A1 bis B2.', 0
 where (select count(*) from public.path_templates where owner_account is null and id in ('it-a1-reise', 'it-a2-reise', 'it-b1-reise', 'it-b2-reise')) = 4
on conflict (id) do nothing;
update public.path_templates t set series_id = 'it-reise', stage_no = v.no
  from (values ('it-a1-reise', 1), ('it-a2-reise', 2), ('it-b1-reise', 3), ('it-b2-reise', 4)) as v(id, no)
 where t.id = v.id and t.owner_account is null and t.series_id is null
   and exists (select 1 from public.path_series where id = 'it-reise');
