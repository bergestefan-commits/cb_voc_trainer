-- F11: Units mit Namen und Reihenfolge, Umbenennen in einem Schritt. Wiederholbar.
-- Tabelle deck_units: pro Set und Unit (= vocab.unit, bleibt der Schlüssel) ein optionaler Name und eine Reihenfolge.
-- Bestehende Units, Wörter und Lernstände bleiben unverändert; ohne Zeile gilt wie bisher die Zahlenreihenfolge ohne Namen.
-- Lesen: wer das Set sehen darf (Kinder mit Zuweisung, Eltern, Betreiber bei Prüfung). Schreiben: wer das Set bearbeiten darf.
-- rename_unit(deck, alt, neu): setzt die Unit bei allen Wörtern des Sets um und führt Name/Reihenfolge nach. Gibt es "neu" schon,
-- werden beide Units zusammengelegt (so lassen sich Tippfehler beheben). Wort-Ids und Lernstände ändern sich nicht.
-- Die App läuft auch ohne diese Migration (Fehler 42P01: Units ohne Namen).

create table if not exists public.deck_units (
  deck_id text not null references public.decks(id) on delete cascade,
  unit    text not null check (char_length(btrim(unit)) between 1 and 40),
  title   text check (title is null or char_length(title) <= 40),
  sort    int,
  primary key (deck_id, unit)
);
alter table public.deck_units enable row level security;
drop policy if exists "deck_units_read"  on public.deck_units;
drop policy if exists "deck_units_write" on public.deck_units;
create policy "deck_units_read" on public.deck_units for select to authenticated
  using (public.can_see_deck(deck_id) or public.can_review_deck(deck_id));
create policy "deck_units_write" on public.deck_units for all to authenticated
  using (public.can_edit_deck(deck_id)) with check (public.can_edit_deck(deck_id));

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
    update public.deck_units set title = coalesce(k.title, o.title), sort = coalesce(k.sort, o.sort) where deck_id = p_deck and unit = p_new;
    delete from public.deck_units where deck_id = p_deck and unit = p_old;
  elsif o.deck_id is not null then
    update public.deck_units set unit = p_new where deck_id = p_deck and unit = p_old;
  end if;
  return n;
end $$;
revoke all on function public.rename_unit(text, text, text) from public, anon;
grant execute on function public.rename_unit(text, text, text) to authenticated;
