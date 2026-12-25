-- F133 Inhalte sicher ändern (Stufe 1 Sicherheitsnetz, Stufe 2 Sperre). Im Supabase SQL-Editor ausführen (wiederholbar).
-- Nach migration-pfad-anpassung.sql (und allen älteren). Ersetzt rename_unit() (neu: zieht Pfade und Pfad-Stand mit) und die Leserichtlinie von vocab.
--
-- Stufe 1:
--  * vocab.archived_at: archivierte Wörter sehen nur noch die Bearbeitenden (Archiv-Liste), Kinder und Pfade nicht. Der Lernstand bleibt.
--  * Ein Wort mit Lernstand lässt sich nur löschen, wenn es vorher archiviert wurde (Trigger vocab_delete_guard). Wörter ohne Lernstand
--    (frisch importiert, Import-Rücknahme) und Löschen ohne angemeldete Person (Konto löschen, SQL-Editor) gehen wie bisher.
--  * content_log: Änderungsprotokoll mit altem und neuem Wert für vocab, deck_units, decks und path_templates (Trigger, nur Anhang,
--    Aufräumen nach 12 Monaten). undo_content_tx() nimmt eine Änderung (alle Zeilen einer Transaktion) zurück, wenn die Zeilen seitdem
--    nicht erneut geändert wurden. Ein Umbenennen einer Unit nimmt man durch Zurückbenennen zurück.
--  * content_impact(): wie viele Personen und Familien Lernstand auf den Wörtern haben (nur Zahlen).
--  * move_words(): Wörter in ein anderes Set oder eine andere Unit verschieben (F131). Wort-Ids und Lernstand bleiben.
--  * rename_unit(): zieht path_templates.steps, path_done und learning_paths.skipped mit (bisher zeigten sie danach ins Leere).
-- Stufe 2:
--  * Gesperrt sind Starter-Sets, Premium-Sets, für alle freigegebene Sets des Betreibers (deck_locked) und zentrale Lernpfade (path_locked).
--    Änderungen daran (Wörter, Units, Pfad bearbeiten oder löschen) lehnt die Datenbank ab, bis der Betreiber mit unlock_content() für
--    30 Minuten entsperrt. Neue zentrale Pfade und neu angelegte gesperrte Sets sind 30 Minuten entsperrt. Private Sets (auch die der Familie des Betreibers) und Sets von
--    Eltern, die für alle freigegeben sind, bleiben frei änderbar. Ohne angemeldete Person (SQL-Editor, service_role) gilt die Sperre nicht.
-- Bestehende Daten ändern sich nicht.

alter table public.vocab add column if not exists archived_at timestamptz;
create index if not exists vocab_archived_idx on public.vocab (deck) where archived_at is not null;

-- ---------- Sperre ----------
create table if not exists public.content_unlocks (
  kind  text not null check (kind in ('deck', 'path')),
  key   text not null,
  until timestamptz not null,
  primary key (kind, key)
);
alter table public.content_unlocks enable row level security;
drop policy if exists content_unlocks_read on public.content_unlocks;
create policy content_unlocks_read on public.content_unlocks for select to authenticated using (public.is_operator());

create or replace function public.deck_locked(p_deck text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select (d.starter or d.visibility = 'premium'
            or (d.visibility = 'shared' and exists (select 1 from public.profiles p where p.account_id = d.owner_account and p.is_operator)))
       and not exists (select 1 from public.content_unlocks u where u.kind = 'deck' and u.key = d.id and u.until > now())
    from public.decks d where d.id = p_deck), false);
$$;
create or replace function public.path_locked(p_id text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select not exists (select 1 from public.content_unlocks u where u.kind = 'path' and u.key = t.id and u.until > now())
    from public.path_templates t where t.id = p_id and t.owner_account is null), false);
$$;
revoke all on function public.deck_locked(text), public.path_locked(text) from public, anon;
grant execute on function public.deck_locked(text), public.path_locked(text) to authenticated;

create or replace function public.lock_bypassed() returns boolean
language sql stable as $$ select auth.uid() is null or coalesce(current_setting('vh.bypass_lock', true), '') = '1' $$;

