-- Zentrale Lernpfade im Betreiber-Bereich. Im Supabase SQL-Editor ausführen (wiederholbar). Nach migration-eigene-pfade.sql.
-- path_usage(): wie viele Personen und Familien einen Pfad gerade nutzen (aktiv oder pausiert). Nur Zahlen, keine Namen und kein Lernstand.
-- Gedacht für den Betreiber: Er sieht damit vor dem Löschen oder Ändern eines zentralen Pfads, wen es trifft.

create or replace function public.path_usage()
returns table (template_id text, persons int, families int)
language sql stable security definer set search_path = public as $$
  select l.template_id, count(*)::int, count(distinct p.account_id)::int
  from public.learning_paths l join public.profiles p on p.id = l.profile_id
  where l.status <> 'ended' and public.is_operator()
  group by l.template_id;
$$;
revoke all on function public.path_usage() from public, anon;
grant execute on function public.path_usage() to authenticated;
