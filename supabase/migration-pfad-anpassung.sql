-- F123: Lernpfad passt sich an (Erkennung aus den ersten Antworten, Sprungtest, Units überspringen). Im Supabase SQL-Editor ausführen
-- (wiederholbar), nach migration-pfad-rueckmeldung.sql (F122). Die App schlägt nur vor: die Eltern (bei Erwachsenen sie selbst) entscheiden.
--  progress.first_ok: war die erste gewertete Antwort auf dieses Wort in dieser Richtung richtig (1) oder nicht (0)? Leer = unbekannt.
--    Nur neue Antworten werden gezählt; alte Zeilen bleiben leer (kein Nachtragen, sonst wären Wörter ohne Fehler überrepräsentiert).
--  learning_paths.feedback_source / feedback_info: woher die Meldung kommt ('person' = Knopf, 'auto' = die App hat zu viele Fehler bemerkt,
--    'test' = Sprungtest bestanden) und ein paar Zahlen dazu. learning_paths.skipped: übersprungene Units [{deck, unit}].
--  report_path_signal(): wie set_path_feedback, aber für 'auto' (nur 'hard') und 'test' (nur 'easy'); dieselbe Ruhezeit (7 Tage nach einer Entscheidung).
-- Bestehende Pfade ändern sich nicht: ohne neue Antworten gibt es kein Signal, und jede Meldung bleibt ein Vorschlag.

alter table public.progress add column if not exists first_ok smallint;
alter table public.progress drop constraint if exists progress_first_ok_check;
alter table public.progress add constraint progress_first_ok_check check (first_ok is null or first_ok in (0, 1));

alter table public.learning_paths add column if not exists feedback_source text;
alter table public.learning_paths add column if not exists feedback_info jsonb;
alter table public.learning_paths add column if not exists skipped jsonb not null default '[]';

create or replace function public.path_skipped_ok(s jsonb) returns boolean
language sql immutable as $$
  select jsonb_typeof(s) = 'array' and jsonb_array_length(s) <= 30
    and not exists (
      select 1 from jsonb_array_elements(s) e
      where jsonb_typeof(e) <> 'object' or jsonb_typeof(e->'deck') is distinct from 'string' or jsonb_typeof(e->'unit') is distinct from 'string'
         or char_length(e->>'deck') > 100 or char_length(e->>'unit') > 100)
$$;
alter table public.learning_paths drop constraint if exists learning_paths_skipped_check;
alter table public.learning_paths add constraint learning_paths_skipped_check check (public.path_skipped_ok(skipped));
alter table public.learning_paths drop constraint if exists learning_paths_feedback_source_check;
alter table public.learning_paths add constraint learning_paths_feedback_source_check
  check (feedback_source is null or feedback_source in ('person', 'auto', 'test'));
alter table public.learning_paths drop constraint if exists learning_paths_feedback_info_check;
alter table public.learning_paths add constraint learning_paths_feedback_info_check
  check (feedback_info is null or (jsonb_typeof(feedback_info) = 'object' and length(feedback_info::text) <= 1500));

-- F122-Funktion mit demselben Aufruf, merkt zusätzlich die Quelle 'person'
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
  update public.learning_paths set feedback = p_feedback, feedback_at = now(), feedback_source = 'person', feedback_info = null where id = lp.id;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.set_path_feedback(uuid, text) from public, anon;
grant execute on function public.set_path_feedback(uuid, text) to authenticated;

-- Meldung der App: p_source 'auto' mit 'hard' (zu viele Fehler bei neuen Wörtern) oder 'test' mit 'easy' (Sprungtest bestanden);
-- p_info = ein paar Zahlen (Quote, Gewicht, Unit, Testergebnis, getestete Units), höchstens 1500 Zeichen.
-- Ergebnis wie bei set_path_feedback: { ok: true } oder { ok: false, reason: pending | cooldown | not_active | paused }.
create or replace function public.report_path_signal(p_path uuid, p_feedback text, p_source text, p_info jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare lp public.learning_paths;
begin
  if not ((p_source = 'auto' and p_feedback = 'hard') or (p_source = 'test' and p_feedback = 'easy')) then
    raise exception 'Das ist keine gültige Meldung.' using errcode = '22023';
  end if;
  if p_info is not null and (jsonb_typeof(p_info) <> 'object' or length(p_info::text) > 1500) then
    raise exception 'Die Angaben zur Meldung sind ungültig.' using errcode = '22023';
  end if;
  select * into lp from public.learning_paths where id = p_path for update;
  if not found then raise exception 'Diesen Pfad gibt es nicht.' using errcode = '42501'; end if;
  if lp.profile_id is distinct from auth.uid() and not public.can_manage(lp.profile_id) then
    raise exception 'Das ist nicht dein Pfad.' using errcode = '42501';
  end if;
  if lp.status = 'ended' then return jsonb_build_object('ok', false, 'reason', 'not_active'); end if;
  if lp.status = 'paused' then return jsonb_build_object('ok', false, 'reason', 'paused'); end if;
  if lp.feedback is not null then return jsonb_build_object('ok', false, 'reason', 'pending'); end if;
  if lp.feedback_handled_at is not null and lp.feedback_handled_at > now() - interval '7 days' then
    return jsonb_build_object('ok', false, 'reason', 'cooldown');
  end if;
  update public.learning_paths set feedback = p_feedback, feedback_at = now(), feedback_source = p_source, feedback_info = p_info where id = lp.id;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.report_path_signal(uuid, text, text, jsonb) from public, anon;
grant execute on function public.report_path_signal(uuid, text, text, jsonb) to authenticated;