create or replace function public.vocab_lock_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.lock_bypassed() then return coalesce(new, old); end if;
  if tg_op in ('UPDATE', 'DELETE') and public.deck_locked(old.deck) then
    raise exception 'Das Set ist veröffentlicht und gesperrt. Der Betreiber entsperrt es zuerst (Seite Vokabeln).' using errcode = 'VH003';
  end if;
  if tg_op in ('INSERT', 'UPDATE') and public.deck_locked(new.deck) then
    raise exception 'Das Set ist veröffentlicht und gesperrt. Der Betreiber entsperrt es zuerst (Seite Vokabeln).' using errcode = 'VH003';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists vocab_lock_guard_trg on public.vocab;
create trigger vocab_lock_guard_trg before insert or update or delete on public.vocab
  for each row execute function public.vocab_lock_guard();

create or replace function public.deck_units_lock_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.lock_bypassed() then return coalesce(new, old); end if;
  if tg_op in ('UPDATE', 'DELETE') and public.deck_locked(old.deck_id) then
    raise exception 'Das Set ist veröffentlicht und gesperrt. Der Betreiber entsperrt es zuerst (Seite Vokabeln).' using errcode = 'VH003';
  end if;
  if tg_op in ('INSERT', 'UPDATE') and public.deck_locked(new.deck_id) then
    raise exception 'Das Set ist veröffentlicht und gesperrt. Der Betreiber entsperrt es zuerst (Seite Vokabeln).' using errcode = 'VH003';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
do $$ begin
  if to_regclass('public.deck_units') is not null then
    drop trigger if exists deck_units_lock_guard_trg on public.deck_units;
    create trigger deck_units_lock_guard_trg before insert or update or delete on public.deck_units
      for each row execute function public.deck_units_lock_guard();
  end if;
end $$;

-- Ein neu angelegtes Set, das gleich gesperrt wäre (z. B. Premium), ist 30 Minuten entsperrt, damit man die Wörter eintragen kann.
create or replace function public.deck_insert_unlock()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and public.deck_locked(new.id) then
    insert into public.content_unlocks (kind, key, until) values ('deck', new.id, now() + interval '30 minutes')
      on conflict (kind, key) do update set until = excluded.until;
  end if;
  return new;
end $$;
drop trigger if exists decks_insert_unlock_trg on public.decks;
create trigger decks_insert_unlock_trg after insert on public.decks
  for each row execute function public.deck_insert_unlock();

-- Zentrale Pfade: Ändern und Löschen nur entsperrt. Tiefere Trigger (z. B. next_id auf leer, wenn der Folgepfad gelöscht wird) zählen nicht.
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
  -- Nur die Reihenfolge in der Liste (sort) ändern ist erlaubt, das verändert den Inhalt nicht
  if tg_op = 'UPDATE' and (to_jsonb(new) - 'sort') = (to_jsonb(old) - 'sort') then return new; end if;
  if old.owner_account is null and public.path_locked(old.id) then
    raise exception 'Der Pfad ist veröffentlicht und gesperrt. Entsperre ihn zuerst.' using errcode = 'VH003';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists path_templates_lock_trg on public.path_templates;
create trigger path_templates_lock_trg before insert or update or delete on public.path_templates
  for each row execute function public.path_lock_guard();

create or replace function public.content_locks()
returns table (kind text, id text, locked boolean, until timestamptz)
language sql stable security definer set search_path = public as $$
  select 'deck'::text, d.id, public.deck_locked(d.id), (select u.until from public.content_unlocks u where u.kind = 'deck' and u.key = d.id and u.until > now())
    from public.decks d
   where public.is_operator()
     and (d.starter or d.visibility = 'premium'
          or (d.visibility = 'shared' and exists (select 1 from public.profiles p where p.account_id = d.owner_account and p.is_operator)))
  union all
  select 'path'::text, t.id, public.path_locked(t.id), (select u.until from public.content_unlocks u where u.kind = 'path' and u.key = t.id and u.until > now())
    from public.path_templates t where public.is_operator() and t.owner_account is null;
$$;
revoke all on function public.content_locks() from public, anon;
grant execute on function public.content_locks() to authenticated;

