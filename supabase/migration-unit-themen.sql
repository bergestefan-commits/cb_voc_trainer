-- F107: Units bekommen Themen und ein Niveau (Grundlage für den Pfad-Vorschlag ohne KI). Im Supabase SQL-Editor ausführen (wiederholbar),
-- nach migration-unit-namen.sql. deck_units.topics = Themen-Ids (siehe PATH_TOPICS in rules.js, höchstens 4 je Unit),
-- deck_units.level = A1, A2, B1 oder B2. Ohne Angaben (leer) wird die Unit beim Vorschlag nicht berücksichtigt. Rechte wie bisher
-- (lesen: wer das Set sieht, schreiben: wer es bearbeiten darf).

create or replace function public.unit_topics_ok(t text[]) returns boolean
language sql immutable as $$
  select t is not null and coalesce(array_length(t, 1), 0) <= 4
    and not exists (select 1 from unnest(t) x where x is null or x !~ '^[a-z0-9_]{1,24}$')
    and (select count(distinct x) from unnest(t) x) = coalesce(array_length(t, 1), 0)
$$;

alter table public.deck_units add column if not exists topics text[] not null default '{}';
alter table public.deck_units add column if not exists level text;
alter table public.deck_units drop constraint if exists deck_units_topics_check;
alter table public.deck_units add constraint deck_units_topics_check check (public.unit_topics_ok(topics));
alter table public.deck_units drop constraint if exists deck_units_level_check;
alter table public.deck_units add constraint deck_units_level_check check (level is null or level in ('A1','A2','B1','B2'));

-- rename_unit führt beim Zusammenlegen auch Niveau und Themen nach (sonst wie in migration-unit-namen.sql). Diese Datei nach migration-unit-namen.sql ausführen.
create or replace function public.rename_unit(p_deck text, p_old text, p_new text)
returns int language plpgsql security definer set search_path = public as $$
declare n int; o public.deck_units; k public.deck_units;
begin
  p_new := btrim(p_new);
  if not public.can_edit_deck(p_deck) then raise exception 'Das ist nicht dein Set.' using errcode = '42501'; end if;
  if p_new is null or p_new = '' or char_length(p_new) > 40 then raise exception 'Die Unit braucht einen Namen mit 1 bis 40 Zeichen.' using errcode = '22023'; end if;
  if p_new = p_old then return 0; end if;
  update public.vocab set unit = p_new where deck = p_deck and unit = p_old;
  get diagnostics n = row_count;
  select * into o from public.deck_units where deck_id = p_deck and unit = p_old;
  select * into k from public.deck_units where deck_id = p_deck and unit = p_new;
  if found and o.deck_id is not null then
    -- Ziel hat schon einen Eintrag: Name und Reihenfolge des Ziels behalten, fehlende vom alten übernehmen
    update public.deck_units set title = coalesce(k.title, o.title), sort = coalesce(k.sort, o.sort), level = coalesce(k.level, o.level),
      topics = case when coalesce(array_length(k.topics, 1), 0) = 0 then o.topics else k.topics end where deck_id = p_deck and unit = p_new;
    delete from public.deck_units where deck_id = p_deck and unit = p_old;
  elsif o.deck_id is not null then
    update public.deck_units set unit = p_new where deck_id = p_deck and unit = p_old;
  end if;
  return n;
end $$;
revoke all on function public.rename_unit(text, text, text) from public, anon;
grant execute on function public.rename_unit(text, text, text) to authenticated;
