-- F165: Wörterbuch je Sprache. Wiederholbar, nach migration-konten.sql.
-- Tippt ein Kind in einem Beispielsatz oder einer Geschichte auf ein Wort, das nicht im eigenen Set steht, zeigt die App hier die
-- kurze deutsche Bedeutung. Eine Zeile je Sprache (zwei Buchstaben, z. B. 'en') und Wortform (klein geschrieben).
-- Nur Wörter, keine Personendaten. Lesen dürfen alle Angemeldeten (die App legt es zum Offline-Nutzen auf dem Gerät ab),
-- schreiben nur der Betreiber (Knopf „Daten ergänzen“ und Antwortdatei in vokabeln.html).
create table if not exists public.word_gloss (
  lang       text not null check (lang ~ '^[a-z]{2}$'),
  form       text not null check (char_length(form) between 1 and 60 and form = lower(form)),
  de         text not null check (char_length(btrim(de)) between 1 and 80),
  created_at timestamptz not null default now(),
  primary key (lang, form)
);

alter table public.word_gloss enable row level security;
drop policy if exists "word_gloss_read"  on public.word_gloss;
drop policy if exists "word_gloss_write" on public.word_gloss;
create policy "word_gloss_read" on public.word_gloss for select to authenticated using (true);
create policy "word_gloss_write" on public.word_gloss for all to authenticated
  using (public.is_operator()) with check (public.is_operator());
