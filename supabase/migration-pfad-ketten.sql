-- Aufbauende Lernpfade ("Danach weiter mit"). Im Supabase SQL-Editor ausführen (wiederholbar), nach migration-eigene-pfade.sql
-- (ersetzt dessen Trigger-Funktion path_templates_guard(), also auch nach migration-pfad-gewichtung.sql und migration-unit-themen.sql in Ordnung).
-- path_templates.next_id = der Pfad, der nach dem letzten Schritt von selbst startet (leer = nichts passiert, wie bisher).
-- learning_paths.review_templates = Pfade, die die Person schon geschafft hat; ihre Units bleiben in der Wiederholung.
-- advance_path(): beendet den geschafften Pfad und startet den nächsten (Kinder dürfen learning_paths nicht schreiben, daher eine Funktion).
-- Bestehende Pfade und laufende Lernende ändern sich nicht, solange bei keiner Vorlage "Danach weiter mit" gesetzt ist.

alter table public.path_templates add column if not exists next_id text references public.path_templates(id) on delete set null;
alter table public.path_templates drop constraint if exists path_templates_next_check;
alter table public.path_templates add constraint path_templates_next_check check (next_id is null or next_id <> id);

alter table public.learning_paths add column if not exists finished_at timestamptz;
alter table public.learning_paths add column if not exists review_templates text[] not null default '{}';

-- Prüfung beim Speichern wie bisher (Form der Schritte, eigene Pfade, Id-Präfix, höchstens 20) plus für "Danach weiter mit":
-- gleiche Sprache, zentrale Pfade zeigen nur auf zentrale, eigene auf zentrale oder auf Pfade derselben Familie, kein Kreis.
create or replace function public.path_templates_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare s jsonb; seen text[] := '{}'; k text; prefix text; nx public.path_templates; cur text; hops int := 0;
begin
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id then raise exception 'Die Id eines Pfads ändert sich nicht.' using errcode = '42501'; end if;
    if new.owner_account is distinct from old.owner_account then raise exception 'Der Eigentümer eines Pfads ändert sich nicht.' using errcode = '42501'; end if;
    -- Löscht jemand den Folgepfad, setzt die Datenbank next_id auf leer; das braucht keine weitere Prüfung
    if pg_trigger_depth() > 1 and new.next_id is null and old.next_id is not null then return new; end if;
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
  if new.next_id is not null then
    select * into nx from public.path_templates where id = new.next_id;
    if not found then raise exception 'Der Folgepfad % gibt es nicht.', new.next_id using errcode = '23503'; end if;
    if nx.lang <> new.lang then raise exception 'Der Folgepfad muss dieselbe Sprache haben.' using errcode = '23514'; end if;
    if new.owner_account is null and nx.owner_account is not null then
      raise exception 'Ein zentraler Pfad kann nur auf einen zentralen Pfad folgen.' using errcode = '23514';
    end if;
    if nx.owner_account is not null and nx.owner_account is distinct from new.owner_account then
      raise exception 'Der Folgepfad gehört einer anderen Familie.' using errcode = '42501';
    end if;
    -- Kreis: folgt man den Folgepfaden, darf man nicht wieder bei diesem Pfad ankommen
    cur := new.next_id;
    while cur is not null and hops < 60 loop
      if cur = new.id then raise exception 'Die Pfade dürfen keinen Kreis bilden.' using errcode = '23514'; end if;
      select next_id into cur from public.path_templates where id = cur;
      hops := hops + 1;
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists path_templates_guard_trg on public.path_templates;
create trigger path_templates_guard_trg before insert or update on public.path_templates
  for each row execute function public.path_templates_guard();