create or replace function public.unlock_content(p_kind text, p_key text, p_minutes int default 30)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare u timestamptz;
begin
  if not public.is_operator() then raise exception 'Das darf nur der Betreiber.' using errcode = '42501'; end if;
  if p_kind not in ('deck', 'path') then raise exception 'Unbekannte Art.' using errcode = '22023'; end if;
  if p_kind = 'deck' and not exists (select 1 from public.decks where id = p_key) then raise exception 'Das Set gibt es nicht.' using errcode = '22023'; end if;
  if p_kind = 'path' and not exists (select 1 from public.path_templates where id = p_key) then raise exception 'Den Pfad gibt es nicht.' using errcode = '22023'; end if;
  u := now() + make_interval(mins => greatest(1, least(coalesce(p_minutes, 30), 120)));
  insert into public.content_unlocks (kind, key, until) values (p_kind, p_key, u)
    on conflict (kind, key) do update set until = excluded.until;
  return u;
end $$;
create or replace function public.lock_content(p_kind text, p_key text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_operator() then raise exception 'Das darf nur der Betreiber.' using errcode = '42501'; end if;
  delete from public.content_unlocks where kind = p_kind and key = p_key;
end $$;
revoke all on function public.unlock_content(text, text, int), public.lock_content(text, text) from public, anon;
grant execute on function public.unlock_content(text, text, int), public.lock_content(text, text) to authenticated;

-- ---------- Archiv ----------
drop policy if exists "vocab_read" on public.vocab;
create policy "vocab_read" on public.vocab for select to authenticated
  using ((archived_at is null and (public.can_see_deck(deck) or public.can_review_deck(deck))) or public.can_edit_deck(deck));

-- Ein Wort mit Lernstand wird erst archiviert, dann gelöscht.
create or replace function public.vocab_delete_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and old.archived_at is null and exists (select 1 from public.progress where word_id = old.id) then
    raise exception 'Das Wort hat Lernstand. Archiviere es zuerst, dann kannst du es aus dem Archiv endgültig löschen.' using errcode = 'VH004';
  end if;
  return old;
end $$;
drop trigger if exists vocab_delete_guard_trg on public.vocab;
create trigger vocab_delete_guard_trg before delete on public.vocab
  for each row execute function public.vocab_delete_guard();

-- ---------- Änderungsprotokoll ----------
create table if not exists public.content_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  tx         bigint not null default txid_current(),
  actor      uuid,
  tbl        text not null,
  row_key    text not null,
  deck_id    text,
  account_id uuid,
  op         text not null check (op in ('insert', 'update', 'delete')),
  old        jsonb,
  new        jsonb,
  note       text,
  undone_at  timestamptz
);
create index if not exists content_log_deck_idx on public.content_log (deck_id, id desc);
create index if not exists content_log_tx_idx on public.content_log (tx);
alter table public.content_log enable row level security;
drop policy if exists content_log_read on public.content_log;
create policy content_log_read on public.content_log for select to authenticated
  using (public.is_operator() or (public.is_parent() and account_id = public.my_account()));

create or replace function public.log_content()
returns trigger language plpgsql security definer set search_path = public as $$
declare o jsonb; n jsonb; k text; d text; acc uuid; r jsonb;
begin
  o := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  n := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  if tg_op = 'UPDATE' and o = n then return new; end if;
  r := coalesce(n, o);
  if tg_table_name = 'vocab' then k := r->>'id'; d := r->>'deck';
  elsif tg_table_name = 'deck_units' then k := (r->>'deck_id') || '|' || (r->>'unit'); d := r->>'deck_id';
  elsif tg_table_name = 'decks' then k := r->>'id'; d := r->>'id'; acc := (r->>'owner_account')::uuid;
  else k := r->>'id'; acc := (r->>'owner_account')::uuid;   -- path_templates
  end if;
  if d is not null and acc is null then select owner_account into acc from public.decks where id = d; end if;
  insert into public.content_log (actor, tbl, row_key, deck_id, account_id, op, old, new, note)
    values (auth.uid(), tg_table_name, k, d, acc, lower(tg_op), o, n, nullif(current_setting('vh.log_note', true), ''));
  if random() < 0.01 then delete from public.content_log where at < now() - interval '365 days'; end if;
  return coalesce(new, old);
