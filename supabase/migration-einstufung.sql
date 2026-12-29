-- Einstufungstest (F103). Im Supabase SQL-Editor ausführen (wiederholbar), nach migration-pfad-ketten.sql (ersetzt advance_path() ohne Änderung im Verhalten).
-- Einstufungstest (F103): vor dem ersten Üben herausfinden, bei welchem Pfad einer Kette jemand einsteigt.
-- Der Test läuft in der App (Blöcke je Niveau, nur Wortschatz); die Datenbank bekommt nur die Zahlen je Niveau, rechnet den Vorschlag selbst nach
-- und legt ihn in placements ab. Die App ändert den Pfad nie selbst: Erwachsene entscheiden für sich, bei Kindern die Eltern (decide_placement).
-- placements.status: open (wartet), taken (übernommen), declined (abgelehnt oder ersetzt), same (Test sagt: am Anfang bleiben, nichts zu entscheiden).
-- Ein Test je Pfadstart (eine Zeile je path_id). Ohne diese Migration bietet die App den Test nicht an.

create table if not exists public.placements (
  id                 uuid primary key default gen_random_uuid(),
  profile_id         uuid not null references public.profiles(id) on delete cascade,
  path_id            uuid not null references public.learning_paths(id) on delete cascade,
  base_template      text not null references public.path_templates(id) on delete cascade,
  suggested_template text not null references public.path_templates(id) on delete cascade,
  result             jsonb not null default '{}',
  status             text not null default 'open' check (status in ('open', 'taken', 'declined', 'same')),
  created_at         timestamptz not null default now(),
  handled_at         timestamptz
);
create unique index if not exists placements_one_per_path on public.placements (path_id);
create unique index if not exists placements_one_open on public.placements (profile_id) where status = 'open';
alter table public.placements enable row level security;
drop policy if exists placements_read on public.placements;
create policy placements_read on public.placements for select to authenticated
  using (profile_id = auth.uid() or public.can_manage(profile_id));
-- keine Schreib-Policy: geschrieben wird nur über die Funktionen unten

-- Hilfsfunktion: startet einen Pfad für die Person (der bisherige offene Pfad muss vorher beendet sein) und weist die Sets zu
-- (Kinder immer, Erwachsene nur mit vorhandener Auswahl). Tempo und noch gültiges Zieldatum gehen mit.
create or replace function public.start_path_row(lp public.learning_paths, nt public.path_templates, pr public.profiles, p_today date, p_review text[])
returns uuid language plpgsql security definer set search_path = public as $$
declare newid uuid; tgt date; d text; has_rows boolean;
begin
  tgt := case when lp.target_date >= p_today then lp.target_date else null end;
  insert into public.learning_paths (profile_id, template_id, target_date, tempo, status, started_at, review_templates)
    values (lp.profile_id, nt.id, tgt, lp.tempo, 'active', p_today, coalesce(p_review, '{}')) returning id into newid;
  select exists (select 1 from public.deck_access where user_id = lp.profile_id) into has_rows;
  if pr.role = 'kid' or has_rows then
    for d in select distinct e->>'deck' from jsonb_array_elements(nt.steps) e loop
      if public.deck_visible(d) then
        insert into public.deck_access (user_id, deck_id) values (lp.profile_id, d) on conflict do nothing;
      end if;
    end loop;
  end if;
  return newid;
end $$;
revoke all on function public.start_path_row(public.learning_paths, public.path_templates, public.profiles, date, text[]) from public, anon, authenticated;

