-- F106: Lesen, Hören und Schreiben je Lernpfad gewichten. Im Supabase SQL-Editor ausführen (wiederholbar), nach migration-eigene-pfade.sql.
-- path_templates.focus = {"lesen":0-2,"hoeren":0-2,"schreiben":0-2} (0 aus, 1 normal, 2 viel); leer (null) = überall normal, also wie bisher.
-- path_done kennt zusätzlich die zweite Runde ("dictate2", "puzzle2") für "viel".

create or replace function public.path_focus_ok(f jsonb) returns boolean
language sql immutable as $$
  select f is null or (
    jsonb_typeof(f) = 'object'
    and (select count(*) from jsonb_object_keys(f)) = 3
    and f ?& array['lesen','hoeren','schreiben']
    and jsonb_typeof(f->'lesen') = 'number' and jsonb_typeof(f->'hoeren') = 'number' and jsonb_typeof(f->'schreiben') = 'number'
    and (f->>'lesen') in ('0','1','2') and (f->>'hoeren') in ('0','1','2') and (f->>'schreiben') in ('0','1','2')
  )
$$;

alter table public.path_templates add column if not exists focus jsonb;
alter table public.path_templates drop constraint if exists path_templates_focus_check;
alter table public.path_templates add constraint path_templates_focus_check check (public.path_focus_ok(focus));

alter table public.path_done drop constraint if exists path_done_kind_check;
alter table public.path_done add constraint path_done_kind_check check (kind in ('dictate','puzzle','dictate2','puzzle2'));
