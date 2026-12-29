-- F146a: Antwortverlauf (nach migration-konten.sql und migration-datenschutz.sql). Wiederholbar.
-- Eine Zeile je gewerteter Antwort, damit sich später Muster je Person erkennen lassen (Abstände, Übungsarten, Tageszeit, Verwechslungen).
-- Nicht gespeichert wird der getippte Text, nur die grobe Fehlerart (err) und, wenn die Eingabe genau ein anderes Wort der Sammlung war, dessen Id.
-- Zweck, Dauer und Rechte siehe datenschutz.html. Aufbewahrung 12 Monate (purge_answer_log), mit dem Konto gelöscht (on delete cascade).
-- Das Protokoll läuft nur, wenn (1) profiles.log_answers an ist und (2) ein Elternteil des Kontos die Datenschutz-Version ab 2026-12-29
-- bestätigt hat (profiles.consent_version; neue Konten stimmen der aktuellen Version ohnehin zu). Sonst werden Zeilen still verworfen.
-- Die App läuft auch ohne diese Migration (Fehler 42P01/42883/PGRST202: es wird nichts protokolliert).

alter table public.profiles add column if not exists log_answers boolean not null default true;

create table if not exists public.answer_log (
  id          uuid primary key,                                         -- vom Gerät erzeugt: doppeltes Hochladen ist harmlos
  user_id     uuid not null references public.profiles(id) on delete cascade,
  word_id     text not null check (char_length(word_id) <= 120),        -- ohne Fremdschlüssel: Wort-Löschungen kosten nichts
  dir         text not null check (dir in ('recognize','recall','dictate','puzzle')),
  kind        text not null check (kind ~ '^[a-z]{2,12}$'),             -- Übungsart (due, new, free, hard, dictate, puzzle, check, ahead, ...)
  res         text not null check (res in ('ok','near','no')),
  err         smallint not null default 0 check (err between 0 and 4), -- 0 keine, 1 weiß nicht/leer, 2 Tippfehler, 3 falsch, 4 richtiges Wort, falsche Form
  given_id    text check (given_id is null or char_length(given_id) <= 120),
  box_before  smallint check (box_before between 0 and 6),
  box_after   smallint check (box_after between 0 and 6),
  gap_days    smallint check (gap_days is null or gap_days between 0 and 3700),
  late_days   smallint check (late_days is null or late_days between -3700 and 3700),
  rep         smallint not null default 0 check (rep between 0 and 2),
  ms          smallint check (ms is null or ms between 0 and 600),      -- Zehntelsekunden, bei 60 s gekappt
  sess        integer not null,
  pos         smallint not null default 0 check (pos between 0 and 1000),
  tz          smallint not null default 0 check (tz between -840 and 840),
  answered_at timestamptz not null
);
create index if not exists answer_log_user_time_idx on public.answer_log (user_id, answered_at);
create index if not exists answer_log_user_word_idx on public.answer_log (user_id, word_id, answered_at);
alter table public.answer_log enable row level security;

-- Wer darf für diese Person protokollieren? Schalter an und ein Elternteil des Kontos hat die neue Datenschutz-Version bestätigt.
create or replace function public.answer_log_allowed(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select pr.log_answers from public.profiles pr where pr.id = p_user), false)
     and exists (
       select 1 from public.profiles me
         join public.profiles par on par.account_id = me.account_id and par.role = 'parent'
        where me.id = p_user and par.consent_version is not null and par.consent_version >= '2026-12-29');
$$;

-- Eigene Zeilen lesen die Person selbst und die Eltern des Kontos (für Export und spätere Elternansicht). Der Betreiber sieht nichts.
-- Schreiben: nur die eigenen Zeilen, andere Wege gibt es nicht (kein Update, kein Löschen im Browser).
drop policy if exists answer_log_read on public.answer_log;
create policy answer_log_read on public.answer_log for select to authenticated
  using (user_id = auth.uid() or public.can_manage(user_id));
drop policy if exists answer_log_insert on public.answer_log;
create policy answer_log_insert on public.answer_log for insert to authenticated
  with check (user_id = auth.uid());
revoke all on public.answer_log from anon;
revoke update, delete, truncate on public.answer_log from authenticated;
grant select, insert on public.answer_log to authenticated;

-- Schutz wie bei F28: nie ein Fehler (sonst bliebe die Warteschlange im Gerät hängen), unpassende Zeilen werden still übersprungen.
create or replace function public.answer_log_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare tag date; n int;
begin
  if auth.uid() is null then return new; end if;   -- SQL-Editor, service_role
  if not public.answer_log_allowed(new.user_id) then return null; end if;
  if new.answered_at < now() - interval '60 days' or new.answered_at > now() + interval '1 day' then return null; end if;
  tag := (new.answered_at at time zone 'UTC')::date;
  select count(*) into n from public.answer_log
   where user_id = new.user_id and answered_at >= tag::timestamptz - interval '1 day' and answered_at < tag::timestamptz + interval '2 days';
  if n >= 6000 then return null; end if;   -- höchstens grob 2000 je Tag (3 Tage Fenster wegen Zeitzonen), erfundene Massen werden gekappt
  return new;
end;
$$;
drop trigger if exists answer_log_guard_trg on public.answer_log;
create trigger answer_log_guard_trg before insert on public.answer_log
  for each row execute function public.answer_log_guard();

-- Darf mein Gerät protokollieren? (Die App fragt das beim Laden und merkt es sich.)
create or replace function public.my_answer_log()
returns boolean language sql stable security definer set search_path = public as $$
  select public.answer_log_allowed(auth.uid());
$$;

-- Eltern bestätigen die neue Datenschutz-Version (für bestehende Konten; Datum im Format JJJJ-MM-TT, nicht in der Zukunft).
create or replace function public.confirm_privacy(p_version text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_parent() then raise exception 'Nur Eltern können die Datenschutzerklärung bestätigen.' using errcode = '42501'; end if;
  if p_version !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or p_version > to_char(current_date + 1, 'YYYY-MM-DD') then
    raise exception 'Ungültige Version.' using errcode = '22023';
  end if;
  update public.profiles set consent_version = p_version, consent_at = now()
   where id = auth.uid() and (consent_version is null or consent_version < p_version);
end;
$$;

-- Schalter je Person (Eltern des Kontos). Aus = es wird nichts mehr protokolliert; bereits Gespeichertes bleibt bis zum Löschen (delete_answer_log).
create or replace function public.set_log_answers(p_person uuid, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_manage(p_person) then raise exception 'Keine Berechtigung.' using errcode = '42501'; end if;
  update public.profiles set log_answers = coalesce(p_on, true) where id = p_person;
end;
$$;

create or replace function public.delete_answer_log(p_person uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.can_manage(p_person) then raise exception 'Keine Berechtigung.' using errcode = '42501'; end if;
  delete from public.answer_log where user_id = p_person;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Aufbewahrung 12 Monate. Aufruf täglich durch die Function konten-aufraeumen (service_role).
create or replace function public.purge_answer_log()
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  delete from public.answer_log where answered_at < now() - interval '12 months';
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.answer_log_allowed(uuid), public.my_answer_log(), public.confirm_privacy(text),
  public.set_log_answers(uuid, boolean), public.delete_answer_log(uuid), public.purge_answer_log() from public, anon;
grant execute on function public.my_answer_log(), public.confirm_privacy(text),
  public.set_log_answers(uuid, boolean), public.delete_answer_log(uuid) to authenticated;
grant execute on function public.purge_answer_log() to service_role;
