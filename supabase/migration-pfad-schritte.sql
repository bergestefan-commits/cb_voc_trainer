-- F87c: Hör-Diktat und Satz-Puzzle als feste Schritte im Lernpfad. Im Supabase SQL-Editor ausführen (wiederholbar).
-- Nach migration-lernpfad.sql. path_done merkt, welche Übungsschritte einer Unit ein Pfad schon hinter sich hat (beide ändern
-- keine Stufen, der Stand lässt sich also nicht aus progress ableiten). Ein neuer Pfad beginnt ohne erledigte Schritte.

create table if not exists public.path_done (
  path_id uuid not null references public.learning_paths(id) on delete cascade,
  deck_id text not null,
  unit    text not null check (char_length(unit) between 1 and 40),
  kind    text not null check (kind in ('dictate','puzzle')),
  done_at timestamptz not null default now(),
  primary key (path_id, deck_id, unit, kind)
);
alter table public.path_done enable row level security;
drop policy if exists path_done_read  on public.path_done;
drop policy if exists path_done_write on public.path_done;
-- lesen: die Person selbst und ihre Eltern; schreiben: nur die Person selbst (Kind oder Erwachsene) für ihren eigenen Pfad
create policy path_done_read on public.path_done for select to authenticated
  using (exists (select 1 from public.learning_paths p where p.id = path_id and (p.profile_id = auth.uid() or public.can_manage(p.profile_id))));
create policy path_done_write on public.path_done for all to authenticated
  using (exists (select 1 from public.learning_paths p where p.id = path_id and p.profile_id = auth.uid()))
  with check (exists (select 1 from public.learning_paths p where p.id = path_id and p.profile_id = auth.uid()));
