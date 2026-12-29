-- F139: Mehrere Sätze pro Vokabel (Satz-Vorrat). Wiederholbar.
-- Tabelle vocab_sentences: Sätze eines Sets (Fremdsprache + deutsche Übersetzung); sentence_words: welche Wörter ein Satz abdeckt
-- (ein Satz kann mehrere Lernwörter enthalten). vocab.example / vocab.example_de bleiben als Rückfall und werden beim ersten Lauf
-- als erster Satz des Worts übernommen (nur wo es für diesen Text noch keinen Satz gibt).
-- Lesen: wer das Set sehen darf (Kinder mit Zuweisung, Eltern, Betreiber bei Prüfung). Schreiben: wer das Set bearbeiten darf.
-- Die App läuft auch ohne diese Migration (Fehler 42P01: nur der Satz aus vocab.example).

create table if not exists public.vocab_sentences (
  id         uuid primary key default gen_random_uuid(),
  deck_id    text not null references public.decks(id) on delete cascade,
  text       text not null check (char_length(btrim(text)) between 1 and 200),
  text_de    text check (text_de is null or char_length(text_de) <= 200),
  sort       int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists vocab_sentences_deck_idx on public.vocab_sentences (deck_id);

create table if not exists public.sentence_words (
  sentence_id uuid not null references public.vocab_sentences(id) on delete cascade,
  word_id     text not null references public.vocab(id) on delete cascade,
  primary key (sentence_id, word_id)
);
create index if not exists sentence_words_word_idx on public.sentence_words (word_id);

alter table public.vocab_sentences enable row level security;
alter table public.sentence_words enable row level security;
drop policy if exists "vocab_sentences_read"  on public.vocab_sentences;
drop policy if exists "vocab_sentences_write" on public.vocab_sentences;
create policy "vocab_sentences_read" on public.vocab_sentences for select to authenticated
  using (public.can_see_deck(deck_id) or public.can_review_deck(deck_id));
create policy "vocab_sentences_write" on public.vocab_sentences for all to authenticated
  using (public.can_edit_deck(deck_id)) with check (public.can_edit_deck(deck_id));
drop policy if exists "sentence_words_read"  on public.sentence_words;
drop policy if exists "sentence_words_write" on public.sentence_words;
create policy "sentence_words_read" on public.sentence_words for select to authenticated
  using (exists (select 1 from public.vocab_sentences s where s.id = sentence_id
                 and (public.can_see_deck(s.deck_id) or public.can_review_deck(s.deck_id))));
create policy "sentence_words_write" on public.sentence_words for all to authenticated
  using (exists (select 1 from public.vocab_sentences s where s.id = sentence_id and public.can_edit_deck(s.deck_id)))
  with check (exists (select 1 from public.vocab_sentences s, public.vocab v
                      where s.id = sentence_id and v.id = word_id and v.deck = s.deck_id and public.can_edit_deck(s.deck_id)));

-- Vorhandene Beispielsätze als erster Satz des Worts übernehmen (wiederholbar: nur, wenn das Wort den Text noch nicht als Satz hat).
do $$
declare r record; sid uuid;
begin
  for r in
    select v.id as word_id, v.deck, btrim(v.example) as example, nullif(btrim(coalesce(v.example_de, '')), '') as example_de
    from public.vocab v
    where v.example is not null and btrim(v.example) <> ''
      and not exists (select 1 from public.sentence_words sw join public.vocab_sentences s on s.id = sw.sentence_id
                      where sw.word_id = v.id and s.text = btrim(v.example))
  loop
    insert into public.vocab_sentences (deck_id, text, text_de, sort) values (r.deck, left(r.example, 200), left(r.example_de, 200), 0) returning id into sid;
    insert into public.sentence_words (sentence_id, word_id) values (sid, r.word_id);
  end loop;
end $$;
