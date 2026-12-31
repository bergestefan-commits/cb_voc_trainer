-- F167: Story-Konzept je Set und Kurzfassung je Kapitel. Wiederholbar, nach migration-geschichten-kapitel.sql.
-- story_concepts: das Konzept der Fortsetzungsgeschichte (Zielgruppe und Ton, Figuren, roter Faden, geplantes Ende, offene Fäden).
-- Es verrät die Auflösung und ist deshalb NICHT lesbar für Kinder: Lesen und Schreiben nur, wer das Set bearbeiten darf (can_edit_deck).
-- Der Titel steht nicht hier, sondern in decks.story_series (F166): Serientitel und Konzepttitel sind eins.
-- stories.summary: ein, zwei Sätze zum Kapitel für die nächsten Kapitel (spart Kosten bei vielen Kapiteln).
-- Die App läuft auch ohne diese Migration (Fehler 42P01/42703: kein Konzept, Geschichten wie bisher einzeln).

create table if not exists public.story_concepts (
  deck_id    text primary key references public.decks(id) on delete cascade,
  audience   text not null default '' check (char_length(audience)   <= 1500),
  characters text not null default '' check (char_length(characters) <= 1500),
  plot       text not null default '' check (char_length(plot)       <= 1500),
  ending     text not null default '' check (char_length(ending)     <= 1500),
  threads    text not null default '' check (char_length(threads)    <= 1500),
  updated_at timestamptz not null default now()
);
alter table public.story_concepts enable row level security;
drop policy if exists story_concepts_all on public.story_concepts;
create policy story_concepts_all on public.story_concepts for all to authenticated
  using (public.can_edit_deck(deck_id)) with check (public.can_edit_deck(deck_id));
revoke all on public.story_concepts from anon;

alter table public.stories add column if not exists summary text;
alter table public.stories drop constraint if exists stories_summary_len;
alter table public.stories add constraint stories_summary_len check (summary is null or char_length(summary) <= 400);