-- advance_path nutzt dieselbe Hilfsfunktion (Verhalten unverändert)
create or replace function public.advance_path(p_path uuid, p_today date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare lp public.learning_paths; ot public.path_templates; nt public.path_templates; pr public.profiles;
        today date; lim int; newid uuid; rev text[];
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
  rev := (select coalesce(array_agg(distinct x), '{}') from unnest(lp.review_templates || lp.template_id) x);
  update public.learning_paths set status = 'ended', finished_at = now() where id = lp.id;
  newid := public.start_path_row(lp, nt, pr, today, rev);
  return jsonb_build_object('advanced', true, 'path_id', newid, 'template_id', nt.id, 'title', nt.title);
end $$;
revoke all on function public.advance_path(uuid, date) from public, anon;
grant execute on function public.advance_path(uuid, date) to authenticated;

-- Kette ab einem Pfad: dieser Pfad und alle Folgepfade, die für das Konto sichtbar sind, höchstens 20
create or replace function public.path_chain_ids(p_start text, p_account uuid)
returns text[] language plpgsql stable security definer set search_path = public as $$
declare cur text := p_start; out text[] := '{}'; t public.path_templates; hops int := 0;
begin
  while cur is not null and hops < 20 and not (cur = any(out)) loop
    select * into t from public.path_templates where id = cur;
    exit when not found or not (t.owner_account is null or t.owner_account = p_account);
    out := out || t.id; cur := t.next_id; hops := hops + 1;
  end loop;
  return out;
end $$;
revoke all on function public.path_chain_ids(text, uuid) from public, anon, authenticated;

-- Ergebnis des Tests melden (nur die Person selbst, nur für ihren laufenden Pfad). p_result = { blocks: [{ template, ok, total }] }, höchstens 3 Blöcke
-- zu je höchstens 8 Wörtern. Der Vorschlag wird hier neu berechnet: das Niveau über dem höchsten bestandenen (ab 75 % und mindestens 6 Wörter),
-- höchstens das letzte der Kette; nichts bestanden = am Anfang bleiben (Status same).
-- Ergebnis: { ok: true, status, suggested } oder { ok: false, reason } mit already (für diesen Pfad gab es schon einen Test), plan_limit, not_active, no_chain.
create or replace function public.report_placement(p_path uuid, p_result jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare lp public.learning_paths; pr public.profiles; chain text[]; b jsonb; ix int; top int := -1; n int; sug int; st text; lim int; pid uuid; nb int := 0; ok_n int; tot int;
begin
  select * into lp from public.learning_paths where id = p_path for update;
  if not found or lp.profile_id is distinct from auth.uid() then raise exception 'Das ist nicht dein Pfad.' using errcode = '42501'; end if;
  if lp.status = 'ended' then return jsonb_build_object('ok', false, 'reason', 'not_active'); end if;
  select * into pr from public.profiles where id = lp.profile_id;
  if exists (select 1 from public.placements where path_id = lp.id) then return jsonb_build_object('ok', false, 'reason', 'already'); end if;
  if not coalesce(pr.is_operator, false) then
    lim := public.plan_limit(pr.account_id, 'path_units');
    if lim is not null then return jsonb_build_object('ok', false, 'reason', 'plan_limit'); end if;
  end if;
  chain := public.path_chain_ids(lp.template_id, pr.account_id); n := coalesce(array_length(chain, 1), 0);
  if n < 2 then return jsonb_build_object('ok', false, 'reason', 'no_chain'); end if;
  if p_result is null or jsonb_typeof(p_result->'blocks') <> 'array' or jsonb_array_length(p_result->'blocks') not between 1 and 3 then
    raise exception 'Das Testergebnis ist nicht gültig.' using errcode = '22023';
  end if;
  for b in select * from jsonb_array_elements(p_result->'blocks') loop
    ix := array_position(chain, b->>'template'); ok_n := (b->>'ok')::int; tot := (b->>'total')::int;
    if ix is null or ok_n is null or tot is null or ok_n < 0 or tot > 8 or ok_n > tot then raise exception 'Das Testergebnis ist nicht gültig.' using errcode = '22023'; end if;
    nb := nb + 1;
    if tot >= 6 and ok_n * 4 >= tot * 3 then top := greatest(top, ix - 1); end if;   -- ix ist 1-basiert
  end loop;
  sug := case when top < 0 then 0 else least(top + 1, n - 1) end;   -- 0-basiert
  st := case when sug = 0 then 'same' else 'open' end;
  update public.placements set status = 'declined', handled_at = now() where profile_id = lp.profile_id and status = 'open';
  insert into public.placements (profile_id, path_id, base_template, suggested_template, result, status, handled_at)
    values (lp.profile_id, lp.id, lp.template_id, chain[sug + 1], p_result, st, case when st = 'same' then now() end) returning id into pid;
  return jsonb_build_object('ok', true, 'id', pid, 'status', st, 'suggested', chain[sug + 1]);
end $$;
revoke all on function public.report_placement(uuid, jsonb) from public, anon;
grant execute on function public.report_placement(uuid, jsonb) to authenticated;

-- Vorschlag übernehmen (p_take = true: bisherigen Pfad beenden, vorgeschlagenen Pfad starten) oder ablehnen. Aufruf: Erwachsene für sich selbst,
-- bei Kindern nur die Eltern (im selben Konto). Ergebnis: { ok: true, path_id?, title? } oder { ok: false, reason }: not_open, stale (der Pfad läuft
-- nicht mehr), plan_limit, not_visible.
create or replace function public.decide_placement(p_id uuid, p_take boolean, p_today date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare pl public.placements; lp public.learning_paths; pr public.profiles; nt public.path_templates; ot public.path_templates; today date; lim int; newid uuid; ok boolean;
begin
  select * into pl from public.placements where id = p_id for update;
  if not found then raise exception 'Diesen Vorschlag gibt es nicht.' using errcode = '42501'; end if;
  select * into pr from public.profiles where id = pl.profile_id;
  ok := (pl.profile_id = auth.uid() and pr.role <> 'kid') or (public.is_parent() and public.can_manage(pl.profile_id));
  if not ok then raise exception 'Das darfst du nicht entscheiden.' using errcode = '42501'; end if;
  if pl.status <> 'open' then return jsonb_build_object('ok', false, 'reason', 'not_open'); end if;
  if not coalesce(p_take, false) then
    update public.placements set status = 'declined', handled_at = now() where id = pl.id;
    return jsonb_build_object('ok', true);
  end if;
  select * into lp from public.learning_paths where id = pl.path_id for update;
  if not found or lp.status = 'ended' or lp.template_id <> pl.base_template then
    update public.placements set status = 'declined', handled_at = now() where id = pl.id;
    return jsonb_build_object('ok', false, 'reason', 'stale');
  end if;
  select * into nt from public.path_templates where id = pl.suggested_template;
  select * into ot from public.path_templates where id = lp.template_id;
  if not found or nt.id is null or not (nt.owner_account is null or nt.owner_account = pr.account_id) or nt.lang <> ot.lang then
    return jsonb_build_object('ok', false, 'reason', 'not_visible');
  end if;
  if not coalesce(pr.is_operator, false) then
    lim := public.plan_limit(pr.account_id, 'path_units');
    if lim is not null and lim < jsonb_array_length(nt.steps) then return jsonb_build_object('ok', false, 'reason', 'plan_limit'); end if;
  end if;
  today := least(greatest(coalesce(p_today, current_date), current_date - 1), current_date + 1);
  update public.learning_paths set status = 'ended' where id = lp.id;
  newid := public.start_path_row(lp, nt, pr, today, lp.review_templates);
  update public.placements set status = 'taken', handled_at = now() where id = pl.id;
  return jsonb_build_object('ok', true, 'path_id', newid, 'title', nt.title);
end $$;
revoke all on function public.decide_placement(uuid, boolean, date) from public, anon;
grant execute on function public.decide_placement(uuid, boolean, date) to authenticated;
