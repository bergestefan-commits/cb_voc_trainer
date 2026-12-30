-- F97: Kurze Geschichten je Unit. Wiederholbar.
-- Der Betreiber lässt Claude einen Entwurf schreiben (Funktion vokabeln-saetze, Modus geschichte); er steht als 'draft' in der Tabelle.
-- Erst wenn Eltern/Betreiber ihn prüfen und auf 'approved' setzen, sehen ihn Kinder. Kinder schreiben nie Freitext an die KI.
-- Lesen: Kinder (mit Zuweisung) nur 'approved'; wer das Set bearbeiten darf, alles. Schreiben: wer das Set bearbeiten darf.
-- Die App läuft auch ohne diese Migration (Fehler 42P01: keine Geschichten).

create table if not exists public.stories (
  id         uuid primary key default gen_random_uuid(),
  deck_id    text not null references public.decks(id) on delete cascade,
  unit       text not null,
  title      text not null check (char_length(btrim(title)) between 1 and 80),
  text       text not null check (char_length(btrim(text)) between 1 and 1200),
  text_de    text check (text_de is null or char_length(text_de) <= 1500),
  status     text not null default 'draft' check (status in ('draft','approved')),
  created_at timestamptz not null default now()
);
create index if not exists stories_deck_idx on public.stories (deck_id);

alter table public.stories enable row level security;
drop policy if exists "stories_read"  on public.stories;
drop policy if exists "stories_write" on public.stories;
create policy "stories_read" on public.stories for select to authenticated
  using ((status = 'approved' and (public.can_see_deck(deck_id) or public.can_review_deck(deck_id))) or public.can_edit_deck(deck_id));
create policy "stories_write" on public.stories for all to authenticated
  using (public.can_edit_deck(deck_id)) with check (public.can_edit_deck(deck_id));
