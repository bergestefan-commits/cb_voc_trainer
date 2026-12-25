-- F122: „Zu leicht / zu schwer“ im Lernpfad. Im Supabase SQL-Editor ausführen (wiederholbar), nach migration-lernpfad.sql (am besten nach migration-pfad-ketten.sql).
-- learning_paths.feedback = was die Person gemeldet hat ('easy' = zu leicht, 'hard' = zu schwer), solange die Eltern noch nicht entschieden haben;
-- feedback_at = wann; feedback_handled_at = wann zuletzt darüber entschieden wurde (übernommen oder abgelehnt). Danach ist 7 Tage Ruhe,
-- damit Vorschläge nicht ständig wiederkommen. Kinder dürfen learning_paths nicht schreiben, deshalb meldet set_path_feedback().
-- Es ändert sich nichts am Pfad selbst: die Eltern (bei Erwachsenen sie selbst) entscheiden auf der Seite „Lernende“.

alter table public.learning_paths add column if not exists feedback text;
alter table public.learning_paths add column if not exists feedback_at timestamptz;
alter table public.learning_paths add column if not exists feedback_handled_at timestamptz;
alter table public.learning_paths drop constraint if exists learning_paths_feedback_check;
alter table public.learning_paths add constraint learning_paths_feedback_check check (feedback is null or feedback in ('easy', 'hard'));

-- Ergebnis: { ok: true } oder { ok: false, reason } mit pending (es wartet schon eine Meldung), cooldown (die letzte Entscheidung ist
-- weniger als 7 Tage her), not_active (Pfad beendet). Aufruf: die Person selbst oder ihre Eltern (im selben Konto).
create or replace function public.set_path_feedback(p_path uuid, p_feedback text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare lp public.learning_paths;
begin
  if p_feedback is null or p_feedback not in ('easy', 'hard') then raise exception 'Das ist keine gültige Rückmeldung.' using errcode = '22023'; end if;
  select * into lp from public.learning_paths where id = p_path for update;
  if not found then raise exception 'Diesen Pfad gibt es nicht.' using errcode = '42501'; end if;
  if lp.profile_id is distinct from auth.uid() and not public.can_manage(lp.profile_id) then
    raise exception 'Das ist nicht dein Pfad.' using errcode = '42501';
  end if;
  if lp.status = 'ended' then return jsonb_build_object('ok', false, 'reason', 'not_active'); end if;
  if lp.feedback is not null then return jsonb_build_object('ok', false, 'reason', 'pending'); end if;
  if lp.feedback_handled_at is not null and lp.feedback_handled_at > now() - interval '7 days' then
    return jsonb_build_object('ok', false, 'reason', 'cooldown');
  end if;
  update public.learning_paths set feedback = p_feedback, feedback_at = now() where id = lp.id;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.set_path_feedback(uuid, text) from public, anon;
grant execute on function public.set_path_feedback(uuid, text) to authenticated;