-- Den geschafften Pfad beenden und den Folgepfad starten. Aufruf: die Person selbst oder ihre Eltern (im selben Konto).
-- Ergebnis: { advanced: true, path_id, template_id, title } oder { advanced: false, reason } mit
--   not_active (pausiert oder schon beendet), no_next, not_visible (Folgepfad für dieses Konto nicht sichtbar), other_language,
--   already_done (Kreis in den Daten), plan_limit (der Tarif schaltet nicht alle Schritte frei, der Pfad kann nicht geschafft sein).
-- Ob alle Units wirklich geschafft sind, meldet die App (der Lernstand liegt mit Absicht auf dem Gerät); die Funktion verhindert nur
-- Fremdzugriff, fremde Pfade und den Sprung über die Grenze des Tarifs. Tempo und Zieldatum gehen mit (das Datum nur, solange es nicht vorbei ist).
create or replace function public.advance_path(p_path uuid, p_today date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare lp public.learning_paths; ot public.path_templates; nt public.path_templates; pr public.profiles;
        today date; lim int; newid uuid; tgt date; rev text[]; d text; has_rows boolean;
begin
  select * into lp from public.learning_paths where id = p_path for update;
  if not found then raise exception 'Diesen Pfad gibt es nicht.' using errcode = '42501'; end if;
  if lp.profile_id is distinct from auth.uid() and not public.can_manage(lp.profile_id) then
    raise exception 'Das ist nicht dein Pfad.' using errcode = '42501';
  end if;
  if lp.status <> 'active' then return jsonb_build_object('advanced', false, 'reason', 'not_active'); end if;
  select * into ot from public.path_templates where id = lp.template_id;
  if not found or ot.next_id is null then return jsonb_build_object('advanced', false, 'reason', 'no_next'); end if;
  select * into pr from public.profiles where id = lp.profile_id;
  select * into nt from public.path_templates where id = ot.next_id;
  if not found or not (nt.owner_account is null or nt.owner_account = pr.account_id) then
    return jsonb_build_object('advanced', false, 'reason', 'not_visible');
  end if;
  if nt.lang <> ot.lang then return jsonb_build_object('advanced', false, 'reason', 'other_language'); end if;
  if nt.id = ot.id or nt.id = any(lp.review_templates) then return jsonb_build_object('advanced', false, 'reason', 'already_done'); end if;
  -- Tarif: schaltet er weniger Units frei, als der Pfad hat, kann der Pfad nicht geschafft sein (Betreiber ohne Grenze)
  if not coalesce(pr.is_operator, false) then
    lim := public.plan_limit(pr.account_id, 'path_units');
    if lim is not null and lim < jsonb_array_length(ot.steps) then return jsonb_build_object('advanced', false, 'reason', 'plan_limit'); end if;
  end if;
  today := least(greatest(coalesce(p_today, current_date), current_date - 1), current_date + 1);
  tgt := case when lp.target_date >= today then lp.target_date else null end;
  rev := (select coalesce(array_agg(distinct x), '{}') from unnest(lp.review_templates || lp.template_id) x);
  update public.learning_paths set status = 'ended', finished_at = now() where id = lp.id;
  insert into public.learning_paths (profile_id, template_id, target_date, tempo, status, started_at, review_templates)
    values (lp.profile_id, nt.id, tgt, lp.tempo, 'active', today, rev) returning id into newid;
  -- Die Sets des neuen Pfads zuweisen (wie beim Start durch die Eltern: Kinder immer, Erwachsene nur mit vorhandener Auswahl)
  select exists (select 1 from public.deck_access where user_id = lp.profile_id) into has_rows;
  if pr.role = 'kid' or has_rows then
    for d in select distinct e->>'deck' from jsonb_array_elements(nt.steps) e loop
      if public.deck_visible(d) then
        insert into public.deck_access (user_id, deck_id) values (lp.profile_id, d) on conflict do nothing;
      end if;
    end loop;
  end if;
  return jsonb_build_object('advanced', true, 'path_id', newid, 'template_id', nt.id, 'title', nt.title);
end $$;
revoke all on function public.advance_path(uuid, date) from public, anon;
grant execute on function public.advance_path(uuid, date) to authenticated;