end $$;
do $$ declare t text; begin
  foreach t in array array['vocab', 'deck_units', 'decks', 'path_templates'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists log_content_trg on public.%I', t);
      execute format('create trigger log_content_trg after insert or update or delete on public.%I for each row execute function public.log_content()', t);
    end if;
  end loop;
end $$;

-- Eine Änderung (alle Zeilen einer Transaktion, p_row = nur diese Zeile) zurücknehmen, neueste zuerst. Alles oder nichts.
drop function if exists public.undo_content_tx(bigint);
create or replace function public.undo_content_tx(p_tx bigint, p_row text default null)
returns text language plpgsql security definer set search_path = public as $$
declare e public.content_log; v public.vocab; rv public.vocab; u public.deck_units; ru public.deck_units; t public.path_templates; rt public.path_templates;
        n int := 0; lost boolean := false; conflict constant text := 'Das wurde seitdem erneut geändert. Nimm zuerst die neueren Änderungen zurück.';
begin
  if exists (select 1 from public.content_log where tx = p_tx and note = 'Unit umbenannt') then
    raise exception 'Eine umbenannte Unit machst du rückgängig, indem du sie zurückbenennst.' using errcode = 'VH005';
  end if;
  for e in select * from public.content_log where tx = p_tx and undone_at is null and tbl in ('vocab', 'deck_units', 'path_templates') and (p_row is null or row_key = p_row) order by id desc loop
    if e.tbl = 'path_templates' then
      if not ((e.account_id is null and public.is_operator()) or (e.account_id = public.my_account() and public.is_parent())) then
        raise exception 'Das darfst du nicht zurücknehmen.' using errcode = '42501'; end if;
    elsif not (public.can_edit_deck(coalesce(e.new->>'deck', e.old->>'deck', e.deck_id)) and public.can_edit_deck(coalesce(e.old->>'deck', e.new->>'deck', e.deck_id))) then
      raise exception 'Das darfst du nicht zurücknehmen.' using errcode = '42501';
    end if;
    if e.tbl = 'vocab' then
      select * into v from public.vocab where id = e.row_key;
      if e.op = 'insert' then
        if found then
          if to_jsonb(v) is distinct from e.new then raise exception '%', conflict using errcode = 'VH005'; end if;
          if exists (select 1 from public.progress where word_id = v.id) then update public.vocab set archived_at = now() where id = v.id;
          else delete from public.vocab where id = v.id; end if;
        end if;
      elsif e.op = 'update' then
        if not found or to_jsonb(v) is distinct from e.new then raise exception '%', conflict using errcode = 'VH005'; end if;
        rv := jsonb_populate_record(null::public.vocab, e.old);
        update public.vocab set deck = rv.deck, unit = rv.unit, en = rv.en, de = rv.de, hint = rv.hint, example = rv.example,
          example_de = rv.example_de, sort = rv.sort, archived_at = rv.archived_at where id = e.row_key;
      else
        if found then raise exception 'Das Wort gibt es schon wieder.' using errcode = 'VH005'; end if;
        rv := jsonb_populate_record(null::public.vocab, e.old);
        insert into public.vocab select (rv).*;
        lost := true;
      end if;
    elsif e.tbl = 'deck_units' then
      select * into u from public.deck_units where deck_id = e.deck_id and unit = coalesce(e.new->>'unit', e.old->>'unit');
      if e.op = 'insert' then
        if found then
          if to_jsonb(u) is distinct from e.new then raise exception '%', conflict using errcode = 'VH005'; end if;
          delete from public.deck_units where deck_id = u.deck_id and unit = u.unit;
        end if;
      elsif e.op = 'update' then
        select * into u from public.deck_units where deck_id = e.deck_id and unit = e.new->>'unit';
        if not found or to_jsonb(u) is distinct from e.new then raise exception '%', conflict using errcode = 'VH005'; end if;
        ru := jsonb_populate_record(null::public.deck_units, e.old);
        update public.deck_units set unit = ru.unit, title = ru.title, sort = ru.sort, topics = ru.topics, level = ru.level
          where deck_id = e.deck_id and unit = e.new->>'unit';
      else
        if found then raise exception 'Die Unit gibt es schon wieder.' using errcode = 'VH005'; end if;
        ru := jsonb_populate_record(null::public.deck_units, e.old);
        insert into public.deck_units select (ru).*;
      end if;
    else
      select * into t from public.path_templates where id = e.row_key;
      if e.op = 'insert' then
        if found then
          if to_jsonb(t) is distinct from e.new then raise exception '%', conflict using errcode = 'VH005'; end if;
          delete from public.path_templates where id = t.id;
        end if;
      elsif e.op = 'update' then
        if not found or to_jsonb(t) is distinct from e.new then raise exception '%', conflict using errcode = 'VH005'; end if;
        rt := jsonb_populate_record(null::public.path_templates, e.old);
        update public.path_templates set title = rt.title, lang = rt.lang, level = rt.level, goal = rt.goal, steps = rt.steps,
          focus = rt.focus, next_id = rt.next_id, sort = rt.sort where id = e.row_key;
      else
        if found then raise exception 'Den Pfad gibt es schon wieder.' using errcode = 'VH005'; end if;
        rt := jsonb_populate_record(null::public.path_templates, e.old);
        insert into public.path_templates select (rt).*;
      end if;
    end if;
    update public.content_log set undone_at = now() where id = e.id;
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Dazu gibt es nichts zurückzunehmen.' using errcode = 'VH005'; end if;
  return n || case when n = 1 then ' Änderung' else ' Änderungen' end || ' zurückgenommen.'
    || case when lost then ' Der Lernstand eines gelöschten Worts kommt nicht zurück.' else '' end;
end $$;
drop function if exists public.undo_content_tx(bigint);
revoke all on function public.undo_content_tx(bigint, text) from public, anon;
grant execute on function public.undo_content_tx(bigint, text) to authenticated;

-- ---------- Betroffene ----------
create or replace function public.content_impact(p_deck text, p_ids text[] default null, p_unit text default null)
returns table (persons int, families int, words int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_operator() or public.can_edit_deck(p_deck)) then raise exception 'Das ist nicht dein Set.' using errcode = '42501'; end if;
  return query
    select count(distinct pg.user_id)::int, count(distinct pr.account_id)::int, count(distinct pg.word_id)::int
      from public.progress pg
      join public.vocab v on v.id = pg.word_id
      join public.profiles pr on pr.id = pg.user_id
     where v.deck = p_deck and (p_ids is null or v.id = any(p_ids)) and (p_unit is null or v.unit = p_unit);
end $$;
revoke all on function public.content_impact(text, text[], text) from public, anon;
grant execute on function public.content_impact(text, text[], text) to authenticated;

-- ---------- Wörter verschieben (F131) ----------
create or replace function public.move_words(p_ids text[], p_deck text, p_unit text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d text; n int; hidden int; paths jsonb;
begin
  p_unit := btrim(coalesce(p_unit, ''));
  if p_ids is null or coalesce(array_length(p_ids, 1), 0) = 0 or array_length(p_ids, 1) > 500 then raise exception 'Wähle 1 bis 500 Wörter.' using errcode = '22023'; end if;
  if p_unit = '' or char_length(p_unit) > 40 then raise exception 'Die Unit braucht einen Namen mit 1 bis 40 Zeichen.' using errcode = '22023'; end if;
  if not public.can_edit_deck(p_deck) then raise exception 'Das Zielset ist nicht dein Set.' using errcode = '42501'; end if;
  for d in select distinct deck from public.vocab where id = any(p_ids) loop
    if not public.can_edit_deck(d) then raise exception 'Ein Wort gehört nicht zu deinen Sets.' using errcode = '42501'; end if;
  end loop;
  select coalesce(jsonb_agg(distinct t.title), '[]'::jsonb) into paths
    from public.path_templates t
   where (t.owner_account is null or t.owner_account = public.my_account())
     and exists (select 1 from jsonb_array_elements(t.steps) s join public.vocab v on v.id = any(p_ids) and s->>'deck' = v.deck and s->>'unit' = v.unit);
  select count(distinct pg.user_id)::int into hidden
    from public.progress pg join public.profiles pr on pr.id = pg.user_id
   where pg.word_id = any(p_ids) and pr.role = 'kid'
     and not exists (select 1 from public.deck_access a where a.user_id = pg.user_id and a.deck_id = p_deck);
  perform set_config('vh.log_note', 'Wörter verschoben', true);
  update public.vocab set deck = p_deck, unit = p_unit where id = any(p_ids) and (deck <> p_deck or unit <> p_unit);
  get diagnostics n = row_count;
  perform set_config('vh.log_note', '', true);
  return jsonb_build_object('moved', n, 'hidden', hidden, 'paths', paths);
end $$;
revoke all on function public.move_words(text[], text, text) from public, anon;
grant execute on function public.move_words(text[], text, text) to authenticated;

-- ---------- Unit umbenennen: zieht Pfade mit ----------
create or replace function public.rename_unit(p_deck text, p_old text, p_new text)
returns int language plpgsql security definer set search_path = public as $$
declare n int; o public.deck_units; k public.deck_units;
begin
  p_new := btrim(p_new);
  if not public.can_edit_deck(p_deck) then raise exception 'Das ist nicht dein Set.' using errcode = '42501'; end if;
  if p_new is null or p_new = '' or char_length(p_new) > 40 then raise exception 'Die Unit braucht einen Namen mit 1 bis 40 Zeichen.' using errcode = '22023'; end if;
  if p_new = p_old then return 0; end if;
  perform set_config('vh.log_note', 'Unit umbenannt', true);
  update public.vocab set unit = p_new where deck = p_deck and unit = p_old;
  get diagnostics n = row_count;
  select * into o from public.deck_units where deck_id = p_deck and unit = p_old;
  select * into k from public.deck_units where deck_id = p_deck and unit = p_new;
  if found and o.deck_id is not null then
    update public.deck_units set title = coalesce(k.title, o.title), sort = coalesce(k.sort, o.sort), level = coalesce(k.level, o.level),
      topics = case when coalesce(array_length(k.topics, 1), 0) = 0 then o.topics else k.topics end where deck_id = p_deck and unit = p_new;
    delete from public.deck_units where deck_id = p_deck and unit = p_old;
  elsif o.deck_id is not null then
    update public.deck_units set unit = p_new where deck_id = p_deck and unit = p_old;
  end if;
  -- F133: Pfade, Pfad-Stand und übersprungene Units folgen der neuen Nummer. Zentrale Pfade sind gesperrt, das Mitziehen ist gewollt.
  perform set_config('vh.bypass_lock', '1', true);
  with el as (
    select t.id, x.o as ord, case when x.s->>'deck' = p_deck and x.s->>'unit' = p_old then jsonb_set(x.s, '{unit}', to_jsonb(p_new)) else x.s end as s
      from public.path_templates t cross join lateral jsonb_array_elements(t.steps) with ordinality as x(s, o)
     where exists (select 1 from jsonb_array_elements(t.steps) y where y->>'deck' = p_deck and y->>'unit' = p_old)),
  dd as (select distinct on (id, s->>'deck', s->>'unit') id, ord, s from el order by id, s->>'deck', s->>'unit', ord)
  update public.path_templates t set steps = (select jsonb_agg(dd.s order by dd.ord) from dd where dd.id = t.id)
   where t.id in (select id from dd);
  perform set_config('vh.bypass_lock', '', true);
  update public.path_done pd set unit = p_new
   where pd.deck_id = p_deck and pd.unit = p_old
     and not exists (select 1 from public.path_done x where x.path_id = pd.path_id and x.deck_id = p_deck and x.unit = p_new and x.kind = pd.kind);
  delete from public.path_done where deck_id = p_deck and unit = p_old;
  update public.learning_paths lp set skipped = (
      select jsonb_agg(distinct case when e->>'deck' = p_deck and e->>'unit' = p_old then jsonb_set(e, '{unit}', to_jsonb(p_new)) else e end)
        from jsonb_array_elements(lp.skipped) e)
   where lp.skipped @> jsonb_build_array(jsonb_build_object('deck', p_deck, 'unit', p_old));
  perform set_config('vh.log_note', '', true);
  return n;
end $$;
revoke all on function public.rename_unit(text, text, text) from public, anon;
grant execute on function public.rename_unit(text, text, text) to authenticated;
