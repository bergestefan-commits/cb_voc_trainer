-- F166: Geschichten als Kapitel. Wiederholbar, nach migration-geschichten.sql.
-- decks.story_series: Titel einer Fortsetzungsgeschichte ("The Secret Key"). Gesetzt = die freigegebenen Geschichten des Sets sind Kapitel
-- in der Reihenfolge der Units; ein Kapitel öffnet sich, wenn das davor gelesen ist. Leer (null) = lose Geschichten wie bisher.
-- story_reads: welche Geschichten eine Person gelesen hat, damit Handy und iPad gleich weit sind (bisher nur im Gerät).
-- Die App läuft auch ohne diese Migration (Fehler 42703/42P01: Kapitel aus, Gelesenes nur im Gerät).

alter table public.decks add column if not exists story_series text;
alter table public.decks drop constraint if exists decks_story_series_len;
alter table public.decks add constraint decks_story_series_len check (story_series is null or char_length(btrim(story_series)) between 1 and 60);

create table if not exists public.story_reads (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  story_id   uuid not null references public.stories(id) on delete cascade,
  read_at    timestamptz not null default now(),
  primary key (profile_id, story_id)
);
alter table public.story_reads enable row level security;
drop policy if exists story_reads_read on public.story_reads;
create policy story_reads_read on public.story_reads for select to authenticated
  using (profile_id = auth.uid() or public.can_manage(profile_id));
drop policy if exists story_reads_insert on public.story_reads;
create policy story_reads_insert on public.story_reads for insert to authenticated
  with check (profile_id = auth.uid());
revoke all on public.story_reads from anon;
revoke update, delete, truncate on public.story_reads from authenticated;
