-- =====================================================================
-- Vokabelheft – Datenbank-Schema für Supabase
-- Einmal komplett im Supabase SQL Editor ausführen.
-- =====================================================================

-- ---------- Tabellen ----------

-- Vokabelsets: z. B. Englisch aus der Schule, Französisch für die Eltern.
-- lang ist der Sprachcode für die Vorlesestimme, lang_name die Beschriftung in der App.
create table if not exists public.decks (
  id          text primary key,
  name        text not null,
  lang        text not null default 'en-GB',
  lang_name   text not null default 'Englisch',
  sort        integer not null default 0,
  created_at  timestamptz not null default now()
);
insert into public.decks (id, name, lang, lang_name, sort)
values ('englisch', 'Englisch', 'en-GB', 'Englisch', 0)
on conflict (id) do nothing;

-- Vokabeln: eine Zeile pro Wort. Die id bleibt stabil, damit der Lernstand
-- erhalten bleibt, wenn ein Wort korrigiert wird.
-- Die Spalte "en" enthält das Wort in der Fremdsprache des Sets (heißt aus
-- historischen Gründen so), "de" die deutsche Bedeutung.
create table if not exists public.vocab (
  id          text primary key,
  deck        text not null default 'englisch' references public.decks(id) on update cascade,
  unit        text not null,
  en          text not null,
  de          text not null,
  sort        integer not null default 0,
  created_at  timestamptz not null default now()
);
-- Für Datenbanken, die vor den Vokabelsets angelegt wurden:
alter table public.vocab add column if not exists deck text not null default 'englisch'
  references public.decks(id) on update cascade;
create index if not exists vocab_deck_idx on public.vocab (deck);

-- Profile: eine Zeile pro Login. Wird automatisch angelegt (Trigger unten).
create table if not exists public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  username      text not null unique,
  display_name  text not null,
  role          text not null default 'kid' check (role in ('kid','admin')),
  created_at    timestamptz not null default now()
);
-- Hinweis für die Abrufen-Richtung bei mehrdeutigem Deutsch (z. B. "zum Sitzen" bei "Bank").
alter table public.vocab add column if not exists hint text;
-- F57: Beispielsatz in der Fremdsprache (optional, höchstens 200 Zeichen).
alter table public.vocab add column if not exists example text;
alter table public.vocab drop constraint if exists vocab_example_len;
alter table public.vocab add constraint vocab_example_len check (example is null or char_length(example) <= 200);
-- F91a: deutsche Übersetzung des Beispielsatzes (optional, höchstens 200 Zeichen).
alter table public.vocab add column if not exists example_de text;
alter table public.vocab drop constraint if exists vocab_example_de_len;
alter table public.vocab add constraint vocab_example_de_len check (example_de is null or char_length(example_de) <= 200);
-- F06: Unregelmäßige Verben (migration-verben.sql): Verb = Wort mit past und participle
alter table public.vocab add column if not exists past text;
alter table public.vocab add column if not exists participle text;
alter table public.vocab drop constraint if exists vocab_forms_ok;
alter table public.vocab add constraint vocab_forms_ok check (
  (past is null) = (participle is null)
  and (past is null or (char_length(btrim(past)) between 1 and 60 and char_length(btrim(participle)) between 1 and 60)));
-- F18: Grammatik-Lückentexte (migration-luecken.sql): cloze = Satz mit Lücke "___", en = Lösung
alter table public.vocab add column if not exists cloze text;
alter table public.vocab drop constraint if exists vocab_cloze_ok;
alter table public.vocab add constraint vocab_cloze_ok check (
  cloze is null or (char_length(cloze) <= 200 and position('___' in cloze) > 0));

-- Lernstand: eine Zeile pro Kind, Wort und Richtung.
-- recognize = Erkennen (Fremdsprache → Deutsch), recall = Abrufen (Deutsch → Fremdsprache).
create table if not exists public.progress (
  user_id      uuid not null references auth.users(id) on delete cascade,
  word_id      text not null references public.vocab(id) on delete cascade,
  direction    text not null,
  box          smallint not null default 0,  -- 0 = neu, 1–5 = Karteikasten-Stufen, 6 = gelernt
  right_count  integer not null default 0,
  wrong_count  integer not null default 0,
  last_seen    timestamptz,
  updated_at   timestamptz not null default now(),
  primary key (user_id, word_id, direction)
);
-- Stufen 0–6 (früher 1–5). Benannt, damit es beim erneuten Ausführen ersetzt wird.
alter table public.progress drop constraint if exists progress_box_check;
alter table public.progress add constraint progress_box_check check (box between 0 and 6);
alter table public.progress alter column box set default 0;

-- Für Datenbanken von vor den Lernrichtungen (identisch mit migration-richtungen.sql):
-- bestehende Zeilen werden "recall", dazu je eine "recognize"-Zeile mit derselben Stufe.
alter table public.progress add column if not exists direction text not null default 'recall';
alter table public.progress drop constraint if exists progress_direction_check;
alter table public.progress add constraint progress_direction_check check (direction in ('recognize', 'recall', 'forms') or direction ~ '^conj_[a-z]{2,8}$');   -- 'forms' = F158 (migration-verben-formen.sql), 'conj_<Zeit>' = F162 Konjugieren (migration-konjugation.sql)
do $$
declare
  pk text;
begin
  if not exists (
    select 1
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
    where c.conrelid = 'public.progress'::regclass and c.contype = 'p' and a.attname = 'direction'
  ) then
    select conname into pk from pg_constraint
    where conrelid = 'public.progress'::regclass and contype = 'p';
    if pk is not null then
      execute format('alter table public.progress drop constraint %I', pk);
    end if;
    alter table public.progress add primary key (user_id, word_id, direction);
    insert into public.progress (user_id, word_id, direction, box, right_count, wrong_count, last_seen, updated_at)
    select user_id, word_id, 'recognize', box, 0, 0, last_seen, now()
    from public.progress
    where direction = 'recall'
    on conflict (user_id, word_id, direction) do nothing;
  end if;
end $$;
alter table public.progress alter column direction drop default;

-- Welche Person welches Set sieht. Der Admin sieht immer alle Sets.
create table if not exists public.deck_access (
  user_id  uuid not null references auth.users(id) on delete cascade,
  deck_id  text not null references public.decks(id) on delete cascade on update cascade,
  primary key (user_id, deck_id)
);

-- Kinder, die schon vor den Vokabelsets da waren, bekommen einmalig das Englisch-Set.
insert into public.deck_access (user_id, deck_id)
select p.id, 'englisch' from public.profiles p
where p.role = 'kid' and not exists (select 1 from public.deck_access a where a.user_id = p.id)
on conflict do nothing;

-- ---------- Hilfsfunktionen ----------
-- security definer, damit die Prüfung nicht selbst an den Zugriffsregeln hängt.
create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.can_see_deck(d text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.is_admin()
      or exists (select 1 from public.deck_access where user_id = auth.uid() and deck_id = d);
$$;

-- ---------- Profil automatisch anlegen ----------
-- Kinder werden im Supabase-Dashboard mit E-Mail "<benutzername>@vokabelheft.local"
-- angelegt. Der Teil vor dem @ wird Benutzername und Anzeigename.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  uname text := lower(split_part(new.email, '@', 1));
begin
  insert into public.profiles (id, username, display_name)
  values (new.id, uname, initcap(uname))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Zugriffsregeln (Row Level Security) ----------
alter table public.decks       enable row level security;
alter table public.deck_access enable row level security;
alter table public.vocab       enable row level security;
alter table public.profiles    enable row level security;
alter table public.progress    enable row level security;

-- Sets: jeder sieht die ihm zugewiesenen, nur Admin schreibt.
drop policy if exists "decks_read"  on public.decks;
drop policy if exists "decks_admin" on public.decks;
create policy "decks_read"  on public.decks for select to authenticated using (public.can_see_deck(id));
create policy "decks_admin" on public.decks for all    to authenticated using (public.is_admin()) with check (public.is_admin());

-- Zuweisungen: jeder sieht die eigenen, nur Admin ändert.
drop policy if exists "deck_access_read"  on public.deck_access;
drop policy if exists "deck_access_admin" on public.deck_access;
create policy "deck_access_read"  on public.deck_access for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy "deck_access_admin" on public.deck_access for all    to authenticated using (public.is_admin()) with check (public.is_admin());

-- Vokabeln: jeder liest die Wörter seiner Sets, nur Admin schreibt.
drop policy if exists "vocab_read"  on public.vocab;
drop policy if exists "vocab_admin" on public.vocab;
create policy "vocab_read"  on public.vocab for select to authenticated using (public.can_see_deck(deck));
create policy "vocab_admin" on public.vocab for all    to authenticated using (public.is_admin()) with check (public.is_admin());

-- Profile: jeder sieht das eigene, Admin sieht alle. Kinder können nichts ändern
-- (insbesondere nicht ihre Rolle). Anzeigename ändert der Admin.
drop policy if exists "profiles_read"  on public.profiles;
drop policy if exists "profiles_admin" on public.profiles;
create policy "profiles_read"  on public.profiles for select to authenticated using (id = auth.uid() or public.is_admin());
create policy "profiles_admin" on public.profiles for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- Lernstand: jedes Kind liest und schreibt nur die eigenen Zeilen, Admin liest alle.
drop policy if exists "progress_read"   on public.progress;
drop policy if exists "progress_insert" on public.progress;
drop policy if exists "progress_update" on public.progress;
drop policy if exists "progress_delete" on public.progress;
create policy "progress_read"   on public.progress for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy "progress_insert" on public.progress for insert to authenticated with check (user_id = auth.uid());
create policy "progress_update" on public.progress for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "progress_delete" on public.progress for delete to authenticated using (user_id = auth.uid());

-- Nicht angemeldete Besucher bekommen gar nichts.
revoke all on public.decks, public.deck_access, public.vocab, public.profiles, public.progress from anon;

-- Die frühere View progress_overview wird seit F29 nicht mehr benutzt und mit F14 gelöscht
-- (siehe Abschnitt "Aufräumen" am Ende und migration-aufraeumen.sql).

-- ========== Belohnungen (identisch mit migration-belohnungen.sql) ==========
-- ---------- Übungstage (für Serie und Punkte) ----------
-- Eine Zeile pro Kind und Kalendertag, an dem geübt wurde.
create table if not exists public.practice_days (
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  datum       date not null,
  words       integer not null default 0 check (words >= 0),    -- geübte Wörter an dem Tag
  points      integer not null default 0 check (points >= 0),   -- seit Phase 2 nur Tagesbonus (0 oder 50)
  qualified   boolean not null default false,                   -- Tag zählt für die Serie
  updated_at  timestamptz not null default now(),
  primary key (profile_id, datum)
);
alter table public.practice_days enable row level security;

-- Regeln wie bei progress: jedes Kind nur die eigenen Zeilen, Admin liest alle.
drop policy if exists "practice_days_read"   on public.practice_days;
drop policy if exists "practice_days_insert" on public.practice_days;
drop policy if exists "practice_days_update" on public.practice_days;
drop policy if exists "practice_days_delete" on public.practice_days;
create policy "practice_days_read"   on public.practice_days for select to authenticated using (profile_id = auth.uid() or public.is_admin());
create policy "practice_days_insert" on public.practice_days for insert to authenticated with check (profile_id = auth.uid());
create policy "practice_days_update" on public.practice_days for update to authenticated using (profile_id = auth.uid()) with check (profile_id = auth.uid());
create policy "practice_days_delete" on public.practice_days for delete to authenticated using (profile_id = auth.uid());
revoke all on public.practice_days from anon;

-- ---------- Einstellungen (eine Zeile) ----------
create table if not exists public.app_settings (
  id               boolean primary key default true check (id),
  ranking_enabled  boolean not null default false
);
insert into public.app_settings (id) values (true) on conflict do nothing;
alter table public.app_settings enable row level security;

-- Alle Angemeldeten dürfen lesen (die App muss wissen, ob die Rangliste an ist), nur der Admin ändern.
drop policy if exists "app_settings_read"  on public.app_settings;
drop policy if exists "app_settings_admin" on public.app_settings;
create policy "app_settings_read"  on public.app_settings for select to authenticated using (true);
create policy "app_settings_admin" on public.app_settings for update to authenticated using (public.is_admin()) with check (public.is_admin());
revoke all on public.app_settings from anon;

-- ---------- Rangliste ----------
-- Die Funktion ranking() wird seit Phase 2 in migration-ebenen.sql angelegt (mit Datum vom Gerät,
-- Punkte aus deck_days). Hier absichtlich nicht mehr, sonst entstünde eine zweite, mehrdeutige Version.

-- ========== Belohnungen auf drei Ebenen (identisch mit migration-ebenen.sql) ==========
-- ---------- 1) Neue pro Tag pro Set ----------
-- Beim ersten Lauf wird der bisherige Wert des Kindes in alle seine Sets übernommen.
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'deck_access' and column_name = 'new_per_day') then
    alter table public.deck_access add column new_per_day smallint not null default 10;
    -- Alten Wert nur übernehmen, solange es profiles.new_per_day noch gibt (seit F14 gelöscht).
    if exists (select 1 from information_schema.columns
               where table_schema = 'public' and table_name = 'profiles' and column_name = 'new_per_day') then
      execute 'update public.deck_access a set new_per_day = p.new_per_day
               from public.profiles p where p.id = a.user_id and p.new_per_day is not null';
    end if;
  end if;
end $$;
-- profiles.new_per_day wird nicht mehr benutzt und mit F14 gelöscht (migration-aufraeumen.sql).
-- Kein Standard-Limit (identisch mit migration-neue-pro-tag.sql): leer (null) = ohne Limit, keine Obergrenze.
-- Beim ersten Lauf wird der alte Standard 10 zu "ohne Limit".
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'deck_access'
               and column_name = 'new_per_day' and is_nullable = 'NO') then
    alter table public.deck_access alter column new_per_day drop not null;
    update public.deck_access set new_per_day = null where new_per_day = 10;
  end if;
end $$;
alter table public.deck_access alter column new_per_day set default null;
alter table public.deck_access drop constraint if exists deck_access_new_per_day_check;
alter table public.deck_access add constraint deck_access_new_per_day_check check (new_per_day is null or new_per_day >= 0);

-- ---------- 2) Punkte pro Set und Tag ----------
create table if not exists public.deck_days (
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  datum       date not null,                                    -- lokales Datum des Geräts
  deck_id     text not null references public.decks(id) on delete cascade on update cascade,
  words       integer not null default 0 check (words >= 0),    -- gewertete Antworten in diesem Set
  points      integer not null default 0 check (points >= 0),   -- Punkte in diesem Set (ohne Tagesbonus)
  updated_at  timestamptz not null default now(),
  primary key (profile_id, datum, deck_id)
);
alter table public.deck_days enable row level security;
drop policy if exists "deck_days_read"   on public.deck_days;
drop policy if exists "deck_days_insert" on public.deck_days;
drop policy if exists "deck_days_update" on public.deck_days;
drop policy if exists "deck_days_delete" on public.deck_days;
create policy "deck_days_read"   on public.deck_days for select to authenticated using (profile_id = auth.uid() or public.is_admin());
create policy "deck_days_insert" on public.deck_days for insert to authenticated with check (profile_id = auth.uid());
create policy "deck_days_update" on public.deck_days for update to authenticated using (profile_id = auth.uid()) with check (profile_id = auth.uid());
create policy "deck_days_delete" on public.deck_days for delete to authenticated using (profile_id = auth.uid());
revoke all on public.deck_days from anon;

-- ---------- 3) Abzeichen ----------
-- badge_key z. B. "streak_7" (gesamt) oder "set_words_50:englisch" (pro Set, deck_id gesetzt).
-- Einmal verdient, bleibt ein Abzeichen erhalten, auch wenn die Bedingung später nicht mehr gilt.
create table if not exists public.badges (
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  badge_key   text not null,
  deck_id     text references public.decks(id) on delete cascade on update cascade,
  earned_at   timestamptz not null default now(),
  primary key (profile_id, badge_key)
);
alter table public.badges enable row level security;
drop policy if exists "badges_read"   on public.badges;
drop policy if exists "badges_insert" on public.badges;
drop policy if exists "badges_update" on public.badges;
drop policy if exists "badges_delete" on public.badges;
create policy "badges_read"   on public.badges for select to authenticated using (profile_id = auth.uid() or public.is_admin());
create policy "badges_insert" on public.badges for insert to authenticated with check (profile_id = auth.uid());
create policy "badges_update" on public.badges for update to authenticated using (profile_id = auth.uid()) with check (profile_id = auth.uid());
create policy "badges_delete" on public.badges for delete to authenticated using (profile_id = auth.uid());
revoke all on public.badges from anon;

-- ---------- 4) Bisherige Punkte aufteilen (nur beim ersten Lauf) ----------
-- Ein Tag mit geschaffter Tagesaufgabe enthält genau einmal +50 Bonus. Der bleibt in practice_days,
-- der Rest sind Wortpunkte und geht als deck_days an das Set "englisch".
-- Der Constraint danach erlaubt in practice_days.points nur noch 0 oder 50. Damit schlagen Uploads
-- einer noch nicht aktualisierten App (alte Gesamtpunkte) fehl, statt Punkte doppelt zu zählen;
-- sie warten auf dem Gerät und werden von der neuen App-Version umgerechnet.
do $$
begin
  if not exists (select 1 from pg_constraint
                 where conrelid = 'public.practice_days'::regclass and conname = 'practice_days_points_bonus_check') then
    if exists (select 1 from public.decks where id = 'englisch') then
      insert into public.deck_days (profile_id, datum, deck_id, words, points, updated_at)
      select profile_id, datum, 'englisch', words,
             points - (case when qualified and points >= 50 then 50 else 0 end), now()
      from public.practice_days
      where words > 0 or points - (case when qualified and points >= 50 then 50 else 0 end) > 0
      on conflict (profile_id, datum, deck_id) do nothing;
    end if;
    update public.practice_days
      set points = case when qualified and points >= 50 then 50 else 0 end;
    alter table public.practice_days add constraint practice_days_points_bonus_check check (points in (0, 50));
  end if;
end $$;
comment on column public.practice_days.points is 'nur Tagesbonus (0 oder 50); Wortpunkte stehen pro Set in deck_days';
comment on column public.practice_days.words  is 'gewertete Antworten an dem Tag (alle Sets, ohne freies Üben)';

-- ---------- 5) Serien-Abzeichen nachtragen ----------
-- Längste Serien aus practice_days (aufeinanderfolgende Tage mit qualified = true).
-- earned_at = der Tag, an dem die Serie die Marke erreicht hat (erstes Mal).
with q as (
  select profile_id, datum,
         datum - (row_number() over (partition by profile_id order by datum))::int as grp
  from public.practice_days where qualified
), runs as (
  select profile_id, min(datum) as first_day, count(*) as len from q group by profile_id, grp
), hits as (
  select r.profile_id, m.n, min(r.first_day + (m.n - 1)) as reached
  from runs r join (values (7), (30), (100)) as m(n) on r.len >= m.n
  group by r.profile_id, m.n
)
insert into public.badges (profile_id, badge_key, deck_id, earned_at)
select profile_id, 'streak_' || n, null, reached::timestamptz + interval '12 hours'
from hits
on conflict (profile_id, badge_key) do nothing;

-- ---------- 6) Rangliste mit lokalem Datum (Fix 15) ----------
-- Die alte Funktion ohne Parameter muss weg, sonst wäre ein Aufruf ohne Argument mehrdeutig.
-- p_today = lokales Datum des Geräts; wird auf gestern…morgen (Server-Datum) begrenzt.
-- Punkte = Wortpunkte aus deck_days + Tagesboni aus practice_days. Ausgegeben werden weiterhin
-- nur Anzeigename und Summen, und nur bei eingeschalteter Rangliste.
drop function if exists public.ranking();
drop function if exists public.ranking(date);   -- seit F31 andere Rückgabespalten, sonst schlägt create or replace fehl
create or replace function public.ranking(p_today date default null)
returns table (display_name text, points bigint, week_points bigint, is_me boolean)
language sql stable security definer set search_path = public as $$
  with t as (
    select greatest(least(coalesce(p_today, current_date), current_date + 1), current_date - 1) as today
  ), pts as (
    select profile_id, datum, points from public.deck_days
    union all
    select profile_id, datum, points from public.practice_days
  )
  select p.display_name,
         coalesce(sum(x.points), 0)::bigint,
         coalesce(sum(x.points) filter (where x.datum between (select today from t) - 6 and (select today from t)), 0)::bigint,
         p.id = auth.uid()
  from public.profiles p
  left join pts x on x.profile_id = p.id
  where p.role = 'kid'
    and auth.uid() is not null
    and exists (select 1 from public.app_settings s where s.ranking_enabled)
  group by p.id, p.display_name
  order by 3 desc, 2 desc, p.display_name;
$$;
revoke all on function public.ranking(date) from public, anon;
grant execute on function public.ranking(date) to authenticated;

-- Kontrolle:
-- select sum(points) from public.practice_days;                  -- nur noch Boni (Vielfache von 50)
-- select deck_id, count(*), sum(points) from public.deck_days group by deck_id;
-- select badge_key, count(*) from public.badges group by badge_key;

-- ========== Neue Tagesaufgabe und Serien-Joker (identisch mit migration-tagesaufgabe.sql) ==========
-- Gewertete Antworten beim Schreiben (Abrufen) an dem Tag; Weg (a) verlangt davon mindestens 5.
alter table public.practice_days add column if not exists recall_words integer not null default 0;
alter table public.practice_days drop constraint if exists practice_days_recall_words_check;
alter table public.practice_days add constraint practice_days_recall_words_check check (recall_words >= 0);
comment on column public.practice_days.recall_words is 'gewertete Antworten beim Schreiben (Abrufen) an dem Tag';

-- Tag wurde durch einen Serien-Joker überbrückt. Ein Joker-Tag ist nie geschafft und hat keinen Bonus.
alter table public.practice_days add column if not exists joker boolean not null default false;
alter table public.practice_days drop constraint if exists practice_days_joker_check;
alter table public.practice_days add constraint practice_days_joker_check check (not joker or (not qualified and points = 0));
comment on column public.practice_days.joker is 'Tag durch einen Serien-Joker überbrückt (dann qualified = false, points = 0)';

-- Kontrolle:
-- select count(*) filter (where joker) as joker_tage, sum(recall_words) as schreib_antworten from public.practice_days;

-- ========== Freischaltungen pro Level (identisch mit migration-freischaltungen.sql, F31) ==========
-- Avatar, Farbe und Titel, die das Kind im Reiter „Ich“ aussucht (freigeschaltet über das Level).
-- Gespeichert wird nur die id aus UNLOCKS in js/shared/rules.js, z. B. 'panda', 'ozean', 'woerterfan'.
-- null = nichts gewählt (kein Avatar, Standardfarbe, kein Titel).
alter table public.profiles add column if not exists avatar text;
alter table public.profiles add column if not exists theme  text;
alter table public.profiles add column if not exists title  text;
alter table public.profiles drop constraint if exists profiles_look_check;
alter table public.profiles add constraint profiles_look_check check (
  (avatar is null or avatar ~ '^[a-z0-9_]{1,24}$') and
  (theme  is null or theme  ~ '^[a-z0-9_]{1,24}$') and
  (title  is null or title  ~ '^[a-z0-9_]{1,24}$'));
comment on column public.profiles.avatar is 'gewählter Avatar (id aus UNLOCKS in rules.js), null = keiner';
comment on column public.profiles.theme  is 'gewählte Farbe der App (id aus UNLOCKS), null = Standard';
comment on column public.profiles.title  is 'gewählter Titel (id aus UNLOCKS), null = keiner';

-- Kinder dürfen ihr Profil sonst nicht ändern (nur der Admin). Diese Funktion ändert ausschließlich
-- die drei Spalten der eigenen Zeile. Ob das Level reicht, prüft die App (Punkte stehen im Browser, siehe F28).
create or replace function public.set_look(p_avatar text, p_theme text, p_title text)
returns void language sql security definer set search_path = public as $$
  update public.profiles set avatar = p_avatar, theme = p_theme, title = p_title where id = auth.uid();
$$;
revoke all on function public.set_look(text, text, text) from public, anon;
grant execute on function public.set_look(text, text, text) to authenticated;

-- Rangliste zeigt zusätzlich Avatar und Titel. Neue Rückgabespalten: Funktion vorher löschen.
drop function if exists public.ranking(date);
create or replace function public.ranking(p_today date default null)
returns table (display_name text, points bigint, week_points bigint, is_me boolean, avatar text, title text)
language sql stable security definer set search_path = public as $$
  with t as (
    select greatest(least(coalesce(p_today, current_date), current_date + 1), current_date - 1) as today
  ), pts as (
    select profile_id, datum, points from public.deck_days
    union all
    select profile_id, datum, points from public.practice_days
  )
  select p.display_name,
         coalesce(sum(x.points), 0)::bigint,
         coalesce(sum(x.points) filter (where x.datum between (select today from t) - 6 and (select today from t)), 0)::bigint,
         p.id = auth.uid(),
         p.avatar,
         p.title
  from public.profiles p
  left join pts x on x.profile_id = p.id
  where p.role = 'kid'
    and auth.uid() is not null
    and exists (select 1 from public.app_settings s where s.ranking_enabled)
  group by p.id, p.display_name, p.avatar, p.title
  order by 3 desc, 2 desc, p.display_name;
$$;
revoke all on function public.ranking(date) from public, anon;
grant execute on function public.ranking(date) to authenticated;

-- Kontrolle:
-- select username, avatar, theme, title from public.profiles order by username;

-- ========== Langzeit-Check gelernter Wörter (identisch mit migration-langzeit-check.sql, F05) ==========
-- progress.checks = bestandene Langzeit-Checks seit dem letzten Erreichen von Stufe 6 (0 = noch keiner).
alter table public.progress add column if not exists checks smallint not null default 0;
alter table public.progress drop constraint if exists progress_checks_check;
alter table public.progress add constraint progress_checks_check check (checks >= 0);

-- ========== Konten und Rollen (identisch mit migration-konten.sql, F41) ==========
-- Konten und Rollen (F41): Jede Person gehört zu genau einem Konto (Familie oder Einzelperson).
-- Rollen: 'kid' und 'parent'. Das Merkmal profiles.is_operator macht jemanden zum Betreiber der App.
-- Betreiber dürfen Sets und Wörter pflegen und Konten lesen/ändern, Lernstand sehen sie aber nur im eigenen Konto.
-- Eltern sehen Personen, Lernstand und Set-Zuweisung des eigenen Kontos (bis F42 sehen sie alle Sets).

-- 1. Tabelle accounts
create table if not exists public.accounts (
  id          uuid primary key default gen_random_uuid(),
  type        text not null default 'family' check (type in ('family','single')),
  name        text not null check (char_length(name) between 1 and 60),
  plan        text not null default 'beta' check (plan ~ '^[a-z0-9_]{1,24}$'),   -- wird erst mit F46 ausgewertet
  created_at  timestamptz not null default now()
);
alter table public.accounts enable row level security;

-- 2. Spalten an profiles
alter table public.profiles add column if not exists account_id uuid references public.accounts(id) on delete restrict;
alter table public.profiles add column if not exists is_operator boolean not null default false;

-- 3. Startkonto und Zuordnung aller bisherigen Personen
insert into public.accounts (name, type, plan)
select 'Familie Berge', 'family', 'beta'
where not exists (select 1 from public.accounts);

update public.profiles
set account_id = (select id from public.accounts order by created_at, id limit 1)
where account_id is null;

-- 4. Rollen: admin -> parent (+ Betreiber, damit heute niemand Rechte verliert)
alter table public.profiles drop constraint if exists profiles_role_check;
update public.profiles set is_operator = true, role = 'parent' where role = 'admin';
alter table public.profiles add constraint profiles_role_check check (role in ('kid','parent'));

-- 5. Pflichtfeld und Index
alter table public.profiles alter column account_id set not null;
create index if not exists profiles_account_idx on public.profiles (account_id);

-- 6. Hilfsfunktionen (security definer, damit sie nicht selbst an den Zugriffsregeln hängen)
create or replace function public.my_account()
returns uuid language sql stable security definer set search_path = public as $$
  select account_id from public.profiles where id = auth.uid();
$$;

create or replace function public.is_parent()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'parent' from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.is_operator()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_operator from public.profiles where id = auth.uid()), false);
$$;

create or replace function public.can_manage(p uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_parent()
     and exists (select 1 from public.profiles where id = p and account_id = public.my_account());
$$;

-- Name bleibt für die Edge Functions (vokabeln-foto, vokabeln-saetze); gemeint ist jetzt der Betreiber.
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_operator();
$$;

create or replace function public.can_see_deck(d text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_parent()
      or exists (select 1 from public.deck_access where user_id = auth.uid() and deck_id = d);
$$;

revoke all on function public.my_account(), public.is_parent(), public.is_operator(),
  public.can_manage(uuid), public.is_admin(), public.can_see_deck(text) from public, anon;
grant execute on function public.my_account(), public.is_parent(), public.is_operator(),
  public.can_manage(uuid), public.is_admin(), public.can_see_deck(text) to authenticated;

-- 7. Zugriffsregeln (alle alten Regeln, auch die *_admin, werden ersetzt)
-- accounts
drop policy if exists "accounts_read"   on public.accounts;
drop policy if exists "accounts_insert" on public.accounts;
drop policy if exists "accounts_update" on public.accounts;
create policy "accounts_read"   on public.accounts for select to authenticated using (id = public.my_account() or public.is_operator());
create policy "accounts_insert" on public.accounts for insert to authenticated with check (public.is_operator());
create policy "accounts_update" on public.accounts for update to authenticated using (public.is_operator()) with check (public.is_operator());

-- profiles
drop policy if exists "profiles_read"   on public.profiles;
drop policy if exists "profiles_admin"  on public.profiles;
drop policy if exists "profiles_update" on public.profiles;
create policy "profiles_read"   on public.profiles for select to authenticated
  using (id = auth.uid() or public.can_manage(id) or public.is_operator());
create policy "profiles_update" on public.profiles for update to authenticated
  using (public.can_manage(id)) with check (public.can_manage(id));
-- Spaltenrechte: nur display_name ist über die API änderbar. Rolle, Konto und Betreiber-Merkmal setzt
-- bis F43/F47 nur der Betreiber per SQL im Dashboard; Avatar, Farbe und Titel gehen über set_look().
revoke insert, update, delete on public.profiles from authenticated;
grant update (display_name) on public.profiles to authenticated;

-- Lernstand und Belohnungen: lesen selbst oder Eltern des Kontos; schreiben nur selbst (Regeln für insert/update/delete bleiben)
drop policy if exists "progress_read"      on public.progress;
drop policy if exists "practice_days_read" on public.practice_days;
drop policy if exists "deck_days_read"     on public.deck_days;
drop policy if exists "badges_read"        on public.badges;
create policy "progress_read"      on public.progress      for select to authenticated using (user_id    = auth.uid() or public.can_manage(user_id));
create policy "practice_days_read" on public.practice_days for select to authenticated using (profile_id = auth.uid() or public.can_manage(profile_id));
create policy "deck_days_read"     on public.deck_days     for select to authenticated using (profile_id = auth.uid() or public.can_manage(profile_id));
create policy "badges_read"        on public.badges        for select to authenticated using (profile_id = auth.uid() or public.can_manage(profile_id));

-- deck_access
drop policy if exists "deck_access_read"   on public.deck_access;
drop policy if exists "deck_access_admin"  on public.deck_access;
drop policy if exists "deck_access_insert" on public.deck_access;
drop policy if exists "deck_access_update" on public.deck_access;
drop policy if exists "deck_access_delete" on public.deck_access;
create policy "deck_access_read"   on public.deck_access for select to authenticated using (user_id = auth.uid() or public.can_manage(user_id));
create policy "deck_access_insert" on public.deck_access for insert to authenticated
  with check (public.can_manage(user_id) and public.can_see_deck(deck_id));
create policy "deck_access_update" on public.deck_access for update to authenticated
  using (public.can_manage(user_id)) with check (public.can_manage(user_id) and public.can_see_deck(deck_id));
create policy "deck_access_delete" on public.deck_access for delete to authenticated using (public.can_manage(user_id));

-- decks und vocab: lesen nach Sichtbarkeit, schreiben nur der Betreiber
drop policy if exists "decks_read"    on public.decks;
drop policy if exists "decks_admin"   on public.decks;
drop policy if exists "decks_write"   on public.decks;
drop policy if exists "vocab_read"    on public.vocab;
drop policy if exists "vocab_admin"   on public.vocab;
drop policy if exists "vocab_write"   on public.vocab;
create policy "decks_read"  on public.decks for select to authenticated using (public.can_see_deck(id));
create policy "decks_write" on public.decks for all    to authenticated using (public.is_operator()) with check (public.is_operator());
create policy "vocab_read"  on public.vocab for select to authenticated using (public.can_see_deck(deck));
create policy "vocab_write" on public.vocab for all    to authenticated using (public.is_operator()) with check (public.is_operator());

-- app_settings: lesen alle Angemeldeten, ändern nur der Betreiber
drop policy if exists "app_settings_admin"  on public.app_settings;
drop policy if exists "app_settings_update" on public.app_settings;
create policy "app_settings_update" on public.app_settings for update to authenticated
  using (public.is_operator()) with check (public.is_operator());

revoke all on public.accounts from anon;

-- 8. Neue Personen (Übergang bis F43): account_id aus den Metadaten, sonst das älteste Konto.
-- Rolle immer 'kid', is_operator immer false.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  uname text := lower(split_part(new.email, '@', 1));
  acc uuid;
begin
  begin
    acc := (new.raw_user_meta_data->>'account_id')::uuid;
  exception when others then
    acc := null;
  end;
  if acc is null or not exists (select 1 from public.accounts where id = acc) then
    select id into acc from public.accounts order by created_at, id limit 1;
  end if;
  insert into public.profiles (id, username, display_name, account_id, role, is_operator)
  values (new.id, uname, initcap(uname), acc, 'kid', false)
  on conflict (id) do nothing;
  return new;
end;
$$;

-- 9. Rangliste: nur Kinder des eigenen Kontos
drop function if exists public.ranking(date);
create or replace function public.ranking(p_today date default null)
returns table (display_name text, points bigint, week_points bigint, is_me boolean, avatar text, title text)
language sql stable security definer set search_path = public as $$
  with t as (
    select greatest(least(coalesce(p_today, current_date), current_date + 1), current_date - 1) as today
  ), pts as (
    select profile_id, datum, points from public.deck_days
    union all
    select profile_id, datum, points from public.practice_days
  )
  select p.display_name,
         coalesce(sum(x.points), 0)::bigint,
         coalesce(sum(x.points) filter (where x.datum between (select today from t) - 6 and (select today from t)), 0)::bigint,
         p.id = auth.uid(),
         p.avatar,
         p.title
  from public.profiles p
  left join pts x on x.profile_id = p.id
  where p.role = 'kid'
    and p.account_id = public.my_account()
    and auth.uid() is not null
    and exists (select 1 from public.app_settings s where s.ranking_enabled)
  group by p.id, p.display_name, p.avatar, p.title
  order by 3 desc, 2 desc, p.display_name;
$$;
revoke all on function public.ranking(date) from public, anon;
grant execute on function public.ranking(date) to authenticated;

-- Kontrolle:
-- select username, role, is_operator, account_id from public.profiles order by username;
-- Nach der Migration einmalig: Betreiber-Merkmal bei allen außer dir entfernen, z. B.
-- update public.profiles set is_operator = false where username <> 'stefan';

-- ========== Sets mit Eigentümer und Freigabe (identisch mit migration-sets-eigentuemer.sql, F42) ==========
-- Jedes Set gehört einem Konto. Bestehende Sets gehören dem ältesten Konto (Familie Berge) und bleiben privat.
-- Teilen geht auf zwei Wegen: mit benannten Konten (deck_shares, wirkt sofort, jedes Elternteil) oder für alle
-- (Antrag share_status 'requested', der Betreiber gibt frei). Premium-Sets legt nur der Betreiber an; wer sie
-- sehen darf, steht in account_decks. Lernstand, Punkte und deck_access bleiben pro Person unverändert.

-- 1. Konto-Code zum Benennen anderer Familien (8 Zeichen, ohne verwechselbare Zeichen wie 0/O, 1/I/L)
create or replace function public.gen_share_code()
returns text language plpgsql volatile as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  c text;
  i int;
begin
  loop
    c := '';
    for i in 1..8 loop
      c := c || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.accounts where share_code = c);
  end loop;
  return c;
end;
$$;
revoke all on function public.gen_share_code() from public, anon, authenticated;

alter table public.accounts add column if not exists share_code text;
update public.accounts set share_code = public.gen_share_code() where share_code is null;
alter table public.accounts alter column share_code set default public.gen_share_code();
alter table public.accounts alter column share_code set not null;
create unique index if not exists accounts_share_code_key on public.accounts (share_code);
alter table public.accounts drop constraint if exists accounts_share_code_format;
alter table public.accounts add constraint accounts_share_code_format check (share_code ~ '^[A-Z0-9]{8}$');

-- 2. Spalten an decks
alter table public.decks add column if not exists owner_account  uuid references public.accounts(id) on delete restrict;
alter table public.decks add column if not exists visibility     text not null default 'private';
alter table public.decks add column if not exists share_status   text not null default 'none';
alter table public.decks add column if not exists share_decided_at timestamptz;
alter table public.decks add column if not exists source         text;
alter table public.decks add column if not exists publisher      text;

update public.decks
set owner_account = (select id from public.accounts order by created_at, id limit 1)
where owner_account is null;
alter table public.decks alter column owner_account set not null;
create index if not exists decks_owner_idx on public.decks (owner_account);

alter table public.decks drop constraint if exists decks_visibility_check;
alter table public.decks add constraint decks_visibility_check check (visibility in ('private','shared','premium'));
alter table public.decks drop constraint if exists decks_share_status_check;
alter table public.decks add constraint decks_share_status_check check (share_status in ('none','requested','approved','rejected'));
alter table public.decks drop constraint if exists decks_source_check;
alter table public.decks add constraint decks_source_check check (source is null or source in ('licensed','own'));
alter table public.decks drop constraint if exists decks_premium_source_check;
alter table public.decks add constraint decks_premium_source_check check (visibility <> 'premium' or source is not null);
alter table public.decks drop constraint if exists decks_publisher_len;
alter table public.decks add constraint decks_publisher_len check (publisher is null or char_length(publisher) <= 80);

-- 3. Benannte Konten (Weg 1) und Freischaltungen für Premium-Sets
create table if not exists public.deck_shares (
  deck_id     text not null references public.decks(id) on delete cascade,
  account_id  uuid not null references public.accounts(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (deck_id, account_id)
);
create index if not exists deck_shares_account_idx on public.deck_shares (account_id);
alter table public.deck_shares enable row level security;

create table if not exists public.account_decks (
  account_id  uuid not null references public.accounts(id) on delete cascade,
  deck_id     text not null references public.decks(id) on delete cascade,
  source      text not null default 'manuell' check (source in ('beta','kauf','manuell')),
  valid_until timestamptz,
  created_at  timestamptz not null default now(),
  primary key (account_id, deck_id)
);
alter table public.account_decks enable row level security;

-- Fehlversuche beim Eingeben von Konto-Codes (gegen Raten). Niemand liest die Tabelle direkt.
create table if not exists public.share_attempts (
  id          bigint generated always as identity primary key,
  account_id  uuid not null references public.accounts(id) on delete cascade,
  created_at  timestamptz not null default now()
);
alter table public.share_attempts enable row level security;
revoke all on public.share_attempts from anon, authenticated;

-- 4. Sichtbarkeit (security definer, damit die Regeln nicht an den Zugriffsregeln der Tabellen hängen)
-- Ist das Set für das eigene Konto sichtbar? (ohne deck_access, das gilt nur für Kinder)
create or replace function public.deck_visible(d text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.decks k
    where k.id = d and (
      k.owner_account = public.my_account()
      or k.visibility = 'shared'
      or exists (select 1 from public.deck_shares s where s.deck_id = k.id and s.account_id = public.my_account())
      or (k.visibility = 'premium' and exists (
            select 1 from public.account_decks a
            where a.deck_id = k.id and a.account_id = public.my_account()
              and (a.valid_until is null or a.valid_until > now())))
    )
  );
$$;

-- Eltern üben und verwalten alle sichtbaren Sets; Kinder nur sichtbare Sets mit Zeile in deck_access.
create or replace function public.can_see_deck(d text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.deck_visible(d)
     and (public.is_parent()
          or exists (select 1 from public.deck_access where user_id = auth.uid() and deck_id = d));
$$;

-- Der Betreiber darf Sets mit offenem Antrag ansehen, um sie zu prüfen.
create or replace function public.can_review_deck(d text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_operator()
     and exists (select 1 from public.decks where id = d and share_status = 'requested');
$$;

-- Wörter und Set ändern: nur Eltern am eigenen Set, Premium nur der Betreiber.
create or replace function public.can_edit_deck(d text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_parent()
     and exists (select 1 from public.decks
                 where id = d and owner_account = public.my_account()
                   and (visibility <> 'premium' or public.is_operator()));
$$;

revoke all on function public.deck_visible(text), public.can_see_deck(text),
  public.can_review_deck(text), public.can_edit_deck(text) from public, anon;
grant execute on function public.deck_visible(text), public.can_see_deck(text),
  public.can_review_deck(text), public.can_edit_deck(text) to authenticated;

-- Wer darf "für alle freigeben" beantragen? Zuerst nur der Betreiber; der Schalter öffnet es später für alle Eltern.
alter table public.app_settings add column if not exists share_all_parents boolean not null default false;

-- F70 Set-Werkstatt: Starter-Sets und Angaben zum Set. starter/reviewed_at setzt nur der Betreiber (decks_guard).
alter table public.decks add column if not exists starter     boolean not null default false;
alter table public.decks add column if not exists level       text;
alter table public.decks add column if not exists topic       text;
alter table public.decks add column if not exists audience    text;
alter table public.decks add column if not exists reviewed_at timestamptz;
alter table public.decks drop constraint if exists decks_level_check;
alter table public.decks add constraint decks_level_check check (level is null or level in ('A1','A2','B1','B2'));
alter table public.decks drop constraint if exists decks_audience_check;
alter table public.decks add constraint decks_audience_check check (audience is null or audience in ('kinder','erwachsene'));
alter table public.decks drop constraint if exists decks_topic_len;
alter table public.decks add constraint decks_topic_len check (topic is null or char_length(topic) <= 60);
-- Name des Anbieters, der bei Starter-Sets angezeigt wird (leicht änderbar, nicht pro Set gespeichert).
alter table public.app_settings add column if not exists publisher_name text not null default 'Vokabelheft';
alter table public.app_settings drop constraint if exists app_settings_publisher_len;
alter table public.app_settings add constraint app_settings_publisher_len check (char_length(publisher_name) between 1 and 40);
-- Claude-Modell je Edge Function, vom Betreiber in betreiber.html einstellbar (null = Secret/Standard der Function).
alter table public.app_settings add column if not exists model_foto   text;
alter table public.app_settings add column if not exists model_saetze text;
alter table public.app_settings add column if not exists model_set    text;
alter table public.app_settings drop constraint if exists app_settings_model_fmt;
alter table public.app_settings add constraint app_settings_model_fmt check (
  (model_foto   is null or model_foto   ~ '^claude-[a-z0-9.-]{1,60}$') and
  (model_saetze is null or model_saetze ~ '^claude-[a-z0-9.-]{1,60}$') and
  (model_set    is null or model_set    ~ '^claude-[a-z0-9.-]{1,60}$'));

-- 5. Wächter für decks: Eltern dürfen nie shared/premium/source setzen, der Betreiber entscheidet über Anträge.
create or replace function public.decks_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- F90: Starter-Sets verwaltet nur der Betreiber (löschen, ändern, zurückziehen); Eltern, auch aus der Familie des Betreibers, nicht
  if tg_op in ('UPDATE', 'DELETE') and not public.is_operator() and auth.uid() is not null then
    if old.starter then raise exception 'Starter-Sets verwaltet der Betreiber.' using errcode = '42501'; end if;
  end if;

  if tg_op = 'DELETE' then
    if exists (select 1 from public.deck_access da join public.profiles p on p.id = da.user_id
               where da.deck_id = old.id and p.account_id <> old.owner_account) then
      raise exception 'Das Set wird noch von einer anderen Familie benutzt.' using errcode = '23503';
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' and new.owner_account is null then
    new.owner_account := coalesce(public.my_account(), (select id from public.accounts order by created_at, id limit 1));
  end if;

  if not public.is_operator() and auth.uid() is not null then
    if tg_op = 'INSERT' then
      if new.visibility <> 'private' or new.share_status <> 'none' or new.source is not null
         or new.publisher is not null or new.share_decided_at is not null
         or new.starter or new.reviewed_at is not null then
        raise exception 'Neue Sets sind zuerst privat.' using errcode = '42501';
      end if;
    else
      if new.owner_account is distinct from old.owner_account
         or new.source is distinct from old.source
         or new.publisher is distinct from old.publisher
         or new.share_decided_at is distinct from old.share_decided_at
         or new.starter is distinct from old.starter
         or new.reviewed_at is distinct from old.reviewed_at then
        raise exception 'Das darfst du nicht ändern.' using errcode = '42501';
      end if;
      -- Sichtbarkeit nur indirekt über share_status; einzig "von shared zurück auf private" (Zurückziehen) ist erlaubt
      if new.visibility is distinct from old.visibility and not (old.visibility = 'shared' and new.visibility = 'private') then
        raise exception 'Das Set für alle freigeben kann nur der Betreiber.' using errcode = '42501';
      end if;
      if new.share_status is distinct from old.share_status then
        if new.share_status not in ('none', 'requested') or (new.share_status = 'requested' and old.share_status = 'approved') then
          raise exception 'Diesen Stand setzt der Betreiber.' using errcode = '42501';
        end if;
        if new.share_status = 'requested' and not exists (select 1 from public.app_settings where share_all_parents) then
          raise exception 'Für alle freigeben kann zurzeit nur der Betreiber.' using errcode = '42501';
        end if;
      end if;
    end if;
  end if;

  -- Einheitliche Folgen (für alle): Premium kennt keinen Antrag; Freigabe macht ein Set sichtbar, alles andere privat.
  if new.visibility = 'premium' then
    new.share_status := 'none';
  elsif new.share_status = 'approved' then
    new.visibility := 'shared';
  else
    new.visibility := 'private';
  end if;
  if new.visibility <> 'premium' then
    new.source := null; new.publisher := null;
  end if;
  -- F70: Starter-Set kann nur ein für alle freigegebenes Set sein
  if new.visibility <> 'shared' then new.starter := false; end if;
  if tg_op = 'UPDATE' and new.share_status is distinct from old.share_status and new.share_status in ('approved', 'rejected') then
    new.share_decided_at := now();
  end if;
  return new;
end;
$$;
drop trigger if exists decks_guard_trg on public.decks;
create trigger decks_guard_trg before insert or update or delete on public.decks
  for each row execute function public.decks_guard();

-- 6. Funktionen für das Teilen mit benannten Konten
-- Teilt ein eigenes Set mit der Familie, der der Konto-Code gehört. Gibt 'ok', 'unbekannt', 'selbst' oder 'gesperrt' zurück
-- (kein Fehler, damit der Fehlversuch gezählt bleibt). Ab 10 Fehlversuchen pro Stunde gesperrt.
create or replace function public.share_deck_with_code(p_deck text, p_code text)
returns text language plpgsql security definer set search_path = public as $$
declare
  acc uuid := public.my_account();
  tgt uuid;
begin
  if not public.is_parent() then raise exception 'Nur Eltern dürfen Sets teilen.' using errcode = '42501'; end if;
  if not public.can_edit_deck(p_deck) then raise exception 'Das ist nicht dein Set.' using errcode = '42501'; end if;
  if exists (select 1 from public.decks where id = p_deck and visibility = 'premium') then
    raise exception 'Premium-Sets können nicht geteilt werden.' using errcode = '42501';
  end if;
  if exists (select 1 from public.decks where id = p_deck and starter) and not public.is_operator() then
    raise exception 'Starter-Sets verwaltet der Betreiber.' using errcode = '42501';
  end if;
  delete from public.share_attempts where created_at < now() - interval '1 day';
  if (select count(*) from public.share_attempts where account_id = acc and created_at > now() - interval '1 hour') >= 10 then
    return 'gesperrt';
  end if;
  select id into tgt from public.accounts where share_code = upper(btrim(p_code));
  if tgt is null then
    insert into public.share_attempts (account_id) values (acc);
    return 'unbekannt';
  end if;
  if tgt = acc then return 'selbst'; end if;
  insert into public.deck_shares (deck_id, account_id) values (p_deck, tgt) on conflict do nothing;
  return 'ok';
end;
$$;

-- Wer hat das eigene Set bekommen? Code und Familienname (F84). Der Eigentümer bleibt für Empfänger anonym, umgekehrt sieht der Eigentümer den Namen.
drop function if exists public.deck_shares_of(text);
create or replace function public.deck_shares_of(p_deck text)
returns table (account_id uuid, share_code text, created_at timestamptz, name text)
language sql stable security definer set search_path = public as $$
  select s.account_id, a.share_code, s.created_at, a.name
  from public.deck_shares s
  join public.accounts a on a.id = s.account_id
  where s.deck_id = p_deck and public.can_edit_deck(p_deck)
  order by s.created_at;
$$;

-- F84: Eltern geben ihrer Familie einen Namen (accounts_update ist sonst nur für den Betreiber).
create or replace function public.rename_account(p_name text)
returns text language plpgsql security definer set search_path = public as $$
declare n text := btrim(coalesce(p_name, ''));
begin
  if not public.is_parent() then raise exception 'nur Eltern'; end if;
  if char_length(n) < 1 or char_length(n) > 60 then raise exception 'Name muss 1 bis 60 Zeichen haben'; end if;
  update public.accounts set name = n where id = public.my_account();
  return n;
end;
$$;
revoke all on function public.rename_account(text) from public, anon;
grant execute on function public.rename_account(text) to authenticated;

revoke all on function public.share_deck_with_code(text, text), public.deck_shares_of(text) from public, anon;
grant execute on function public.share_deck_with_code(text, text), public.deck_shares_of(text) to authenticated;

-- 7. Zugriffsregeln
-- decks
drop policy if exists "decks_read"   on public.decks;
drop policy if exists "decks_write"  on public.decks;
drop policy if exists "decks_insert" on public.decks;
drop policy if exists "decks_update" on public.decks;
drop policy if exists "decks_delete" on public.decks;
create policy "decks_read" on public.decks for select to authenticated
  using (public.can_see_deck(id) or public.can_review_deck(id));
create policy "decks_insert" on public.decks for insert to authenticated
  with check (public.is_parent() and owner_account = public.my_account());
create policy "decks_update" on public.decks for update to authenticated
  using (public.can_edit_deck(id) or public.can_review_deck(id))
  with check ((public.is_parent() and owner_account = public.my_account()) or public.is_operator());
create policy "decks_delete" on public.decks for delete to authenticated
  using (public.can_edit_deck(id));

-- vocab
drop policy if exists "vocab_read"  on public.vocab;
drop policy if exists "vocab_write" on public.vocab;
create policy "vocab_read"  on public.vocab for select to authenticated
  using (public.can_see_deck(deck) or public.can_review_deck(deck));
create policy "vocab_write" on public.vocab for all    to authenticated
  using (public.can_edit_deck(deck)) with check (public.can_edit_deck(deck));

-- deck_shares: Eigentümer und Empfänger lesen, beide dürfen löschen (Empfänger: "nicht mehr anzeigen").
-- Angelegt wird nur über share_deck_with_code().
drop policy if exists "deck_shares_read"   on public.deck_shares;
drop policy if exists "deck_shares_delete" on public.deck_shares;
create policy "deck_shares_read" on public.deck_shares for select to authenticated
  using (public.is_parent() and (account_id = public.my_account() or public.can_edit_deck(deck_id)));
create policy "deck_shares_delete" on public.deck_shares for delete to authenticated
  using (public.is_parent() and (account_id = public.my_account() or public.can_edit_deck(deck_id)));
revoke insert, update on public.deck_shares from authenticated;

-- account_decks: Konto liest eigene Zeilen, nur der Betreiber schreibt
drop policy if exists "account_decks_read"  on public.account_decks;
drop policy if exists "account_decks_write" on public.account_decks;
create policy "account_decks_read"  on public.account_decks for select to authenticated
  using ((public.is_parent() and account_id = public.my_account()) or public.is_operator());
create policy "account_decks_write" on public.account_decks for all to authenticated
  using (public.is_operator()) with check (public.is_operator());

revoke all on public.deck_shares, public.account_decks from anon;

-- Kontrolle:
-- select id, owner_account, visibility, share_status from public.decks;
-- select name, share_code from public.accounts;

-- ========== Kind in anderes Konto verschieben (identisch mit migration-person-verschieben.sql, F72) ===
create or replace function public.move_person(p_person uuid, p_target uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  src uuid;
  removed text[];
  kept int;
  left_groups int;
begin
  if not public.is_operator() then raise exception 'Nur der Betreiber darf Personen verschieben.' using errcode = '42501'; end if;
  select account_id into src from public.profiles where id = p_person and role = 'kid';
  if not found then raise exception 'Nur Kinder können verschoben werden.' using errcode = '22023'; end if;
  if not exists (select 1 from public.accounts where id = p_target and type = 'family') then
    raise exception 'Das Zielkonto muss eine Familie sein.' using errcode = '22023';
  end if;
  if src = p_target then raise exception 'Das Kind ist schon in diesem Konto.' using errcode = '22023'; end if;

  with gone as (
    delete from public.deck_access da
    where da.user_id = p_person
      and not exists (
        select 1 from public.decks k
        where k.id = da.deck_id and (
          k.owner_account = p_target
          or k.visibility = 'shared'
          or exists (select 1 from public.deck_shares s where s.deck_id = k.id and s.account_id = p_target)
          or (k.visibility = 'premium' and exists (
                select 1 from public.account_decks a
                where a.deck_id = k.id and a.account_id = p_target
                  and (a.valid_until is null or a.valid_until > now())))
        ))
    returning da.deck_id
  )
  select coalesce(array_agg(coalesce(k.name, g.deck_id) order by coalesce(k.name, g.deck_id)), '{}')
    into removed from gone g left join public.decks k on k.id = g.deck_id;

  select count(*) into kept from public.deck_access where user_id = p_person;
  with l as (delete from public.rank_group_members where profile_id = p_person returning 1) select count(*) into left_groups from l;
  update public.profiles set account_id = p_target where id = p_person;
  return jsonb_build_object('removed', to_jsonb(removed), 'kept', kept, 'groups', left_groups);
end;
$$;
revoke all on function public.move_person(uuid, uuid) from public, anon;
grant execute on function public.move_person(uuid, uuid) to authenticated;

-- ========== Registrierung mit Einladungscode (identisch mit migration-registrierung.sql, F43) ==========
-- Eltern und Einzelpersonen registrieren sich mit einem Einladungscode selbst und bekommen ein eigenes Konto.
-- Kinder und weitere Eltern legt die Edge Function "personen" an (mit app_metadata, das ein Browser nicht setzen kann).
-- Wer ohne gültigen Code und ohne app_metadata einen Benutzer anlegen will (auch direkt über die Auth-API), scheitert im Trigger.
-- Danach ist "Sign ups" im Supabase-Dashboard sicher einschaltbar. Ohne Einwilligungshaken (user_metadata.consent) gibt es kein Konto.

-- 1. Einladungscodes
create table if not exists public.invites (
  code        text primary key check (code ~ '^VOKA-[A-Z0-9]{4}-[A-Z0-9]{4}$'),
  kind        text not null default 'family' check (kind in ('family','single')),
  account_id  uuid references public.accounts(id) on delete cascade,   -- gesetzt = Eltern-Code für dieses Konto, leer = legt ein neues Konto an
  plan        text not null default 'beta' check (plan ~ '^[a-z0-9_]{1,24}$'),
  max_uses    int  not null default 1 check (max_uses between 1 and 1000),
  uses        int  not null default 0 check (uses >= 0),
  expires_at  timestamptz,
  note        text check (note is null or char_length(note) <= 120),
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  revoked     boolean not null default false
);
alter table public.invites enable row level security;
revoke all on public.invites from anon, authenticated;
grant select on public.invites to authenticated;
drop policy if exists "invites_read" on public.invites;
create policy "invites_read" on public.invites for select to authenticated
  using (public.is_operator() or (public.is_parent() and account_id = public.my_account()));
-- Schreiben nur über create_invite / revoke_invite / handle_new_user (security definer).

alter table public.accounts add column if not exists invite_code text;   -- mit welchem Code das Konto entstand (für die Betreiber-Liste)
alter table public.profiles add column if not exists consent_version text;   -- F44: Version des Datenschutztextes bei der Einwilligung (z. B. 2026-12-22)
alter table public.profiles add column if not exists consent_at timestamptz;   -- Einwilligung (Haken bei der Registrierung); bestehende Personen leer
-- Spalte nur lesbar, nicht änderbar (die Spaltenrechte auf profiles bleiben bei display_name, siehe F41).

-- 2. Code erzeugen: VOKA-XXXX-XXXX aus 31 eindeutigen Zeichen (ohne 0/O, 1/I, L)
create or replace function public.gen_invite_code()
returns text language plpgsql volatile as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  c text; i int;
begin
  loop
    c := 'VOKA-';
    for i in 1..8 loop
      c := c || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
      if i = 4 then c := c || '-'; end if;
    end loop;
    exit when not exists (select 1 from public.invites where code = c);
  end loop;
  return c;
end;
$$;
revoke all on function public.gen_invite_code() from public, anon, authenticated;

-- 3. Code anlegen. Betreiber: Konto-Code (family/single) mit beliebiger Nutzungszahl, oder Eltern-Code für das eigene Konto.
-- Eltern: nur Eltern-Code für das eigene Konto (eine Nutzung, höchstens 14 Tage, höchstens 10 offene).
create or replace function public.create_invite(p_kind text, p_max_uses int default 1, p_days int default 30, p_note text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  me_acc uuid := public.my_account();
  op boolean := public.is_operator();
  c text; acc uuid := null; k text; plan_ text := 'beta'; days int := p_days; v_uses int := coalesce(p_max_uses, 1);
begin
  if auth.uid() is null or not public.is_parent() then raise exception 'Nur für Eltern.'; end if;
  if p_kind = 'parent' then
    acc := me_acc;
    select type, plan into k, plan_ from public.accounts where id = acc;
    if not op then
      v_uses := 1; days := least(coalesce(nullif(days, 0), 14), 14);
      if (select count(*) from public.invites where account_id = acc and not revoked and uses < max_uses
            and (expires_at is null or expires_at > now())) >= 10 then
        raise exception 'Du hast schon 10 offene Codes. Widerrufe zuerst einen.';
      end if;
    end if;
  elsif p_kind in ('family','single') then
    if not op then raise exception 'Nur der Betreiber legt neue Konten an.'; end if;
    k := p_kind;
  else
    raise exception 'Unbekannte Art.';
  end if;
  if v_uses < 1 or v_uses > 1000 then raise exception 'Nutzungen: 1 bis 1000.'; end if;
  insert into public.invites (code, kind, account_id, plan, max_uses, expires_at, note, created_by)
  values (public.gen_invite_code(), k, acc, plan_, v_uses,
          case when days is null or days <= 0 then null else now() + make_interval(days => least(days, 365)) end,
          nullif(btrim(p_note), ''), auth.uid())
  returning code into c;
  return c;
end;
$$;
revoke all on function public.create_invite(text, int, int, text) from public, anon;
grant execute on function public.create_invite(text, int, int, text) to authenticated;

create or replace function public.revoke_invite(p_code text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_parent() then raise exception 'Nur für Eltern.'; end if;
  update public.invites set revoked = true
  where code = upper(btrim(p_code)) and (public.is_operator() or account_id = public.my_account());
end;
$$;
revoke all on function public.revoke_invite(text) from public, anon;
grant execute on function public.revoke_invite(text) to authenticated;

-- 4. Prüfen, ob ein Code gilt (für die Registrierungsseite, auch ohne Anmeldung). Gibt nur die Art preis:
-- 'family', 'single' (neues Konto) oder 'parent' (Beitritt zu einem bestehenden Konto), sonst null.
create or replace function public.check_invite(p_code text)
returns text language sql stable security definer set search_path = public as $$
  select case when account_id is not null then 'parent' else kind end
  from public.invites
  where code = upper(btrim(p_code)) and not revoked and uses < max_uses and (expires_at is null or expires_at > now());
$$;
revoke all on function public.check_invite(text) from public;
grant execute on function public.check_invite(text) to anon, authenticated;

-- 5. Welche der Benutzernamen sind schon vergeben? (für Vorschläge wie clara2; nur Eltern)
create or replace function public.usernames_taken(p_names text[])
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(username), '{}') from public.profiles
  where public.is_parent() and username = any (p_names);
$$;
revoke all on function public.usernames_taken(text[]) from public, anon;
grant execute on function public.usernames_taken(text[]) to authenticated;

-- F76: Der Auth-Dienst legt app_metadata beim Anlegen eines Benutzers erst NACH dem Insert in auth.users an, der Trigger sah sie also nicht
-- ("Registrierung nur mit Einladungscode"). Darum meldet die Edge Function ein Kind vorher hier an (nur Service-Schlüssel, kein Zugriff für Browser)
-- und gibt dem Benutzer ein Einmal-Kennzeichen (user_metadata.kid_nonce) mit, das der Trigger gegen diese Zeile prüft.
create table if not exists public.kid_pending (
  email      text primary key,
  nonce      text not null,
  account_id uuid not null references public.accounts(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.kid_pending enable row level security;
revoke all on public.kid_pending from public, anon, authenticated;

-- 6. Neue Benutzer. Zwei Wege, unterschieden an den App-Metadaten (setzt nur der Service-Schlüssel, nie ein Browser):
--  a) app_metadata.account_id + role ('kid'|'parent'): von der Edge Function angelegt, kein Code nötig.
--  b) user_metadata.invite_code (+ consent = true): Selbstregistrierung, Rolle immer 'parent', nie Betreiber.
-- Sonst bricht die Anlage ab (kein Benutzer entsteht). Der alte Weg "ältestes Konto" (F41) ist weg.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  am jsonb := coalesce(new.raw_app_meta_data, '{}'::jsonb);
  um jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  local_part text := lower(split_part(new.email, '@', 1));
  base text; uname text; n int := 1;
  dname text; pend public.kid_pending; acc uuid; r text; v_code text; inv public.invites; consent timestamptz := null; cver text := null;
begin
  -- F76: Kind aus der Edge Function: Zeile in kid_pending + passendes Einmal-Kennzeichen (5 Minuten gültig)
  delete from public.kid_pending where created_at < now() - interval '1 hour';
  delete from public.kid_pending
  where email = lower(new.email) and nonce = coalesce(um->>'kid_nonce', '') and created_at > now() - interval '5 minutes'
  returning * into pend;
  if pend.email is not null then am := jsonb_build_object('account_id', pend.account_id::text, 'role', 'kid'); end if;
  dname := nullif(btrim(left(coalesce(um->>'display_name', ''), 40)), '');
  if am ? 'account_id' then
    r := am->>'role';
    if r is null or r not in ('kid','parent') then raise exception 'Rolle fehlt oder ist ungültig.'; end if;
    begin acc := (am->>'account_id')::uuid; exception when others then acc := null; end;
    if acc is null or not exists (select 1 from public.accounts where id = acc) then raise exception 'Konto nicht gefunden.'; end if;
    if r = 'kid' and exists (select 1 from public.accounts where id = acc and type = 'single') then raise exception 'Ein Einzelkonto hat keine Kinder.'; end if;
    uname := local_part;
  else
    v_code := upper(btrim(coalesce(um->>'invite_code', '')));
    if v_code = '' then raise exception 'Registrierung nur mit Einladungscode.'; end if;
    if lower(new.email) like '%.local' then raise exception 'Bitte eine echte E-Mail-Adresse angeben.'; end if;
    if coalesce(um->>'consent', '') <> 'true' then raise exception 'Einwilligung fehlt.'; end if;
    update public.invites set uses = uses + 1
    where invites.code = v_code and not revoked and uses < max_uses and (expires_at is null or expires_at > now())
    returning * into inv;
    if inv.code is null then raise exception 'Der Einladungscode ist ungültig oder abgelaufen.'; end if;
    r := 'parent'; consent := now();
    if (um->>'consent_version') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then cver := um->>'consent_version'; end if;   -- F44: Version des Datenschutztextes
    if dname is null then dname := initcap(local_part); end if;
    if inv.account_id is not null then
      acc := inv.account_id;
    else
      insert into public.accounts (type, name, plan, invite_code)
      values (inv.kind, case when inv.kind = 'family' then left('Familie ' || dname, 60) else left(dname, 60) end, inv.plan, inv.code)
      returning id into acc;
    end if;
    -- interner Benutzername: lokaler Teil der E-Mail, bereinigt, bei Kollision mit Zahl
    uname := regexp_replace(local_part, '[^a-z0-9_]', '', 'g');
  end if;
  base := left(coalesce(nullif(uname, ''), 'eltern'), 20);   -- F76: 20 Zeichen wie in usernameOk (vorher 18: Kinder mit 19-20 Zeichen bekamen einen gekürzten Namen)
  if char_length(base) < 3 then base := rpad(base, 3, '0'); end if;
  if r = 'kid' then
    uname := base;   -- Kinder: genau der gewählte Name, bei Kollision bricht die Anlage ab
  else
    uname := base;
    while exists (select 1 from public.profiles where username = uname) loop
      n := n + 1; uname := left(base, 18) || n::text;
    end loop;
  end if;
  insert into public.profiles (id, username, display_name, account_id, role, is_operator, consent_at, consent_version)
  values (new.id, uname, coalesce(dname, initcap(uname)), acc, r, false, consent, cver)
  on conflict (id) do nothing;
  return new;
end;
$$;

-- ========== Ranglisten-Gruppen (identisch mit migration-ranglisten-gruppen.sql, F30; ohne die einmalige Datenübernahme) ==========
create table if not exists public.rank_groups (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(btrim(name)) between 1 and 30),
  owner_account uuid not null references public.accounts(id) on delete cascade,
  deck_id       text references public.decks(id) on delete set null,
  enabled       boolean not null default true,
  join_code     text not null unique check (join_code ~ '^[A-Z0-9]{8}$'),
  created_at    timestamptz not null default now()
);
create table if not exists public.rank_group_members (
  group_id   uuid not null references public.rank_groups(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  added_at   timestamptz not null default now(),
  primary key (group_id, profile_id)
);
create index if not exists rank_group_members_profile on public.rank_group_members (profile_id);
alter table public.rank_groups enable row level security;
alter table public.rank_group_members enable row level security;
revoke all on public.rank_groups, public.rank_group_members from anon, authenticated;
-- Nur der Betreiber darf lesen (Moderation, Oberfläche dazu mit F47). Schreiben nie direkt.
grant select on public.rank_groups, public.rank_group_members to authenticated;
drop policy if exists "rank_groups_operator" on public.rank_groups;
create policy "rank_groups_operator" on public.rank_groups for select to authenticated using (public.is_operator());
drop policy if exists "rank_group_members_operator" on public.rank_group_members;
create policy "rank_group_members_operator" on public.rank_group_members for select to authenticated using (public.is_operator());

create or replace function public.gen_group_code()
returns text language plpgsql volatile as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  c text; i int;
begin
  loop
    c := '';
    for i in 1..8 loop c := c || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1); end loop;
    exit when not exists (select 1 from public.rank_groups where join_code = c);
  end loop;
  return c;
end;
$$;
revoke all on function public.gen_group_code() from public, anon, authenticated;

-- Grenzen der Beta (rules.js: GROUP_MAX_MEMBERS, GROUP_MAX_PER_ACCOUNT; später pro Tarif, F46)
-- Darf die angemeldete Person die Gruppe verwalten (Elternteil des Eigentümerkontos oder Betreiber)?
create or replace function public.group_owner(p_group uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_parent() and exists (
    select 1 from public.rank_groups g
    where g.id = p_group and (g.owner_account = public.my_account() or public.is_operator()));
$$;
-- Hat das eigene Konto etwas mit der Gruppe zu tun (Eigentümer oder mit mindestens einer Person Mitglied)?
create or replace function public.group_involved(p_group uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.rank_groups g where g.id = p_group and g.owner_account = public.my_account())
      or exists (select 1 from public.rank_group_members m join public.profiles p on p.id = m.profile_id
                 where m.group_id = p_group and p.account_id = public.my_account());
$$;
revoke all on function public.group_owner(uuid), public.group_involved(uuid) from public, anon;
grant execute on function public.group_owner(uuid), public.group_involved(uuid) to authenticated;

-- Gruppe anlegen. p_profiles = eigene Personen, die gleich Mitglied werden (z. B. alle Kinder).
create or replace function public.create_rank_group(p_name text, p_deck text default null, p_profiles uuid[] default '{}')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  acc uuid := public.my_account();
  gid uuid; pid uuid; nm text := btrim(coalesce(p_name, ''));
begin
  if not public.is_parent() then raise exception 'Nur Eltern legen Ranglisten an.' using errcode = '42501'; end if;
  if char_length(nm) < 1 or char_length(nm) > 30 then raise exception 'Der Name braucht 1 bis 30 Zeichen.' using errcode = '22023'; end if;
  if (select count(*) from public.rank_groups where owner_account = acc) >= 5 then
    raise exception 'Ein Konto kann höchstens 5 Ranglisten haben.' using errcode = '54000';
  end if;
  if p_deck is not null and not public.can_see_deck(p_deck) then raise exception 'Dieses Set ist nicht sichtbar.' using errcode = '42501'; end if;
  if coalesce(array_length(p_profiles, 1), 0) > 30 then raise exception 'Höchstens 30 Mitglieder.' using errcode = '54000'; end if;
  insert into public.rank_groups (name, owner_account, deck_id, join_code)
  values (nm, acc, p_deck, public.gen_group_code()) returning id into gid;
  foreach pid in array coalesce(p_profiles, '{}') loop
    if not public.can_manage(pid) then raise exception 'Das ist nicht deine Person.' using errcode = '42501'; end if;
    insert into public.rank_group_members (group_id, profile_id) values (gid, pid) on conflict do nothing;
  end loop;
  return gid;
end;
$$;

create or replace function public.update_rank_group(p_group uuid, p_name text, p_deck text, p_enabled boolean)
returns void language plpgsql security definer set search_path = public as $$
declare nm text := btrim(coalesce(p_name, ''));
begin
  if not public.group_owner(p_group) then raise exception 'Das ist nicht deine Rangliste.' using errcode = '42501'; end if;
  if char_length(nm) < 1 or char_length(nm) > 30 then raise exception 'Der Name braucht 1 bis 30 Zeichen.' using errcode = '22023'; end if;
  if p_deck is not null and not public.can_see_deck(p_deck) then raise exception 'Dieses Set ist nicht sichtbar.' using errcode = '42501'; end if;
  update public.rank_groups set name = nm, deck_id = p_deck, enabled = coalesce(p_enabled, enabled) where id = p_group;
end;
$$;

create or replace function public.delete_rank_group(p_group uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.group_owner(p_group) then raise exception 'Das ist nicht deine Rangliste.' using errcode = '42501'; end if;
  delete from public.rank_groups where id = p_group;
end;
$$;

create or replace function public.regenerate_group_code(p_group uuid)
returns text language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not public.group_owner(p_group) then raise exception 'Das ist nicht deine Rangliste.' using errcode = '42501'; end if;
  c := public.gen_group_code();
  update public.rank_groups set join_code = c where id = p_group;
  return c;
end;
$$;

-- Mitglied hinzufügen oder entfernen.
-- Hinzufügen: nur eigene Personen, und nur in Gruppen, mit denen das Konto etwas zu tun hat (Beitritt fremder Gruppen läuft über den Code).
-- Entfernen: eigene Personen jederzeit; der Eigentümer zusätzlich jedes Mitglied.
create or replace function public.set_group_member(p_group uuid, p_profile uuid, p_in boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_parent() then raise exception 'Nur für Eltern.' using errcode = '42501'; end if;
  if p_in then
    if not public.can_manage(p_profile) then raise exception 'Das ist nicht deine Person.' using errcode = '42501'; end if;
    if not public.group_involved(p_group) then raise exception 'Du kennst diese Rangliste nicht. Tritt mit dem Code bei.' using errcode = '42501'; end if;
    if not exists (select 1 from public.rank_group_members where group_id = p_group and profile_id = p_profile)
       and (select count(*) from public.rank_group_members where group_id = p_group) >= 30 then
      raise exception 'Die Rangliste ist voll (30 Mitglieder).' using errcode = '54000';
    end if;
    insert into public.rank_group_members (group_id, profile_id) values (p_group, p_profile) on conflict do nothing;
  else
    if not (public.can_manage(p_profile) or public.group_owner(p_group)) then raise exception 'Das darfst du nicht.' using errcode = '42501'; end if;
    delete from public.rank_group_members where group_id = p_group and profile_id = p_profile;
  end if;
end;
$$;

-- Code prüfen (Schritt 1 des Beitritts): gibt {status, name} zurück. status = 'ok' | 'unbekannt' | 'gesperrt'.
-- Fehlversuche zählen wie bei share_deck_with_code (10 pro Stunde und Konto).
create or replace function public.rank_group_preview(p_code text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  acc uuid := public.my_account();
  g public.rank_groups;
begin
  if not public.is_parent() then raise exception 'Nur Eltern treten Ranglisten bei.' using errcode = '42501'; end if;
  delete from public.share_attempts where created_at < now() - interval '1 day';
  if (select count(*) from public.share_attempts where account_id = acc and created_at > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('status', 'gesperrt');
  end if;
  select * into g from public.rank_groups where join_code = upper(btrim(coalesce(p_code, '')));
  if g.id is null then
    insert into public.share_attempts (account_id) values (acc);
    return jsonb_build_object('status', 'unbekannt');
  end if;
  return jsonb_build_object('status', 'ok', 'name', g.name,
    'deck', (select name from public.decks where id = g.deck_id), 'members', (select count(*) from public.rank_group_members where group_id = g.id));
end;
$$;

-- Beitritt (Schritt 2): die gewählten eigenen Personen werden Mitglied. Gibt 'ok', 'unbekannt', 'gesperrt' oder 'voll' zurück.
create or replace function public.join_group_by_code(p_code text, p_profiles uuid[])
returns text language plpgsql security definer set search_path = public as $$
declare
  acc uuid := public.my_account();
  g public.rank_groups; pid uuid; added int := 0;
begin
  if not public.is_parent() then raise exception 'Nur Eltern treten Ranglisten bei.' using errcode = '42501'; end if;
  delete from public.share_attempts where created_at < now() - interval '1 day';
  if (select count(*) from public.share_attempts where account_id = acc and created_at > now() - interval '1 hour') >= 10 then return 'gesperrt'; end if;
  select * into g from public.rank_groups where join_code = upper(btrim(coalesce(p_code, '')));
  if g.id is null then
    insert into public.share_attempts (account_id) values (acc);
    return 'unbekannt';
  end if;
  if coalesce(array_length(p_profiles, 1), 0) = 0 then raise exception 'Wähle mindestens eine Person.' using errcode = '22023'; end if;
  foreach pid in array p_profiles loop
    if not public.can_manage(pid) then raise exception 'Das ist nicht deine Person.' using errcode = '42501'; end if;
  end loop;
  -- Platz prüfen (nur wirklich neue Mitglieder zählen)
  if (select count(*) from public.rank_group_members where group_id = g.id)
     + (select count(distinct x) from unnest(p_profiles) x where not exists (select 1 from public.rank_group_members where group_id = g.id and profile_id = x)) > 30 then
    return 'voll';
  end if;
  foreach pid in array p_profiles loop
    insert into public.rank_group_members (group_id, profile_id) values (g.id, pid) on conflict do nothing;
  end loop;
  return 'ok';
end;
$$;

-- Gruppen für die Verwaltung: alle, die dem Konto gehören oder in denen eigene Personen Mitglied sind.
-- Den Gruppen-Code sieht nur das Eigentümerkonto.
create or replace function public.rank_groups_of_account()
returns table (id uuid, name text, deck_id text, enabled boolean, join_code text, is_owner boolean, member_count bigint)
language sql stable security definer set search_path = public as $$
  select g.id, g.name, g.deck_id, g.enabled,
         case when g.owner_account = public.my_account() then g.join_code end,
         g.owner_account = public.my_account(),
         (select count(*) from public.rank_group_members m where m.group_id = g.id)
  from public.rank_groups g
  where public.is_parent() and public.group_involved(g.id)
  order by g.created_at, g.name;
$$;

-- Mitglieder für die Verwaltung. Eigentümerkonto: alle (mit profile_id zum Entfernen). Andere Konten: nur die eigenen Personen.
create or replace function public.rank_group_members_of(p_group uuid)
returns table (profile_id uuid, display_name text, role text, is_mine boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.display_name, p.role, p.account_id = public.my_account()
  from public.rank_group_members m join public.profiles p on p.id = m.profile_id
  where public.is_parent() and public.group_involved(p_group) and m.group_id = p_group
    and (p.account_id = public.my_account()
         or exists (select 1 from public.rank_groups g where g.id = p_group and g.owner_account = public.my_account()))
  order by p.display_name;
$$;

-- Gruppen, in denen die angemeldete Person selbst Mitglied ist (nur eingeschaltete). Für die Kinder-App.
create or replace function public.my_rank_groups()
returns table (id uuid, name text, deck_name text, member_count bigint)
language sql stable security definer set search_path = public as $$
  select g.id, g.name, d.name,
         (select count(*) from public.rank_group_members x where x.group_id = g.id)
  from public.rank_groups g
  join public.rank_group_members m on m.group_id = g.id and m.profile_id = auth.uid()
  left join public.decks d on d.id = g.deck_id
  where g.enabled and auth.uid() is not null
  order by g.name, g.created_at;
$$;

-- Rangliste einer Gruppe: nur für Mitglieder, nur wenn die Gruppe eingeschaltet ist.
-- Mit Set zählen nur die Wortpunkte dieses Sets (deck_days, ohne Tagesbonus), sonst wie bisher deck_days + Tagesbonus.
drop function if exists public.ranking(date);
drop function if exists public.ranking(uuid, date);
create or replace function public.ranking(p_group uuid, p_today date default null)
returns table (display_name text, points bigint, week_points bigint, is_me boolean, avatar text, title text)
language sql stable security definer set search_path = public as $$
  with t as (
    select greatest(least(coalesce(p_today, current_date), current_date + 1), current_date - 1) as today
  ), g as (
    select gr.id, gr.deck_id from public.rank_groups gr
    where gr.id = p_group and gr.enabled and auth.uid() is not null
      and exists (select 1 from public.rank_group_members me where me.group_id = gr.id and me.profile_id = auth.uid())
  ), pts as (
    select d.profile_id, d.datum, d.points from public.deck_days d, g where g.deck_id is null or d.deck_id = g.deck_id
    union all
    select x.profile_id, x.datum, x.points from public.practice_days x, g where g.deck_id is null
  )
  select p.display_name,
         coalesce(sum(x.points), 0)::bigint,
         coalesce(sum(x.points) filter (where x.datum between (select today from t) - 6 and (select today from t)), 0)::bigint,
         p.id = auth.uid(),
         p.avatar,
         p.title
  from g
  join public.rank_group_members m on m.group_id = g.id
  join public.profiles p on p.id = m.profile_id
  left join pts x on x.profile_id = p.id
  group by p.id, p.display_name, p.avatar, p.title
  order by 3 desc, 2 desc, p.display_name;
$$;

revoke all on function public.create_rank_group(text, text, uuid[]), public.update_rank_group(uuid, text, text, boolean),
  public.delete_rank_group(uuid), public.regenerate_group_code(uuid), public.set_group_member(uuid, uuid, boolean),
  public.rank_group_preview(text), public.join_group_by_code(text, uuid[]), public.rank_groups_of_account(),
  public.rank_group_members_of(uuid), public.my_rank_groups(), public.ranking(uuid, date) from public, anon;
grant execute on function public.create_rank_group(text, text, uuid[]), public.update_rank_group(uuid, text, text, boolean),
  public.delete_rank_group(uuid), public.regenerate_group_code(uuid), public.set_group_member(uuid, uuid, boolean),
  public.rank_group_preview(text), public.join_group_by_code(text, uuid[]), public.rank_groups_of_account(),
  public.rank_group_members_of(uuid), public.my_rank_groups(), public.ranking(uuid, date) to authenticated;

-- ========== Leere Konten löschen (identisch mit migration-leere-konten.sql, F85; ohne die einmalige Aufräumung) ==========
-- Es bleibt stehen, wenn ihm noch Sets oder Ranglisten gehören (dort hängen Lernstand und Mitglieder anderer Familien dran).
-- Keine Änderung an Tabellen oder Zugriffsregeln.

create or replace function public.drop_empty_account()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and old.account_id is not distinct from new.account_id then return null; end if;
  delete from public.accounts a
  where a.id = old.account_id
    and not exists (select 1 from public.profiles p where p.account_id = a.id)
    and not exists (select 1 from public.decks d where d.owner_account = a.id)
    and not exists (select 1 from public.rank_groups g where g.owner_account = a.id);
  return null;
end;
$$;
revoke all on function public.drop_empty_account() from public, anon, authenticated;

drop trigger if exists profiles_drop_empty_account on public.profiles;
create trigger profiles_drop_empty_account
  after delete or update of account_id on public.profiles
  for each row execute function public.drop_empty_account();

-- ========== F44b: Inaktive Konten (identisch mit migration-inaktive-konten.sql) ==========
alter table public.accounts add column if not exists inactive_notice_at timestamptz;

create or replace function public.inactive_accounts()
returns table (account_id uuid, last_activity timestamptz, notice_at timestamptz)
language sql stable security definer set search_path = public, auth
as $$
  select a.id,
    greatest(
      a.created_at,
      coalesce((select max(u.last_sign_in_at) from public.profiles p join auth.users u on u.id = p.id where p.account_id = a.id), a.created_at),
      coalesce((select max(d.datum)::timestamptz from public.practice_days d join public.profiles p on p.id = d.profile_id where p.account_id = a.id), a.created_at),
      coalesce((select max(g.last_seen) from public.progress g join public.profiles p on p.id = g.user_id where p.account_id = a.id), a.created_at)
    ),
    a.inactive_notice_at
  from public.accounts a
  where not exists (select 1 from public.profiles p where p.account_id = a.id and p.is_operator);
$$;
revoke all on function public.inactive_accounts() from public, anon, authenticated;
grant execute on function public.inactive_accounts() to service_role;

-- ========== Betreiber-Ansicht (identisch mit migration-betreiber.sql, F47) ==========
-- F47: Betreiber-Ansicht. Konten-Liste, Tarif von Hand, Funktionsfreigaben je Konto, KI-Nutzungsprotokoll,
-- Ranglisten-Moderation und globaler Schalter für die Foto-Funktion.
-- Rechte: alles Schreibende läuft über security-definer-Funktionen; der Betreiber sieht nur Zählwerte und das letzte Datum, keine Lerndaten.

-- 1. Foto-Schalter (Notbremse bei Kosten)
alter table public.app_settings add column if not exists photo_enabled boolean not null default true;

-- 2. Funktionsfreigaben je Konto (Schlüssel siehe FEATURES in rules.js)
create table if not exists public.account_features (
  account_id uuid not null references public.accounts(id) on delete cascade,
  feature    text not null check (feature ~ '^[a-z_]{1,30}$'),
  until      timestamptz,
  note       text check (note is null or char_length(note) <= 200),
  created_at timestamptz not null default now(),
  primary key (account_id, feature)
);
alter table public.account_features enable row level security;
revoke all on public.account_features from anon, authenticated;
grant select on public.account_features to authenticated;
drop policy if exists account_features_read on public.account_features;
create policy account_features_read on public.account_features for select to authenticated
  using (public.is_operator() or (public.is_parent() and account_id = public.my_account()));

-- 3. KI-Nutzungsprotokoll (nur Zähler: wer, welche Funktion, welches Modell; keine Inhalte)
create table if not exists public.ai_usage (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  account_id uuid references public.accounts(id) on delete cascade,
  profile_id uuid,
  feature    text not null check (feature ~ '^[a-z_]{1,30}$'),
  model      text check (model is null or char_length(model) <= 80)
);
create index if not exists ai_usage_account_idx on public.ai_usage (account_id, created_at desc);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

-- 4. Hat die angemeldete Person die Funktion? Betreiber immer, Eltern nur mit gültiger Freigabe ihres Kontos.
create or replace function public.has_feature(p_feature text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_operator() or (
    public.is_parent() and exists (
      select 1 from public.account_features f
      where f.account_id = public.my_account() and f.feature = p_feature and (f.until is null or f.until > now())));
$$;

-- Freigegebene Funktionen des eigenen Kontos (für die Oberfläche; Betreiber bekommt die Liste seiner eigenen Zeilen)
create or replace function public.my_features()
returns text[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(f.feature order by f.feature), '{}')
  from public.account_features f
  where public.is_parent() and f.account_id = public.my_account() and (f.until is null or f.until > now());
$$;

-- Eintrag für das Protokoll; die Edge Functions rufen das mit dem Token der Person auf.
create or replace function public.log_ai_usage(p_feature text, p_model text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_parent() then return; end if;
  insert into public.ai_usage (account_id, profile_id, feature, model)
  values (public.my_account(), auth.uid(), left(coalesce(p_feature, ''), 30), left(p_model, 80));
end;
$$;

-- 5. Freigabe setzen oder entziehen (nur Betreiber)
create or replace function public.set_account_feature(p_account uuid, p_feature text, p_on boolean, p_until timestamptz default null, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_operator() then raise exception 'Nur für den Betreiber.' using errcode = '42501'; end if;
  if p_feature is null or p_feature !~ '^[a-z_]{1,30}$' then raise exception 'Ungültige Funktion.' using errcode = '22023'; end if;
  if not exists (select 1 from public.accounts where id = p_account) then raise exception 'Konto nicht gefunden.' using errcode = '22023'; end if;
  if p_on then
    insert into public.account_features (account_id, feature, until, note) values (p_account, p_feature, p_until, nullif(btrim(p_note), ''))
    on conflict (account_id, feature) do update set until = excluded.until, note = excluded.note;
  else
    delete from public.account_features where account_id = p_account and feature = p_feature;
  end if;
end;
$$;

-- 6. Tarif von Hand (wirkt erst mit F46, bis dahin nur Anzeige)
create or replace function public.set_account_plan(p_account uuid, p_plan text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_operator() then raise exception 'Nur für den Betreiber.' using errcode = '42501'; end if;
  if p_plan is null or p_plan !~ '^[a-z0-9_]{1,24}$' then raise exception 'Ungültiger Tarif.' using errcode = '22023'; end if;
  update public.accounts set plan = p_plan where id = p_account;
  if not found then raise exception 'Konto nicht gefunden.' using errcode = '22023'; end if;
end;
$$;

-- 7. Konten-Liste: nur Zählwerte und das letzte Datum (RLS zeigt dem Betreiber fremde Lernstände bewusst nicht, F41)
create or replace function public.accounts_overview()
returns table (id uuid, name text, type text, plan text, created_at timestamptz, parents int, kids int, decks int, words int,
               last_active timestamptz, ai_30d int, features text[])
language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.is_operator() then raise exception 'Nur für den Betreiber.' using errcode = '42501'; end if;
  return query
  select a.id, a.name, a.type, a.plan, a.created_at,
    (select count(*)::int from public.profiles p where p.account_id = a.id and p.role = 'parent'),
    (select count(*)::int from public.profiles p where p.account_id = a.id and p.role = 'kid'),
    (select count(*)::int from public.decks d where d.owner_account = a.id),
    (select count(*)::int from public.vocab v join public.decks d on d.id = v.deck where d.owner_account = a.id),
    greatest(
      (select max(u.last_sign_in_at) from public.profiles p join auth.users u on u.id = p.id where p.account_id = a.id),
      (select max(dd.datum)::timestamptz from public.practice_days dd join public.profiles p on p.id = dd.profile_id where p.account_id = a.id)),
    (select count(*)::int from public.ai_usage au where au.account_id = a.id and au.created_at > now() - interval '30 days'),
    coalesce((select array_agg(f.feature order by f.feature) from public.account_features f
              where f.account_id = a.id and (f.until is null or f.until > now())), '{}')
  from public.accounts a
  order by a.name;
end;
$$;

-- 8. Ranglisten-Moderation: alle Gruppen mit Eigentümer und Mitgliederzahl (ohne Beitrittscode)
create or replace function public.rank_groups_all()
returns table (id uuid, name text, owner_account uuid, owner_name text, deck_id text, enabled boolean, members int, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_operator() then raise exception 'Nur für den Betreiber.' using errcode = '42501'; end if;
  return query
  select g.id, g.name, g.owner_account, a.name, g.deck_id, g.enabled,
    (select count(*)::int from public.rank_group_members m where m.group_id = g.id), g.created_at
  from public.rank_groups g join public.accounts a on a.id = g.owner_account
  order by g.created_at desc;
end;
$$;

create or replace function public.moderate_rank_group(p_group uuid, p_enabled boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_operator() then raise exception 'Nur für den Betreiber.' using errcode = '42501'; end if;
  update public.rank_groups set enabled = coalesce(p_enabled, enabled) where id = p_group;
  if not found then raise exception 'Rangliste nicht gefunden.' using errcode = '22023'; end if;
end;
$$;

revoke all on function public.has_feature(text), public.my_features(), public.log_ai_usage(text, text),
  public.set_account_feature(uuid, text, boolean, timestamptz, text), public.set_account_plan(uuid, text),
  public.accounts_overview(), public.rank_groups_all(), public.moderate_rank_group(uuid, boolean) from public, anon;
grant execute on function public.has_feature(text), public.my_features(), public.log_ai_usage(text, text),
  public.set_account_feature(uuid, text, boolean, timestamptz, text), public.set_account_plan(uuid, text),
  public.accounts_overview(), public.rank_groups_all(), public.moderate_rank_group(uuid, boolean) to authenticated;

-- ========== Tarife mit Grenzen und Kontingenten (identisch mit migration-tarife.sql, F46a) ==========

alter table public.accounts add column if not exists plan_until timestamptz;   -- null = unbefristet

-- 1. Grenzen je Tarif: die einzige Quelle der Zahlen. value null = unbegrenzt, 0 = nicht enthalten.
--    period gilt nur für KI-Funktionen: 'month' = je Kalendermonat, 'total' = einmalig. Ändern: hier im SQL-Editor (update), ohne Deploy.
create table if not exists public.plan_limits (
  plan   text not null check (plan ~ '^[a-z0-9_]{1,24}$'),
  key    text not null check (key ~ '^[a-z_]{1,30}$'),
  value  int check (value is null or value >= 0),
  period text check (period is null or period in ('month','total')),
  primary key (plan, key)
);
alter table public.plan_limits enable row level security;
revoke all on public.plan_limits from anon, authenticated;
grant select on public.plan_limits to authenticated;
drop policy if exists plan_limits_read on public.plan_limits;
create policy plan_limits_read on public.plan_limits for select to authenticated using (true);

-- Startwerte. "do nothing": eigene Änderungen bleiben beim erneuten Ausführen erhalten.
insert into public.plan_limits (plan, key, value, period) values
  ('beta',   'kids', 6, null),    ('beta',   'decks', null, null), ('beta',   'shared_in', null, null), ('beta',   'rank_groups', 5, null),
  ('beta',   'photo_import', 0, 'month'), ('beta',   'example_sentences', 0, 'month'),
  ('free',   'kids', 1, null),    ('free',   'decks', 3, null),    ('free',   'shared_in', 3, null),    ('free',   'rank_groups', 1, null),
  ('free',   'photo_import', 3, 'total'), ('free',   'example_sentences', 0, 'month'),
  ('family', 'kids', 5, null),    ('family', 'decks', 50, null),   ('family', 'shared_in', null, null), ('family', 'rank_groups', 5, null),
  ('family', 'photo_import', 30, 'month'), ('family', 'example_sentences', 10, 'month'),
  ('single', 'kids', 0, null),    ('single', 'decks', 50, null),   ('single', 'shared_in', null, null), ('single', 'rank_groups', 5, null),
  ('single', 'photo_import', 20, 'month'), ('single', 'example_sentences', 10, 'month')
on conflict (plan, key) do nothing;

-- 2. Gültiger Tarif eines Kontos: abgelaufen oder unbekannt = 'free'. Gelöscht wird dabei nie etwas.
create or replace function public.effective_plan(p_account uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when a.plan_until is not null and a.plan_until <= now() then 'free'
    when not exists (select 1 from public.plan_limits l where l.plan = a.plan) then 'free'
    else a.plan end
  from public.accounts a where a.id = p_account;
$$;

-- Grenze eines Kontos (null = unbegrenzt). Nur für die Datenbank und die Edge Functions (service_role).
create or replace function public.plan_limit(p_account uuid, p_key text)
returns int language sql stable security definer set search_path = public as $$
  select l.value from public.plan_limits l where l.plan = public.effective_plan(p_account) and l.key = p_key;
$$;
revoke all on function public.effective_plan(uuid), public.plan_limit(uuid, text) from public, anon, authenticated;
grant execute on function public.effective_plan(uuid), public.plan_limit(uuid, text) to service_role;

-- 3. Eigene Sets: Obergrenze beim Anlegen (nicht für den Betreiber; Starter-Sets zählen nicht).
create or replace function public.decks_plan_limit()
returns trigger language plpgsql security definer set search_path = public as $$
declare lim int;
begin
  if auth.uid() is null or public.is_operator() then return new; end if;
  lim := public.plan_limit(new.owner_account, 'decks');
  if lim is not null and (select count(*) from public.decks where owner_account = new.owner_account and not starter) >= lim then
    raise exception 'Dein Tarif hat eine Grenze für eigene Sets: %.', lim using errcode = 'VH001';
  end if;
  return new;
end;
$$;
-- Läuft nach decks_guard_trg (alphabetisch), owner_account ist dann gesetzt.
drop trigger if exists decks_plan_limit_trg on public.decks;
create trigger decks_plan_limit_trg before insert on public.decks
  for each row execute function public.decks_plan_limit();

-- 4. Geteilte Sets anderer Familien: Teilen geht immer, begrenzt ist die Nutzung beim Empfänger.
--    Die ältesten Freigaben haben Platz, weitere warten. Sets, die für alle freigegeben sind, zählen nicht.
create or replace function public.share_has_room(p_deck text, p_account uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  lim int := public.plan_limit(p_account, 'shared_in');
  since timestamptz;
begin
  if lim is null then return true; end if;
  select created_at into since from public.deck_shares where deck_id = p_deck and account_id = p_account;
  if since is null then return false; end if;
  return (select count(*) from public.deck_shares s join public.decks k on k.id = s.deck_id
          where s.account_id = p_account and k.visibility <> 'shared' and k.owner_account <> p_account
            and (s.created_at, s.deck_id) <= (since, p_deck)) <= lim;
end;
$$;
revoke all on function public.share_has_room(text, uuid) from public, anon, authenticated;

create or replace function public.deck_visible(d text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.decks k
    where k.id = d and (
      k.owner_account = public.my_account()
      or k.visibility = 'shared'
      or (exists (select 1 from public.deck_shares s where s.deck_id = k.id and s.account_id = public.my_account())
          and public.share_has_room(k.id, public.my_account()))
      or (k.visibility = 'premium' and exists (
            select 1 from public.account_decks a
            where a.deck_id = k.id and a.account_id = public.my_account()
              and (a.valid_until is null or a.valid_until > now())))
    )
  );
$$;

-- Geteilte Sets, für die gerade kein Platz ist (nur Name und Sprache, keine Wörter).
create or replace function public.waiting_shares()
returns table (deck_id text, name text, lang_name text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select k.id, k.name, k.lang_name, s.created_at
  from public.deck_shares s join public.decks k on k.id = s.deck_id
  where public.is_parent() and s.account_id = public.my_account() and k.visibility <> 'shared' and k.owner_account <> s.account_id
    and not public.share_has_room(k.id, s.account_id)
  order by s.created_at, k.id;
$$;

-- 5. Ranglisten: Obergrenze aus dem Tarif statt fest 5 (sonst wie in migration-ranglisten-gruppen.sql).
create or replace function public.create_rank_group(p_name text, p_deck text default null, p_profiles uuid[] default '{}')
returns uuid language plpgsql security definer set search_path = public as $$
declare
  acc uuid := public.my_account();
  lim int;
  gid uuid; pid uuid; nm text := btrim(coalesce(p_name, ''));
begin
  if not public.is_parent() then raise exception 'Nur Eltern legen Ranglisten an.' using errcode = '42501'; end if;
  if char_length(nm) < 1 or char_length(nm) > 30 then raise exception 'Der Name braucht 1 bis 30 Zeichen.' using errcode = '22023'; end if;
  lim := public.plan_limit(acc, 'rank_groups');
  if lim is not null and (select count(*) from public.rank_groups where owner_account = acc) >= lim then
    raise exception 'Dein Tarif hat eine Grenze für eigene Ranglisten: %.', lim using errcode = '54000';
  end if;
  if p_deck is not null and not public.can_see_deck(p_deck) then raise exception 'Dieses Set ist nicht sichtbar.' using errcode = '42501'; end if;
  if coalesce(array_length(p_profiles, 1), 0) > 30 then raise exception 'Höchstens 30 Mitglieder.' using errcode = '54000'; end if;
  insert into public.rank_groups (name, owner_account, deck_id, join_code)
  values (nm, acc, p_deck, public.gen_group_code()) returning id into gid;
  foreach pid in array coalesce(p_profiles, '{}') loop
    if not public.can_manage(pid) then raise exception 'Das ist nicht deine Person.' using errcode = '42501'; end if;
    insert into public.rank_group_members (group_id, profile_id) values (gid, pid) on conflict do nothing;
  end loop;
  return gid;
end;
$$;

-- 6. KI-Funktionen: prüfen und in einem Schritt zählen (sonst könnten parallele Aufrufe die Grenze überlisten).
--    Betreiber und eine Freigabe (account_features) gehen am Tarif vorbei. Antwort: ok, reason ('ok'|'plan'|'quota'), used, limit, period, usage_id.
create or replace function public.use_feature(p_feature text, p_model text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  acc uuid := public.my_account();
  lim int; per text; used int; uid_ bigint;
  granted boolean;
begin
  if not public.is_parent() or p_feature is null or p_feature !~ '^[a-z_]{1,30}$' then
    return jsonb_build_object('ok', false, 'reason', 'plan');
  end if;
  perform pg_advisory_xact_lock(hashtext('use_feature:' || acc::text));
  granted := public.is_operator() or exists (select 1 from public.account_features f
    where f.account_id = acc and f.feature = p_feature and (f.until is null or f.until > now()));
  if not granted then
    select l.value, l.period into lim, per from public.plan_limits l where l.plan = public.effective_plan(acc) and l.key = p_feature;
    if not found or lim = 0 then return jsonb_build_object('ok', false, 'reason', 'plan'); end if;
    if lim is not null then
      used := public.ai_used(acc, p_feature, per);
      if used >= lim then return jsonb_build_object('ok', false, 'reason', 'quota', 'used', used, 'limit', lim, 'period', per); end if;
    end if;
  end if;
  insert into public.ai_usage (account_id, profile_id, feature, model)
  values (acc, auth.uid(), p_feature, left(p_model, 80)) returning id into uid_;
  return jsonb_build_object('ok', true, 'reason', 'ok', 'usage_id', uid_);
end;
$$;

-- Verbrauch eines Kontos: im laufenden Kalendermonat (deutsche Zeit) oder insgesamt.
create or replace function public.ai_used(p_account uuid, p_feature text, p_period text)
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from public.ai_usage u
  where u.account_id = p_account and u.feature = p_feature
    and (p_period = 'total' or u.created_at >= date_trunc('month', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin');
$$;
revoke all on function public.ai_used(uuid, text, text) from public, anon, authenticated;

-- Fehlgeschlagene Aufrufe zählen nicht. Nur die Edge Functions (service_role), sonst könnte man sich Kontingent zurückholen.
create or replace function public.refund_ai_usage(p_id bigint)
returns void language sql security definer set search_path = public as $$
  delete from public.ai_usage where id = p_id and created_at > now() - interval '1 hour';
$$;
revoke all on function public.refund_ai_usage(bigint) from public, anon, authenticated;
grant execute on function public.refund_ai_usage(bigint) to service_role;

-- 7. Der eigene Tarif mit Grenzen und Verbrauch (für die Oberfläche der Eltern).
create or replace function public.my_plan()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  acc uuid := public.my_account();
  a public.accounts;
  eff text;
begin
  if not public.is_parent() then raise exception 'Nur für Eltern.' using errcode = '42501'; end if;
  select * into a from public.accounts where id = acc;
  eff := public.effective_plan(acc);
  return jsonb_build_object(
    'plan', a.plan, 'effective_plan', eff, 'plan_until', a.plan_until,
    'limits', coalesce((select jsonb_object_agg(l.key, jsonb_build_object('value', l.value, 'period', l.period))
                        from public.plan_limits l where l.plan = eff), '{}'::jsonb),
    'used', jsonb_build_object(
      'kids', (select count(*) from public.profiles where account_id = acc and role = 'kid'),
      'decks', (select count(*) from public.decks where owner_account = acc and not starter),
      'shared_in', (select count(*) from public.deck_shares s join public.decks k on k.id = s.deck_id
                    where s.account_id = acc and k.visibility <> 'shared' and k.owner_account <> acc),
      'rank_groups', (select count(*) from public.rank_groups where owner_account = acc),
      'photo_import', public.ai_used(acc, 'photo_import',
         (select period from public.plan_limits where plan = eff and key = 'photo_import')),
      'example_sentences', public.ai_used(acc, 'example_sentences',
         (select period from public.plan_limits where plan = eff and key = 'example_sentences'))),
    'granted', to_jsonb(public.my_features()));
end;
$$;

-- 8. Betreiber: Ablaufdatum setzen und alle Konten mit Tarifstand lesen.
create or replace function public.set_account_plan_until(p_account uuid, p_until timestamptz)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_operator() then raise exception 'Nur für den Betreiber.' using errcode = '42501'; end if;
  update public.accounts set plan_until = p_until where id = p_account;
  if not found then raise exception 'Konto nicht gefunden.' using errcode = '22023'; end if;
end;
$$;

create or replace function public.plans_overview()
returns table (account_id uuid, plan_until timestamptz, effective_plan text, kids_limit int, decks_limit int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_operator() then raise exception 'Nur für den Betreiber.' using errcode = '42501'; end if;
  return query
  select a.id, a.plan_until, public.effective_plan(a.id), public.plan_limit(a.id, 'kids'), public.plan_limit(a.id, 'decks')
  from public.accounts a;
end;
$$;

revoke all on function public.waiting_shares(), public.use_feature(text, text), public.my_plan(),
  public.set_account_plan_until(uuid, timestamptz), public.plans_overview() from public, anon;
grant execute on function public.waiting_shares(), public.use_feature(text, text), public.my_plan(),
  public.set_account_plan_until(uuid, timestamptz), public.plans_overview() to authenticated;

-- ========== Offene Registrierung mit Schutz (identisch mit migration-offene-registrierung.sql, F46b) ==========

-- 1. Schalter und Grenzen (nur der Betreiber ändert sie, betreiber-system.html)
alter table public.app_settings add column if not exists open_signup boolean not null default false;
alter table public.app_settings add column if not exists open_signup_daily_max int not null default 30;
alter table public.app_settings add column if not exists free_ai_daily_max int not null default 50;
alter table public.app_settings drop constraint if exists app_settings_signup_limits;
alter table public.app_settings add constraint app_settings_signup_limits
  check (open_signup_daily_max between 0 and 10000 and free_ai_daily_max between 0 and 10000);

-- Konten, die ohne Einladungscode entstanden sind (nur diese räumt konten-aufraeumen auf, wenn nie bestätigt)
alter table public.accounts add column if not exists self_signup boolean not null default false;

-- 2. Tageszähler (neue offene Konten, Gratis-KI-Versuche). Keine Personendaten.
create table if not exists public.daily_counter (
  day  date not null,
  kind text not null check (kind ~ '^[a-z_]{1,30}$'),
  n    int  not null check (n >= 0),
  primary key (day, kind)
);
alter table public.daily_counter enable row level security;
revoke all on public.daily_counter from anon, authenticated;
grant select on public.daily_counter to authenticated;
drop policy if exists daily_counter_operator on public.daily_counter;
create policy daily_counter_operator on public.daily_counter for select to authenticated using (public.is_operator());

-- Zählt um eins hoch, solange die Grenze nicht erreicht ist (in einem Schritt, auch bei gleichzeitigen Aufrufen).
create or replace function public.count_up(p_kind text, p_max int)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  if coalesce(p_max, 0) <= 0 then return false; end if;
  insert into public.daily_counter as c (day, kind, n)
  values ((now() at time zone 'Europe/Berlin')::date, p_kind, 1)
  on conflict (day, kind) do update set n = c.n + 1 where c.n < p_max;
  return found;
end;
$$;
revoke all on function public.count_up(text, int) from public, anon, authenticated;

-- 3. Wegwerf-Adressen. Erweitern im SQL Editor: insert into public.blocked_domains values ('beispiel.de');
create table if not exists public.blocked_domains (
  domain text primary key check (domain = lower(domain) and domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$')
);
alter table public.blocked_domains enable row level security;
revoke all on public.blocked_domains from anon, authenticated;
grant select, insert, delete on public.blocked_domains to authenticated;
drop policy if exists blocked_domains_operator on public.blocked_domains;
create policy blocked_domains_operator on public.blocked_domains for all to authenticated
  using (public.is_operator()) with check (public.is_operator());
insert into public.blocked_domains (domain) values
  ('10minutemail.com'), ('10minutemail.net'), ('dispostable.com'), ('emailondeck.com'), ('fakeinbox.com'),
  ('getairmail.com'), ('getnada.com'), ('guerrillamail.com'), ('guerrillamail.de'), ('guerrillamail.net'),
  ('mailcatch.com'), ('maildrop.cc'), ('mailinator.com'), ('mailnesia.com'), ('mintemail.com'),
  ('moakt.com'), ('mohmal.com'), ('sharklasers.com'), ('spamgourmet.com'), ('temp-mail.org'),
  ('tempmail.com'), ('tempmailo.com'), ('throwawaymail.com'), ('trashmail.com'), ('trashmail.de'),
  ('wegwerfmail.de'), ('wegwerfmail.net'), ('yopmail.com'), ('yopmail.fr')
on conflict (domain) do nothing;

-- Gesperrt ist die Domain selbst und jede Unterdomain davon.
create or replace function public.email_blocked(p_email text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.blocked_domains b
    where split_part(lower(p_email), '@', 2) = b.domain or split_part(lower(p_email), '@', 2) like '%.' || b.domain);
$$;
revoke all on function public.email_blocked(text) from public, anon, authenticated;

-- 4. Für die Registrierungsseite (ohne Anmeldung): ist offen, und würde diese Adresse gerade angenommen?
--    Nur für freundliche Meldungen. Durchgesetzt wird alles im Trigger unten.
create or replace function public.signup_mode()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('open', coalesce((select open_signup from public.app_settings where id), false));
$$;
create or replace function public.signup_check(p_email text)
returns text language sql stable security definer set search_path = public as $$
  select case
    when not coalesce(s.open_signup, false) then 'closed'
    when public.email_blocked(p_email) then 'domain'
    when coalesce((select c.n from public.daily_counter c where c.kind = 'signup' and c.day = (now() at time zone 'Europe/Berlin')::date), 0)
         >= s.open_signup_daily_max then 'full'
    else 'ok' end
  from public.app_settings s where s.id;
$$;
revoke all on function public.signup_mode(), public.signup_check(text) from public;
grant execute on function public.signup_mode(), public.signup_check(text) to anon, authenticated;

-- 5. Anlegen eines Kontos: wie bisher (Kind, Einladungscode), neu der Weg ohne Code.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  am jsonb := coalesce(new.raw_app_meta_data, '{}'::jsonb);
  um jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  local_part text := lower(split_part(new.email, '@', 1));
  base text; uname text; n int := 1;
  dname text; pend public.kid_pending; acc uuid; r text; v_code text; inv public.invites; consent timestamptz := null; cver text := null;
  kind text := coalesce(um->>'account_type', ''); cfg public.app_settings; selbst boolean := false;
begin
  -- F76: Kind aus der Edge Function: Zeile in kid_pending + passendes Einmal-Kennzeichen (5 Minuten gültig)
  delete from public.kid_pending where created_at < now() - interval '1 hour';
  delete from public.kid_pending
  where email = lower(new.email) and nonce = coalesce(um->>'kid_nonce', '') and created_at > now() - interval '5 minutes'
  returning * into pend;
  if pend.email is not null then am := jsonb_build_object('account_id', pend.account_id::text, 'role', 'kid'); end if;
  dname := nullif(btrim(left(coalesce(um->>'display_name', ''), 40)), '');
  if am ? 'account_id' then
    r := am->>'role';
    if r is null or r not in ('kid','parent') then raise exception 'Rolle fehlt oder ist ungültig.'; end if;
    begin acc := (am->>'account_id')::uuid; exception when others then acc := null; end;
    if acc is null or not exists (select 1 from public.accounts where id = acc) then raise exception 'Konto nicht gefunden.'; end if;
    if r = 'kid' and exists (select 1 from public.accounts where id = acc and type = 'single') then raise exception 'Ein Einzelkonto hat keine Kinder.'; end if;
    uname := local_part;
  else
    v_code := upper(btrim(coalesce(um->>'invite_code', '')));
    if v_code = '' then
      -- F46b: ohne Code nur, wenn der Betreiber die offene Registrierung eingeschaltet hat
      select * into cfg from public.app_settings where id;
      if not coalesce(cfg.open_signup, false) or kind not in ('family','single') then
        raise exception 'Registrierung nur mit Einladungscode.';
      end if;
      selbst := true;
    end if;
    if lower(new.email) like '%.local' then raise exception 'Bitte eine echte E-Mail-Adresse angeben.'; end if;
    if coalesce(um->>'consent', '') <> 'true' then raise exception 'Einwilligung fehlt.'; end if;
    if selbst then
      if coalesce(new.email, '') !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then raise exception 'Bitte eine echte E-Mail-Adresse angeben.'; end if;
      if public.email_blocked(new.email) then raise exception 'Wegwerf-Adressen sind nicht erlaubt.'; end if;
      if not public.count_up('signup', cfg.open_signup_daily_max) then
        raise exception 'Heute sind leider keine neuen Anmeldungen mehr möglich, versuch es morgen wieder.';
      end if;
    else
      update public.invites set uses = uses + 1
      where invites.code = v_code and not revoked and uses < max_uses and (expires_at is null or expires_at > now())
      returning * into inv;
      if inv.code is null then raise exception 'Der Einladungscode ist ungültig oder abgelaufen.'; end if;
    end if;
    r := 'parent'; consent := now();
    if (um->>'consent_version') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then cver := um->>'consent_version'; end if;   -- F44: Version des Datenschutztextes
    if dname is null then dname := initcap(local_part); end if;
    if inv.account_id is not null then
      acc := inv.account_id;
    else
      if not selbst then kind := inv.kind; end if;
      insert into public.accounts (type, name, plan, invite_code, self_signup)
      values (kind, case when kind = 'family' then left('Familie ' || dname, 60) else left(dname, 60) end,
              case when selbst then 'free' else inv.plan end, inv.code, selbst)
      returning id into acc;
    end if;
    -- interner Benutzername: lokaler Teil der E-Mail, bereinigt, bei Kollision mit Zahl
    uname := regexp_replace(local_part, '[^a-z0-9_]', '', 'g');
  end if;
  base := left(coalesce(nullif(uname, ''), 'eltern'), 20);   -- F76: 20 Zeichen wie in usernameOk (vorher 18: Kinder mit 19-20 Zeichen bekamen einen gekürzten Namen)
  if char_length(base) < 3 then base := rpad(base, 3, '0'); end if;
  if r = 'kid' then
    uname := base;   -- Kinder: genau der gewählte Name, bei Kollision bricht die Anlage ab
  else
    uname := base;
    while exists (select 1 from public.profiles where username = uname) loop
      n := n + 1; uname := left(base, 18) || n::text;
    end loop;
  end if;
  insert into public.profiles (id, username, display_name, account_id, role, is_operator, consent_at, consent_version)
  values (new.id, uname, coalesce(dname, initcap(uname)), acc, r, false, consent, cver)
  on conflict (id) do nothing;
  return new;
end;
$$;

-- 6. Gemeinsames Tagesbudget für KI-Versuche aller Gratis-Konten. Als Trigger auf ai_usage, damit er auch gilt,
--    wenn use_feature neu angelegt wird. Fehlgeschlagene Versuche zählen mit (sie können trotzdem Geld kosten).
create or replace function public.ai_usage_free_budget()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.account_id is null or public.is_operator() or public.effective_plan(new.account_id) <> 'free' then return new; end if;
  if exists (select 1 from public.account_features f where f.account_id = new.account_id and f.feature = new.feature
             and (f.until is null or f.until > now())) then return new; end if;
  if not public.count_up('free_ai', (select free_ai_daily_max from public.app_settings where id)) then
    raise exception 'Für heute sind alle Gratis-Versuche vergeben.' using errcode = 'VH002';
  end if;
  return new;
end;
$$;
drop trigger if exists ai_usage_free_budget_trg on public.ai_usage;
create trigger ai_usage_free_budget_trg before insert on public.ai_usage
  for each row execute function public.ai_usage_free_budget();

-- 7. Nie bestätigte offene Konten (für die Function konten-aufraeumen, nur service_role).
create or replace function public.unconfirmed_signups()
returns table (account_id uuid)
language sql stable security definer set search_path = public, auth as $$
  select a.id from public.accounts a
  where a.self_signup and a.created_at < now() - interval '7 days'
    and not exists (select 1 from public.profiles p join auth.users u on u.id = p.id
                    where p.account_id = a.id and (p.is_operator or u.email_confirmed_at is not null or u.last_sign_in_at is not null));
$$;
revoke all on function public.unconfirmed_signups() from public, anon, authenticated;
grant execute on function public.unconfirmed_signups() to service_role;

-- ========== Plausibilitätsgrenzen für Punkte (identisch mit migration-ranglisten-grenzen.sql, F28) ==========
-- Kappt deck_days (2000 Antworten, 15 Punkte je Antwort) und übergeht Tage außerhalb von -60/+1 Tagen; nie ablehnen, nie verkleinern.
create or replace function public.deck_days_plausibel()
returns trigger language plpgsql set search_path = public as $$
declare
  max_words  constant int := 2000;   -- DAY_ANSWERS_MAX
  max_points constant int := 15;     -- POINTS_MAX_PER_ANSWER
  past_days  constant int := 60;     -- DAY_WINDOW_PAST
  old_words int := 0; old_points int := 0;
begin
  if auth.uid() is null then return new; end if;   -- nur Schreibzugriffe aus dem Browser prüfen
  if tg_op = 'INSERT' or new.datum is distinct from old.datum then
    if new.datum < current_date - past_days or new.datum > current_date + 1 then return null; end if;
  end if;
  if tg_op = 'UPDATE' then old_words := old.words; old_points := old.points; end if;
  new.words  := least(new.words,  greatest(max_words, old_words));
  new.points := least(new.points, greatest(new.words * max_points, old_points));
  return new;
end;
$$;
drop trigger if exists deck_days_plausibel_trg on public.deck_days;
create trigger deck_days_plausibel_trg before insert or update on public.deck_days
  for each row execute function public.deck_days_plausibel();

create or replace function public.practice_days_plausibel()
returns trigger language plpgsql set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_op = 'INSERT' or new.datum is distinct from old.datum then
    if new.datum < current_date - 60 or new.datum > current_date + 1 then return null; end if;
  end if;
  return new;
end;
$$;
drop trigger if exists practice_days_plausibel_trg on public.practice_days;
create trigger practice_days_plausibel_trg before insert or update on public.practice_days
  for each row execute function public.practice_days_plausibel();

-- ========== Foto-Import für alle Beta-Konten (identisch mit migration-foto-beta.sql, F46c) ==========
update public.plan_limits set value = 10, period = 'month'
 where plan = 'beta' and key = 'photo_import' and value = 0;

-- ========== KI-Kosten messen und Jahreskontingente (identisch mit migration-ki-kosten.sql, F49a) ==========
-- 1. Tokenzahlen je Aufruf. refunded = Aufruf zählt nicht aufs Kontingent, hat aber Geld gekostet (z. B. Claude lehnte ab oder lieferte zu viel).
alter table public.ai_usage add column if not exists input_tokens  int check (input_tokens  is null or input_tokens  >= 0);
alter table public.ai_usage add column if not exists output_tokens int check (output_tokens is null or output_tokens >= 0);
alter table public.ai_usage add column if not exists refunded boolean not null default false;

-- 2. Preise je Modell (Cent je Million Tokens). Ein Modellname mit Datumsanhang (-20261201) gilt wie das Modell ohne.
create table if not exists public.ai_model_prices (
  model text primary key check (model ~ '^[a-z0-9.-]{1,80}$'),
  input_cents_per_mtok  numeric not null check (input_cents_per_mtok  >= 0),
  output_cents_per_mtok numeric not null check (output_cents_per_mtok >= 0),
  note text
);
alter table public.ai_model_prices enable row level security;
revoke all on public.ai_model_prices from anon, authenticated;
grant select on public.ai_model_prices to authenticated;
drop policy if exists ai_model_prices_read on public.ai_model_prices;
create policy ai_model_prices_read on public.ai_model_prices for select to authenticated using (public.is_operator());
-- Startwerte nach der Preisseite von Anthropic (23.12.2026), 1 US-$ = 0,90 €. Ändern: update public.ai_model_prices set ... im SQL-Editor.
insert into public.ai_model_prices (model, input_cents_per_mtok, output_cents_per_mtok, note) values
  ('claude-opus-5-6',   360, 1800, '4 $ / 20 $'),   ('claude-opus-5-5',   360, 1800, '4 $ / 20 $'),
  ('claude-sonnet-5-6', 180,  900, '2 $ / 10 $'),   ('claude-sonnet-5-5', 180,  900, '2 $ / 10 $'), ('claude-sonnet-5', 180, 900, '2 $ / 10 $'),
  ('claude-haiku-5-5',    9,   45, '0,10 $ / 0,50 $ (Prompts bis 100.000 Tokens)'),
  ('claude-fable-5-2',  720, 3600, '8 $ / 40 $')
on conflict (model) do nothing;

-- 3. Tokenzahlen eintragen. Nur die Edge Functions (service_role): sonst könnte man die Kostenanzeige verfälschen.
create or replace function public.record_ai_tokens(p_id bigint, p_in int, p_out int, p_model text default null)
returns void language sql security definer set search_path = public as $$
  update public.ai_usage set input_tokens = greatest(p_in, 0), output_tokens = greatest(p_out, 0),
         model = coalesce(left(p_model, 80), model)
   where id = p_id and created_at > now() - interval '1 hour';
$$;
revoke all on function public.record_ai_tokens(bigint, int, int, text) from public, anon, authenticated;
grant execute on function public.record_ai_tokens(bigint, int, int, text) to service_role;

-- 4. Erstattung: ein Aufruf mit bekannten Tokens hat Geld gekostet und bleibt für die Kosten erhalten, zählt aber nicht mehr aufs Kontingent.
create or replace function public.refund_ai_usage(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.ai_usage set refunded = true
   where id = p_id and created_at > now() - interval '1 hour' and (input_tokens is not null or output_tokens is not null);
  delete from public.ai_usage
   where id = p_id and created_at > now() - interval '1 hour' and input_tokens is null and output_tokens is null;
end;
$$;
revoke all on function public.refund_ai_usage(bigint) from public, anon, authenticated;
grant execute on function public.refund_ai_usage(bigint) to service_role;

-- 5. Jahreskontingent: period 'year' = die letzten 365 Tage (gleitend), 'month' = Kalendermonat, 'total' = einmalig.
alter table public.plan_limits drop constraint if exists plan_limits_period_check;
alter table public.plan_limits add constraint plan_limits_period_check check (period is null or period in ('month','year','total'));

create or replace function public.ai_used(p_account uuid, p_feature text, p_period text)
returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from public.ai_usage u
  where u.account_id = p_account and u.feature = p_feature and not u.refunded
    and case p_period
          when 'total' then true
          when 'year'  then u.created_at >= now() - interval '365 days'
          else u.created_at >= date_trunc('month', now() at time zone 'Europe/Berlin') at time zone 'Europe/Berlin' end;
$$;
revoke all on function public.ai_used(uuid, text, text) from public, anon, authenticated;

-- 6. Zahlen: Jahrestarife als Vorrat, Monatstarife heruntergebrochen (Jahresvorrat / 12, Einzel Sätze mindestens 1).
update public.plan_limits set value = 120, period = 'year' where plan = 'family' and key = 'photo_import'      and value = 30 and period = 'month';
update public.plan_limits set value = 24,  period = 'year' where plan = 'family' and key = 'example_sentences' and value = 10 and period = 'month';
update public.plan_limits set value = 60,  period = 'year' where plan = 'single' and key = 'photo_import'      and value = 20 and period = 'month';
update public.plan_limits set value = 12,  period = 'year' where plan = 'single' and key = 'example_sentences' and value = 10 and period = 'month';
insert into public.plan_limits (plan, key, value, period) values
  ('family_month', 'kids', 5, null),    ('family_month', 'decks', 50, null), ('family_month', 'shared_in', null, null), ('family_month', 'rank_groups', 5, null),
  ('family_month', 'photo_import', 10, 'month'), ('family_month', 'example_sentences', 2, 'month'),
  ('single_month', 'kids', 0, null),    ('single_month', 'decks', 50, null), ('single_month', 'shared_in', null, null), ('single_month', 'rank_groups', 5, null),
  ('single_month', 'photo_import', 5, 'month'),  ('single_month', 'example_sentences', 1, 'month')
on conflict (plan, key) do nothing;

-- 7. Kosten für den Betreiber. Nur Aufrufe mit bekannten Tokens und bekanntem Preis haben Kosten; die anderen stehen als "ohne Messung" bzw. "ohne Preis".
create or replace function public.ai_costs_by_feature(p_days int default 30)
returns table (feature text, model text, calls int, measured int, unpriced int, input_tokens bigint, output_tokens bigint, cost_cents numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_operator() then raise exception 'Nur für den Betreiber.' using errcode = '42501'; end if;
  return query
  select u.feature, coalesce(u.model, '?'), count(*)::int,
         (count(*) filter (where u.input_tokens is not null))::int,
         (count(*) filter (where u.input_tokens is not null and p.model is null))::int,
         coalesce(sum(u.input_tokens), 0)::bigint, coalesce(sum(u.output_tokens), 0)::bigint,
         coalesce(sum((u.input_tokens * p.input_cents_per_mtok + u.output_tokens * p.output_cents_per_mtok) / 1000000.0), 0)
  from public.ai_usage u
  left join public.ai_model_prices p on p.model = u.model or u.model ~ ('^' || p.model || '-[0-9]{8}$')
  where u.created_at >= now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 366)))
  group by u.feature, coalesce(u.model, '?')
  order by 8 desc, 1, 2;
end;
$$;

create or replace function public.ai_costs_by_account(p_days int default 30)
returns table (account_id uuid, calls int, measured int, cost_cents numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_operator() then raise exception 'Nur für den Betreiber.' using errcode = '42501'; end if;
  return query
  select u.account_id, count(*)::int, (count(*) filter (where u.input_tokens is not null))::int,
         coalesce(sum((u.input_tokens * p.input_cents_per_mtok + u.output_tokens * p.output_cents_per_mtok) / 1000000.0), 0)
  from public.ai_usage u
  left join public.ai_model_prices p on p.model = u.model or u.model ~ ('^' || p.model || '-[0-9]{8}$')
  where u.account_id is not null and u.created_at >= now() - make_interval(days => greatest(1, least(coalesce(p_days, 30), 366)))
  group by u.account_id
  order by 4 desc;
end;
$$;
revoke all on function public.ai_costs_by_feature(int), public.ai_costs_by_account(int) from public, anon;
grant execute on function public.ai_costs_by_feature(int), public.ai_costs_by_account(int) to authenticated;

-- ========== Bezahlen mit Stripe (identisch mit migration-zahlung.sql, F49b) ==========
-- und die Functions lehnen Käufe normaler Konten ab. Geschrieben wird nur über service_role (Stripe-Webhook).

alter table public.app_settings add column if not exists payments_enabled boolean not null default false;
alter table public.accounts add column if not exists billing_customer_id text;

-- Preise: einzige Quelle für Checkout und Anzeige (Cent, Währung, Intervall)
create table if not exists public.price_list (
  plan text primary key,
  "interval" text not null check ("interval" in ('year','month')),
  amount_cents int not null check (amount_cents > 0),
  currency text not null default 'eur' check (currency ~ '^[a-z]{3}$'),
  label text not null
);
insert into public.price_list (plan, "interval", amount_cents, label) values
  ('family', 'year', 3900, 'Familie, Jahresplan'),
  ('single', 'year', 1900, 'Einzel, Jahresplan'),
  ('family_month', 'month', 400, 'Familie, Monatsplan'),
  ('single_month', 'month', 200, 'Einzel, Monatsplan')
on conflict (plan) do nothing;
alter table public.price_list enable row level security;
drop policy if exists price_list_read on public.price_list;
create policy price_list_read on public.price_list for select to authenticated using (true);
drop policy if exists price_list_operator on public.price_list;
create policy price_list_operator on public.price_list for all to authenticated
  using (public.is_operator()) with check (public.is_operator());

-- Abo je Konto (Spiegel von Stripe, nur der Webhook schreibt)
create table if not exists public.subscriptions (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  customer_id text not null,
  subscription_id text not null,
  plan text not null references public.price_list(plan),
  status text not null,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  cancel_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.subscriptions add column if not exists cancel_at timestamptz;   -- neuere Stripe-Versionen melden die Kündigung als Datum
create index if not exists subscriptions_customer_idx on public.subscriptions (customer_id);
alter table public.subscriptions enable row level security;
drop policy if exists subscriptions_read on public.subscriptions;
create policy subscriptions_read on public.subscriptions for select to authenticated
  using (public.is_operator() or (public.is_parent() and account_id = public.my_account()));

-- Zahlungen (je bezahlter Rechnung eine Zeile; provider_event_id sorgt für Idempotenz bei Wiederholungen)
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  account_id uuid references public.accounts(id) on delete set null,
  provider_event_id text not null unique,
  invoice_id text,
  amount_cents int not null,
  currency text not null,
  plan text,
  period_to timestamptz,
  status text not null,
  created_at timestamptz not null default now()
);
alter table public.payments enable row level security;
drop policy if exists payments_read on public.payments;
create policy payments_read on public.payments for select to authenticated
  using (public.is_operator() or (public.is_parent() and account_id = public.my_account()));

revoke insert, update, delete on public.subscriptions, public.payments, public.price_list from anon, authenticated;
grant select on public.subscriptions, public.payments, public.price_list to authenticated;
grant insert, update, delete on public.price_list to authenticated;   -- RLS: nur Betreiber

-- Tarif freischalten (nur service_role, aus dem Webhook). plan_until wird nie verkürzt.
create or replace function public.grant_paid_plan(p_account uuid, p_plan text, p_until timestamptz)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then raise exception 'Nur für den Server.' using errcode = '42501'; end if;
  if not exists (select 1 from public.price_list where plan = p_plan) then
    raise exception 'Unbekannter Tarif.' using errcode = '22023';
  end if;
  update public.accounts
     set plan = p_plan, plan_until = greatest(coalesce(plan_until, p_until), p_until)
   where id = p_account;
  if not found then raise exception 'Konto nicht gefunden.' using errcode = '22023'; end if;
end;
$$;

-- Tarif beenden (Abo gekündigt/beendet): ab jetzt gilt free, nichts wird gelöscht
create or replace function public.revoke_paid_plan(p_account uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then raise exception 'Nur für den Server.' using errcode = '42501'; end if;
  update public.accounts set plan_until = now() where id = p_account
     and plan in (select plan from public.price_list);
end;
$$;

-- Für die Konto-Seite: darf dieses Konto kaufen, was kostet es, wie ist der Abo-Stand? (nur Eltern)
create or replace function public.my_billing()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  acc uuid := public.my_account();
  a public.accounts;
  s public.subscriptions;
  on_ boolean;
begin
  if not public.is_parent() then raise exception 'Nur für Eltern.' using errcode = '42501'; end if;
  select * into a from public.accounts where id = acc;
  select * into s from public.subscriptions where account_id = acc;
  select coalesce(payments_enabled, false) into on_ from public.app_settings where id;
  on_ := coalesce(on_, false);
  return jsonb_build_object(
    'enabled', on_ or public.is_operator(),
    'test_only', (not on_) and public.is_operator(),
    'plan', a.plan, 'plan_until', a.plan_until,
    'subscription', case when s.account_id is null then null else jsonb_build_object(
      'plan', s.plan, 'status', s.status, 'current_period_end', s.current_period_end,
      'cancel_at_period_end', s.cancel_at_period_end, 'cancel_at', s.cancel_at) end,
    'prices', coalesce((select jsonb_agg(jsonb_build_object('plan', p.plan, 'interval', p."interval",
        'amount_cents', p.amount_cents, 'currency', p.currency, 'label', p.label) order by p."interval" desc, p.amount_cents)
      from public.price_list p
      where (a.type = 'family' and p.plan like 'family%') or (a.type = 'single' and p.plan like 'single%')), '[]'::jsonb));
end;
$$;

revoke all on function public.grant_paid_plan(uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.revoke_paid_plan(uuid) from public, anon, authenticated;
grant execute on function public.grant_paid_plan(uuid, text, timestamptz) to service_role;
grant execute on function public.revoke_paid_plan(uuid) to service_role;
grant execute on function public.my_billing() to authenticated;

-- ========== Units mit Namen und Reihenfolge (identisch mit migration-unit-namen.sql, F11) ==========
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

-- ========== Lernpfad (identisch mit migration-lernpfad.sql, F87a) ==========
-- F87a: Lernpfad. Im Supabase SQL-Editor ausführen (wiederholbar). Nach migration-tarife.sql und migration-ki-kosten.sql.
-- path_templates: Vorlagen (vom Betreiber eingelesen), learning_paths: der Pfad einer Person, plan_limits.path_units: wie viele
-- Schritte der Tarif freischaltet (Gratis = 2 "Schnuppern", sonst null = alle). Bestehende Daten ändern sich nicht.

create table if not exists public.path_templates (
  id         text primary key check (id ~ '^[a-z0-9-]{1,40}$'),
  title      text not null check (char_length(title) between 1 and 60),
  lang       text not null check (lang ~ '^[a-z]{2}$'),
  level      text not null check (level in ('A1','A2','B1','B2')),
  goal       text not null check (goal ~ '^[a-z_]{1,24}$'),
  steps      jsonb not null check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) between 1 and 30),
  created_at timestamptz not null default now()
);
alter table public.path_templates enable row level security;
drop policy if exists path_templates_read  on public.path_templates;
drop policy if exists path_templates_write on public.path_templates;
create policy path_templates_read  on public.path_templates for select to authenticated using (true);
create policy path_templates_write on public.path_templates for all to authenticated
  using (public.is_operator()) with check (public.is_operator());

-- Ein Pfad pro Person gleichzeitig (aktiv oder pausiert). Eltern stellen ihn ein (für sich und ihre Kinder), die Person liest ihn.
create table if not exists public.learning_paths (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  template_id text not null references public.path_templates(id) on delete cascade,
  target_date date,
  tempo       text not null default 'normal' check (tempo in ('locker','normal','intensiv')),
  status      text not null default 'active' check (status in ('active','paused','ended')),
  started_at  date not null default current_date,
  created_at  timestamptz not null default now()
);
create unique index if not exists learning_paths_one_open on public.learning_paths (profile_id) where status <> 'ended';
alter table public.learning_paths enable row level security;
drop policy if exists learning_paths_read  on public.learning_paths;
drop policy if exists learning_paths_write on public.learning_paths;
create policy learning_paths_read  on public.learning_paths for select to authenticated
  using (profile_id = auth.uid() or public.can_manage(profile_id));
create policy learning_paths_write on public.learning_paths for all to authenticated
  using (public.is_parent() and public.can_manage(profile_id)) with check (public.is_parent() and public.can_manage(profile_id));

-- Grenze des Tarifs: Anzahl Schritte, die der Pfad freischaltet. null = alle. "do nothing": eigene Änderungen bleiben.
insert into public.plan_limits (plan, key, value, period) values
  ('free', 'path_units', 2, null), ('beta', 'path_units', null, null), ('family', 'path_units', null, null), ('single', 'path_units', null, null),
  ('family_month', 'path_units', null, null), ('single_month', 'path_units', null, null)
on conflict (plan, key) do nothing;

-- Für Kinder und Eltern: wie viele Schritte schaltet mein Tarif frei? { "value": 2 | null }. Der Betreiber hat keine Grenze.
create or replace function public.my_path_units()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('value',
    case when public.is_operator() then null
         else (select l.value from public.plan_limits l where l.plan = public.effective_plan(public.my_account()) and l.key = 'path_units') end);
$$;
revoke all on function public.my_path_units() from public, anon;
grant execute on function public.my_path_units() to authenticated;

-- ========== Lernpfad: Diktat und Puzzle als Schritte (identisch mit migration-pfad-schritte.sql, F87c) ==========
-- F87c: Hör-Diktat und Satz-Puzzle als feste Schritte im Lernpfad. Im Supabase SQL-Editor ausführen (wiederholbar).
-- Nach migration-lernpfad.sql. path_done merkt, welche Übungsschritte einer Unit ein Pfad schon hinter sich hat (beide ändern
-- keine Stufen, der Stand lässt sich also nicht aus progress ableiten). Ein neuer Pfad beginnt ohne erledigte Schritte.

create table if not exists public.path_done (
  path_id uuid not null references public.learning_paths(id) on delete cascade,
  deck_id text not null,
  unit    text not null check (char_length(unit) between 1 and 40),
  kind    text not null check (kind in ('dictate','puzzle')),
  done_at timestamptz not null default now(),
  primary key (path_id, deck_id, unit, kind)
);
alter table public.path_done enable row level security;
drop policy if exists path_done_read  on public.path_done;
drop policy if exists path_done_write on public.path_done;
-- lesen: die Person selbst und ihre Eltern; schreiben: nur die Person selbst (Kind oder Erwachsene) für ihren eigenen Pfad
create policy path_done_read on public.path_done for select to authenticated
  using (exists (select 1 from public.learning_paths p where p.id = path_id and (p.profile_id = auth.uid() or public.can_manage(p.profile_id))));
create policy path_done_write on public.path_done for all to authenticated
  using (exists (select 1 from public.learning_paths p where p.id = path_id and p.profile_id = auth.uid()))
  with check (exists (select 1 from public.learning_paths p where p.id = path_id and p.profile_id = auth.uid()));

-- ========== Eigene Lernpfade der Eltern (identisch mit migration-eigene-pfade.sql) ==========
-- Eigene Lernpfade der Eltern. Im Supabase SQL-Editor ausführen (wiederholbar). Nach migration-lernpfad.sql und migration-pfad-schritte.sql.
-- path_templates bekommt einen Eigentümer: owner_account leer = zentraler Pfad (vom Betreiber), sonst der Pfad einer Familie, den nur
-- diese Familie sieht, anlegt, ändert und löscht. Level und Ziel sind bei eigenen Pfaden freiwillig. Bestehende Pfade bleiben zentral.

alter table public.path_templates add column if not exists owner_account uuid references public.accounts(id) on delete cascade;
alter table public.path_templates add column if not exists sort int not null default 0;
alter table public.path_templates alter column level drop not null;
alter table public.path_templates alter column goal  drop not null;

-- Lesen: zentrale Pfade alle, eigene Pfade nur die Familie (Eltern und Kinder). Schreiben: zentral nur der Betreiber, eigene nur Eltern des Kontos.
drop policy if exists path_templates_read  on public.path_templates;
drop policy if exists path_templates_write on public.path_templates;
drop policy if exists path_templates_central_write on public.path_templates;
drop policy if exists path_templates_own_write on public.path_templates;
create policy path_templates_read on public.path_templates for select to authenticated
  using (owner_account is null or owner_account = public.my_account());
create policy path_templates_central_write on public.path_templates for all to authenticated
  using (owner_account is null and public.is_operator()) with check (owner_account is null and public.is_operator());
create policy path_templates_own_write on public.path_templates for all to authenticated
  using (owner_account is not null and owner_account = public.my_account() and public.is_parent())
  with check (owner_account is not null and owner_account = public.my_account() and public.is_parent());

-- Einen Pfad starten darf man nur mit einem Pfad, den man sieht (zentral oder der eigenen Familie).
drop policy if exists learning_paths_write on public.learning_paths;
create policy learning_paths_write on public.learning_paths for all to authenticated
  using (public.is_parent() and public.can_manage(profile_id))
  with check (public.is_parent() and public.can_manage(profile_id)
              and exists (select 1 from public.path_templates t where t.id = template_id));

-- Prüfung beim Speichern: Form der Schritte, bei eigenen Pfaden nur Sets, die die Familie sehen darf, Id-Präfix je Konto, höchstens 20 je Konto.
-- Ohne angemeldete Person (SQL-Editor, service_role) wird nur die Form geprüft.
create or replace function public.path_templates_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare s jsonb; seen text[] := '{}'; k text; prefix text;
begin
  if tg_op = 'UPDATE' then
    if new.id is distinct from old.id then raise exception 'Die Id eines Pfads ändert sich nicht.' using errcode = '42501'; end if;
    if new.owner_account is distinct from old.owner_account then raise exception 'Der Eigentümer eines Pfads ändert sich nicht.' using errcode = '42501'; end if;
  end if;
  for s in select * from jsonb_array_elements(new.steps) loop
    if jsonb_typeof(s) <> 'object' or coalesce(s->>'deck', '') = '' or coalesce(s->>'unit', '') = ''
       or coalesce(s->>'typ', 'vokabeln') not in ('vokabeln', 'grammatik')
       or (s ? 'erklaerung' and (jsonb_typeof(s->'erklaerung') <> 'string' or char_length(s->>'erklaerung') > 600)) then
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
  return new;
end $$;
drop trigger if exists path_templates_guard_trg on public.path_templates;
create trigger path_templates_guard_trg before insert or update on public.path_templates
  for each row execute function public.path_templates_guard();

-- Löschen nur, wenn der Pfad bei niemandem mehr läuft (aktiv oder pausiert). Beendete Pfade verschwinden mit. Beim Löschen eines
-- ganzen Kontos (Kaskade) wird nicht geprüft.
create or replace function public.path_templates_delete_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if pg_trigger_depth() > 1 then return old; end if;
  select count(*) into n from public.learning_paths where template_id = old.id and status <> 'ended';
  if n > 0 then
    raise exception 'Der Pfad läuft noch bei % %. Beende ihn dort zuerst.', n, case when n = 1 then 'Person' else 'Personen' end using errcode = '23001';
  end if;
  return old;
end $$;
drop trigger if exists path_templates_delete_guard_trg on public.path_templates;
create trigger path_templates_delete_guard_trg before delete on public.path_templates
  for each row execute function public.path_templates_delete_guard();

-- ========== Zentrale Lernpfade (identisch mit migration-zentrale-pfade.sql) ==========
-- Zentrale Lernpfade im Betreiber-Bereich. Im Supabase SQL-Editor ausführen (wiederholbar). Nach migration-eigene-pfade.sql.
-- path_usage(): wie viele Personen und Familien einen Pfad gerade nutzen (aktiv oder pausiert). Nur Zahlen, keine Namen und kein Lernstand.
-- Gedacht für den Betreiber: Er sieht damit vor dem Löschen oder Ändern eines zentralen Pfads, wen es trifft.

create or replace function public.path_usage()
returns table (template_id text, persons int, families int)
language sql stable security definer set search_path = public as $$
  select l.template_id, count(*)::int, count(distinct p.account_id)::int
  from public.learning_paths l join public.profiles p on p.id = l.profile_id
  where l.status <> 'ended' and public.is_operator()
  group by l.template_id;
$$;
revoke all on function public.path_usage() from public, anon;
grant execute on function public.path_usage() to authenticated;

-- ========== Lernpfad-Gewichtung (identisch mit migration-pfad-gewichtung.sql, F106) ==========
create or replace function public.path_focus_ok(f jsonb) returns boolean
language sql immutable as $$
  select f is null or (
    jsonb_typeof(f) = 'object'
    and (select count(*) from jsonb_object_keys(f)) = 3
    and f ?& array['lesen','hoeren','schreiben']
    and jsonb_typeof(f->'lesen') = 'number' and jsonb_typeof(f->'hoeren') = 'number' and jsonb_typeof(f->'schreiben') = 'number'
    and (f->>'lesen') in ('0','1','2') and (f->>'hoeren') in ('0','1','2') and (f->>'schreiben') in ('0','1','2')
  )
$$;

alter table public.path_templates add column if not exists focus jsonb;
alter table public.path_templates drop constraint if exists path_templates_focus_check;
alter table public.path_templates add constraint path_templates_focus_check check (public.path_focus_ok(focus));

alter table public.path_done drop constraint if exists path_done_kind_check;
alter table public.path_done add constraint path_done_kind_check check (kind in ('dictate','puzzle','dictate2','puzzle2','check','scheck'));   -- F145: Unit-Check, Etappen-Check

-- ========== Themen und Niveau der Units (identisch mit migration-unit-themen.sql, F107) ==========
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

-- ========== Aufbauende Lernpfade (identisch mit migration-pfad-ketten.sql) ==========
-- Kopf der Migration: path_templates.next_id, learning_paths.review_templates/finished_at, Trigger-Funktion path_templates_guard() ersetzt, advance_path().
alter table public.path_templates add column if not exists next_id text references public.path_templates(id) on delete set null;
alter table public.path_templates drop constraint if exists path_templates_next_check;
alter table public.path_templates add constraint path_templates_next_check check (next_id is null or next_id <> id);

alter table public.learning_paths add column if not exists finished_at timestamptz;
alter table public.learning_paths add column if not exists review_templates text[] not null default '{}';

-- Prüfung beim Speichern wie bisher (Form der Schritte, eigene Pfade, Id-Präfix, höchstens 20) plus für "Danach weiter mit":
-- gleiche Sprache, zentrale Pfade zeigen nur auf zentrale, eigene auf zentrale oder auf Pfade derselben Familie, kein Kreis.
-- F186: Titel, Situation und Kann-Sätze je Pfad-Schritt (identisch mit migration-pfad-situation.sql)
create or replace function public.path_step_extras_ok(s jsonb)
returns boolean language sql immutable as $$
  select (not (s ? 'titel') or (jsonb_typeof(s->'titel') = 'string' and char_length(s->>'titel') <= 60))
     and (not (s ? 'situation') or (jsonb_typeof(s->'situation') = 'string' and char_length(s->>'situation') <= 240))
     and (not (s ? 'kann') or (jsonb_typeof(s->'kann') = 'array' and jsonb_array_length(s->'kann') <= 5
          and not exists (select 1 from jsonb_array_elements(s->'kann') k where jsonb_typeof(k) <> 'string' or char_length(k #>> '{}') > 100)))
$$;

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
       or coalesce(s->>'typ', 'vokabeln') not in ('vokabeln', 'grammatik')
       or (s ? 'erklaerung' and (jsonb_typeof(s->'erklaerung') <> 'string' or char_length(s->>'erklaerung') > 600))
       or not public.path_step_extras_ok(s) then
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

-- ========== Lernpfad: zu leicht / zu schwer (identisch mit migration-pfad-rueckmeldung.sql, F122) ==========
alter table public.learning_paths add column if not exists feedback text;
alter table public.learning_paths add column if not exists feedback_at timestamptz;
alter table public.learning_paths add column if not exists feedback_handled_at timestamptz;
alter table public.learning_paths drop constraint if exists learning_paths_feedback_check;
alter table public.learning_paths add constraint learning_paths_feedback_check check (feedback is null or feedback in ('easy', 'hard'));

-- Ergebnis: { ok: true } oder { ok: false, reason } mit pending (es wartet schon eine Meldung), cooldown (die letzte Entscheidung ist
-- weniger als 7 Tage her), not_active (Pfad beendet). Aufruf: die Person selbst oder ihre Eltern (im selben Konto).
create or replace function public.set_path_feedback(p_path uuid, p_feedback text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare lp public.learning_paths;
begin
  if p_feedback is null or p_feedback not in ('easy', 'hard') then raise exception 'Das ist keine gültige Rückmeldung.' using errcode = '22023'; end if;
  select * into lp from public.learning_paths where id = p_path for update;
  if not found then raise exception 'Diesen Pfad gibt es nicht.' using errcode = '42501'; end if;
  if lp.profile_id is distinct from auth.uid() and not public.can_manage(lp.profile_id) then
    raise exception 'Das ist nicht dein Pfad.' using errcode = '42501';
  end if;
  if lp.status = 'ended' then return jsonb_build_object('ok', false, 'reason', 'not_active'); end if;
  if lp.feedback is not null then return jsonb_build_object('ok', false, 'reason', 'pending'); end if;
  if lp.feedback_handled_at is not null and lp.feedback_handled_at > now() - interval '7 days' then
    return jsonb_build_object('ok', false, 'reason', 'cooldown');
  end if;
  update public.learning_paths set feedback = p_feedback, feedback_at = now() where id = lp.id;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.set_path_feedback(uuid, text) from public, anon;
grant execute on function public.set_path_feedback(uuid, text) to authenticated;

-- ========== Lernpfad passt sich an (identisch mit migration-pfad-anpassung.sql, F123) ==========
alter table public.progress add column if not exists first_ok smallint;
alter table public.progress drop constraint if exists progress_first_ok_check;
alter table public.progress add constraint progress_first_ok_check check (first_ok is null or first_ok in (0, 1));

alter table public.learning_paths add column if not exists feedback_source text;
alter table public.learning_paths add column if not exists feedback_info jsonb;
alter table public.learning_paths add column if not exists skipped jsonb not null default '[]';

create or replace function public.path_skipped_ok(s jsonb) returns boolean
language sql immutable as $$
  select jsonb_typeof(s) = 'array' and jsonb_array_length(s) <= 30
    and not exists (
      select 1 from jsonb_array_elements(s) e
      where jsonb_typeof(e) <> 'object' or jsonb_typeof(e->'deck') is distinct from 'string' or jsonb_typeof(e->'unit') is distinct from 'string'
         or char_length(e->>'deck') > 100 or char_length(e->>'unit') > 100)
$$;
alter table public.learning_paths drop constraint if exists learning_paths_skipped_check;
alter table public.learning_paths add constraint learning_paths_skipped_check check (public.path_skipped_ok(skipped));
alter table public.learning_paths drop constraint if exists learning_paths_feedback_source_check;
alter table public.learning_paths add constraint learning_paths_feedback_source_check
  check (feedback_source is null or feedback_source in ('person', 'auto', 'test'));
alter table public.learning_paths drop constraint if exists learning_paths_feedback_info_check;
alter table public.learning_paths add constraint learning_paths_feedback_info_check
  check (feedback_info is null or (jsonb_typeof(feedback_info) = 'object' and length(feedback_info::text) <= 1500));

-- F122-Funktion mit demselben Aufruf, merkt zusätzlich die Quelle 'person'
create or replace function public.set_path_feedback(p_path uuid, p_feedback text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare lp public.learning_paths;
begin
  if p_feedback is null or p_feedback not in ('easy', 'hard') then raise exception 'Das ist keine gültige Rückmeldung.' using errcode = '22023'; end if;
  select * into lp from public.learning_paths where id = p_path for update;
  if not found then raise exception 'Diesen Pfad gibt es nicht.' using errcode = '42501'; end if;
  if lp.profile_id is distinct from auth.uid() and not public.can_manage(lp.profile_id) then
    raise exception 'Das ist nicht dein Pfad.' using errcode = '42501';
  end if;
  if lp.status = 'ended' then return jsonb_build_object('ok', false, 'reason', 'not_active'); end if;
  if lp.feedback is not null then return jsonb_build_object('ok', false, 'reason', 'pending'); end if;
  if lp.feedback_handled_at is not null and lp.feedback_handled_at > now() - interval '7 days' then
    return jsonb_build_object('ok', false, 'reason', 'cooldown');
  end if;
  update public.learning_paths set feedback = p_feedback, feedback_at = now(), feedback_source = 'person', feedback_info = null where id = lp.id;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.set_path_feedback(uuid, text) from public, anon;
grant execute on function public.set_path_feedback(uuid, text) to authenticated;

-- Meldung der App: p_source 'auto' mit 'hard' (zu viele Fehler bei neuen Wörtern) oder 'test' mit 'easy' (Sprungtest bestanden);
-- p_info = ein paar Zahlen (Quote, Gewicht, Unit, Testergebnis, getestete Units), höchstens 1500 Zeichen.
-- Ergebnis wie bei set_path_feedback: { ok: true } oder { ok: false, reason: pending | cooldown | not_active | paused }.
create or replace function public.report_path_signal(p_path uuid, p_feedback text, p_source text, p_info jsonb default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare lp public.learning_paths;
begin
  if not ((p_source = 'auto' and p_feedback = 'hard') or (p_source = 'test' and p_feedback = 'easy')) then
    raise exception 'Das ist keine gültige Meldung.' using errcode = '22023';
  end if;
  if p_info is not null and (jsonb_typeof(p_info) <> 'object' or length(p_info::text) > 1500) then
    raise exception 'Die Angaben zur Meldung sind ungültig.' using errcode = '22023';
  end if;
  select * into lp from public.learning_paths where id = p_path for update;
  if not found then raise exception 'Diesen Pfad gibt es nicht.' using errcode = '42501'; end if;
  if lp.profile_id is distinct from auth.uid() and not public.can_manage(lp.profile_id) then
    raise exception 'Das ist nicht dein Pfad.' using errcode = '42501';
  end if;
  if lp.status = 'ended' then return jsonb_build_object('ok', false, 'reason', 'not_active'); end if;
  if lp.status = 'paused' then return jsonb_build_object('ok', false, 'reason', 'paused'); end if;
  if lp.feedback is not null then return jsonb_build_object('ok', false, 'reason', 'pending'); end if;
  if lp.feedback_handled_at is not null and lp.feedback_handled_at > now() - interval '7 days' then
    return jsonb_build_object('ok', false, 'reason', 'cooldown');
  end if;
  update public.learning_paths set feedback = p_feedback, feedback_at = now(), feedback_source = p_source, feedback_info = p_info where id = lp.id;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.report_path_signal(uuid, text, text, jsonb) from public, anon;
grant execute on function public.report_path_signal(uuid, text, text, jsonb) to authenticated;

-- ========== Inhalte sicher ändern (identisch mit migration-inhalte-schutz.sql, F133) ==========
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
          example_de = rv.example_de, past = rv.past, participle = rv.participle, cloze = rv.cloze, sort = rv.sort, archived_at = rv.archived_at where id = e.row_key;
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

-- ========== Einstufungstest (identisch mit migration-einstufung.sql, F103) ==========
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

-- ========== Großer Lernpfad mit Etappen (identisch mit migration-pfad-serien.sql, F140) ==========
-- Großer Lernpfad mit Etappen (F140). Im Supabase SQL-Editor ausführen (wiederholbar), nach migration-pfad-ketten.sql und migration-inhalte-schutz.sql.
-- path_series = der große Pfad (z. B. "Italienisch für die Reise"); seine Etappen sind die bisherigen Pfad-Vorlagen (path_templates.series_id + stage_no).
-- next_id ("Danach weiter mit") wird bei Etappen automatisch aus der Reihenfolge gesetzt, so laufen advance_path, Einstufungstest,
-- Sprungtest und Rückmeldung unverändert. learning_paths, progress, path_done und placements ändern sich nicht: laufende Lernende bleiben auf ihrer Etappe.
-- Rückgängig: update public.path_templates set series_id = null, stage_no = null where series_id = 'it-reise'; delete from public.path_series where id = 'it-reise';

create table if not exists public.path_series (
  id          text primary key check (id ~ '^[a-z0-9-]{1,40}$'),
  title       text not null check (char_length(title) between 1 and 60),
  lang        text not null check (lang ~ '^[a-z]{2}$'),
  goal        text not null default 'reise' check (goal ~ '^[a-z_]{1,24}$'),
  description text check (description is null or char_length(description) <= 300),
  sort        int not null default 0,
  created_at  timestamptz not null default now()
);
alter table public.path_series enable row level security;
drop policy if exists path_series_read  on public.path_series;
drop policy if exists path_series_write on public.path_series;
create policy path_series_read  on public.path_series for select to authenticated using (true);
create policy path_series_write on public.path_series for all to authenticated
  using (public.is_operator()) with check (public.is_operator());

alter table public.path_templates add column if not exists series_id text references public.path_series(id) on delete set null;
alter table public.path_templates add column if not exists stage_no int check (stage_no is null or stage_no between 1 and 20);
alter table public.path_templates drop constraint if exists path_templates_stage_check;
-- (stage_no zählt nur zusammen mit series_id; löscht man einen großen Pfad, bleibt die Nummer stehen und wird ignoriert)
alter table public.path_templates drop constraint if exists path_templates_stage_unique;
alter table public.path_templates add constraint path_templates_stage_unique unique (series_id, stage_no) deferrable initially deferred;

-- Etappen: nur zentrale Pfade, gleiche Sprache wie der große Pfad
create or replace function public.path_series_check()
returns trigger language plpgsql security definer set search_path = public as $$
declare s public.path_series;
begin
  if new.series_id is null then return new; end if;
  if new.owner_account is not null then raise exception 'Nur zentrale Pfade können Etappe eines großen Pfads sein.' using errcode = '23514'; end if;
  select * into s from public.path_series where id = new.series_id;
  if not found then raise exception 'Den großen Pfad % gibt es nicht.', new.series_id using errcode = '23503'; end if;
  if s.lang <> new.lang then raise exception 'Die Etappe muss dieselbe Sprache haben wie der große Pfad.' using errcode = '23514'; end if;
  return new;
end $$;
drop trigger if exists path_templates_series_check_trg on public.path_templates;
create trigger path_templates_series_check_trg before insert or update of series_id, stage_no, lang on public.path_templates
  for each row execute function public.path_series_check();

-- next_id aus der Reihenfolge der Etappen ableiten (Etappe n -> n+1, letzte -> leer)
create or replace function public.path_series_relink(p_series text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_series is null then return; end if;
  -- erst alle Verbindungen lösen, dann neu setzen (sonst entstehen beim Umordnen kurz Kreise, die die Prüfung ablehnt)
  update public.path_templates t set next_id = null
   where t.series_id = p_series
     and t.next_id is distinct from (select n.id from public.path_templates n where n.series_id = p_series and n.stage_no > t.stage_no order by n.stage_no limit 1);
  update public.path_templates t set next_id = n.nid
    from (select id, lead(id) over (order by stage_no) as nid from public.path_templates where series_id = p_series) n
   where t.id = n.id and t.next_id is distinct from n.nid;
end $$;
revoke all on function public.path_series_relink(text) from public, anon, authenticated;

create or replace function public.path_series_sync()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then perform public.path_series_relink(old.series_id); return old; end if;
  if tg_op = 'UPDATE' and old.series_id is distinct from new.series_id then perform public.path_series_relink(old.series_id); end if;
  perform public.path_series_relink(new.series_id);
  return new;
end $$;
drop trigger if exists path_templates_series_sync_trg on public.path_templates;
create trigger path_templates_series_sync_trg after insert or update of series_id, stage_no or delete on public.path_templates
  for each row execute function public.path_series_sync();

-- Sperre für zentrale Pfade (F133): Zuordnung zu einem großen Pfad und Reihenfolge ändern den Inhalt nicht und bleiben ohne Entsperren möglich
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
  if tg_op = 'UPDATE' and (to_jsonb(new) - 'sort' - 'series_id' - 'stage_no') = (to_jsonb(old) - 'sort' - 'series_id' - 'stage_no') then return new; end if;
  if old.owner_account is null and public.path_locked(old.id) then
    raise exception 'Der Pfad ist veröffentlicht und gesperrt. Entsperre ihn zuerst.' using errcode = 'VH003';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

-- Reihenfolge der Etappen setzen (nur Betreiber): p_ids = alle Etappen in der neuen Reihenfolge. Pfade, die schon in der Serie
-- stehen und fehlen, werden herausgenommen (next_id leer). Alles in einer Transaktion.
create or replace function public.set_series_order(p_series text, p_ids text[])
returns void language plpgsql security definer set search_path = public as $$
declare i int; x text;
begin
  if not public.is_operator() then raise exception 'Nur der Betreiber ordnet große Pfade.' using errcode = '42501'; end if;
  if not exists (select 1 from public.path_series where id = p_series) then raise exception 'Den großen Pfad gibt es nicht.' using errcode = '23503'; end if;
  if coalesce(array_length(p_ids, 1), 0) > 20 then raise exception 'Höchstens 20 Etappen.' using errcode = '23514'; end if;
  if (select count(distinct v) from unnest(p_ids) v) <> coalesce(array_length(p_ids, 1), 0) then raise exception 'Eine Etappe steht doppelt in der Liste.' using errcode = '23514'; end if;
  perform set_config('vh.bypass_lock', '1', true);
  for x in select id from public.path_templates where series_id = p_series and not (id = any(coalesce(p_ids, '{}'))) loop
    update public.path_templates set series_id = null, stage_no = null, next_id = null where id = x;
  end loop;
  for i in 1 .. coalesce(array_length(p_ids, 1), 0) loop
    update public.path_templates set series_id = p_series, stage_no = i where id = p_ids[i] and owner_account is null;
    if not found then raise exception 'Den zentralen Pfad % gibt es nicht.', p_ids[i] using errcode = '23503'; end if;
  end loop;
  perform set_config('vh.bypass_lock', '', true);
end $$;
revoke all on function public.set_series_order(text, text[]) from public, anon;
grant execute on function public.set_series_order(text, text[]) to authenticated;

-- Bestand: die vier italienischen Reisepfade werden Etappen von "Italienisch für die Reise" (nur wenn alle vier da sind)
insert into public.path_series (id, title, lang, goal, description, sort)
select 'it-reise', 'Italienisch für die Reise', 'it', 'reise', 'Vom ersten Wort bis zum Gespräch unterwegs, in vier Etappen von A1 bis B2.', 0
 where (select count(*) from public.path_templates where owner_account is null and id in ('it-a1-reise', 'it-a2-reise', 'it-b1-reise', 'it-b2-reise')) = 4
on conflict (id) do nothing;
update public.path_templates t set series_id = 'it-reise', stage_no = v.no
  from (values ('it-a1-reise', 1), ('it-a2-reise', 2), ('it-b1-reise', 3), ('it-b2-reise', 4)) as v(id, no)
 where t.id = v.id and t.owner_account is null and t.series_id is null
   and exists (select 1 from public.path_series where id = 'it-reise');

-- ========== Satz-Vorrat (wie migration-satz-vorrat.sql, F139; ohne die einmalige Übernahme der Beispielsätze) ==========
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

-- ========== F97: Geschichten (identisch mit migration-geschichten.sql) ==========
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


-- ========== F64: Freunde-Duelle (identisch mit migration-duelle.sql) ==========
create table if not exists public.duels (
  id               uuid primary key default gen_random_uuid(),
  group_id         uuid not null references public.rank_groups(id) on delete cascade,
  deck_id          text not null references public.decks(id) on delete cascade,
  challenger       uuid not null references public.profiles(id) on delete cascade,
  opponent         uuid not null references public.profiles(id) on delete cascade,
  word_ids         text[] not null check (cardinality(word_ids) = 10),
  challenger_score smallint not null check (challenger_score between 0 and 10),
  opponent_score   smallint check (opponent_score between 0 and 10),
  status           text not null default 'open' check (status in ('open','done','declined')),
  emoji_challenger text check (emoji_challenger in ('applaus','muskel','herz','lachen','daumen','stern')),
  emoji_opponent   text check (emoji_opponent in ('applaus','muskel','herz','lachen','daumen','stern')),
  created_at       timestamptz not null default now(),
  done_at          timestamptz,
  check (challenger <> opponent)
);
create index if not exists duels_challenger_idx on public.duels (challenger);
create index if not exists duels_opponent_idx on public.duels (opponent);
alter table public.duels enable row level security;
revoke all on public.duels from anon, authenticated;

-- Freunde, gegen die ich in dieser Gruppe spielen kann: andere Kinder der Gruppe, die das Set der Gruppe auch zugewiesen haben.
create or replace function public.duel_friends(p_group uuid)
returns table (profile_id uuid, display_name text, avatar text, title text)
language sql stable security definer set search_path = public as $$
  select p.id, p.display_name, p.avatar, p.title
  from public.rank_groups g
  join public.rank_group_members me on me.group_id = g.id and me.profile_id = auth.uid()
  join public.rank_group_members o on o.group_id = g.id and o.profile_id <> auth.uid()
  join public.profiles p on p.id = o.profile_id and p.role = 'kid'
  where g.id = p_group and g.enabled and g.deck_id is not null
    and exists (select 1 from public.profiles m where m.id = auth.uid() and m.role = 'kid')
    and exists (select 1 from public.deck_access a where a.user_id = auth.uid() and a.deck_id = g.deck_id)
    and exists (select 1 from public.deck_access a where a.user_id = p.id and a.deck_id = g.deck_id)
  order by p.display_name;
$$;

create or replace function public.create_duel(p_group uuid, p_opponent uuid, p_words text[], p_score int)
returns uuid language plpgsql security definer set search_path = public as $$
declare g public.rank_groups; new_id uuid;
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet.' using errcode = '28000'; end if;
  select * into g from public.rank_groups where id = p_group and enabled and deck_id is not null;
  if not found then raise exception 'Diese Gruppe hat kein Set.' using errcode = '22023'; end if;
  if not exists (select 1 from public.duel_friends(p_group) f where f.profile_id = p_opponent) then
    raise exception 'Diese Person kannst du nicht herausfordern.' using errcode = '42501';
  end if;
  if p_score is null or p_score < 0 or p_score > 10 or cardinality(p_words) <> 10
     or (select count(distinct x) from unnest(p_words) x) <> 10
     or (select count(*) from public.vocab v where v.id = any (p_words) and v.deck = g.deck_id) <> 10 then
    raise exception 'Ungültige Wörter.' using errcode = '22023';
  end if;
  if (select count(*) from public.duels d where d.challenger = auth.uid() and d.opponent = p_opponent and d.status = 'open') >= 2
     or (select count(*) from public.duels d where d.challenger = auth.uid() and d.status = 'open') >= 10 then
    raise exception 'Es warten schon genug Duelle.' using errcode = 'P0001';
  end if;
  delete from public.duels where created_at < now() - interval '60 days';
  insert into public.duels (group_id, deck_id, challenger, opponent, word_ids, challenger_score)
  values (p_group, g.deck_id, auth.uid(), p_opponent, p_words, p_score) returning id into new_id;
  return new_id;
end $$;

-- Meine Duelle der letzten 30 Tage. Solange das Duell offen ist, sieht die herausgeforderte Person den Wert der anderen Person nicht.
create or replace function public.my_duels()
returns table (id uuid, group_name text, deck_id text, other_name text, other_avatar text, i_challenged boolean,
               word_ids text[], my_score smallint, other_score smallint, status text, emoji_mine text, emoji_other text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select d.id, g.name, d.deck_id, o.display_name, o.avatar, d.challenger = auth.uid(), d.word_ids,
         case when d.challenger = auth.uid() then d.challenger_score else d.opponent_score end,
         case when d.challenger = auth.uid() then d.opponent_score
              when d.status = 'done' then d.challenger_score else null end,
         d.status,
         case when d.challenger = auth.uid() then d.emoji_challenger else d.emoji_opponent end,
         case when d.challenger = auth.uid() then d.emoji_opponent else d.emoji_challenger end,
         d.created_at
  from public.duels d
  join public.rank_groups g on g.id = d.group_id
  join public.profiles o on o.id = case when d.challenger = auth.uid() then d.opponent else d.challenger end
  where auth.uid() is not null and (d.challenger = auth.uid() or d.opponent = auth.uid())
    and d.created_at > now() - interval '30 days'
  order by d.created_at desc;
$$;

create or replace function public.report_duel(p_id uuid, p_score int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_score is null or p_score < 0 or p_score > 10 then raise exception 'Ungültiger Wert.' using errcode = '22023'; end if;
  update public.duels set opponent_score = p_score, status = 'done', done_at = now()
   where id = p_id and opponent = auth.uid() and status = 'open';
  if not found then raise exception 'Dieses Duell gibt es nicht mehr.' using errcode = 'P0002'; end if;
end $$;

create or replace function public.decline_duel(p_id uuid)
returns void language sql security definer set search_path = public as $$
  update public.duels set status = 'declined', done_at = now() where id = p_id and opponent = auth.uid() and status = 'open';
$$;

-- Emoji nach dem Duell: nur die feste Liste, jede Person setzt ihr eigenes.
create or replace function public.duel_emoji(p_id uuid, p_emoji text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_emoji not in ('applaus','muskel','herz','lachen','daumen','stern') then raise exception 'Unbekanntes Emoji.' using errcode = '22023'; end if;
  update public.duels set emoji_challenger = case when challenger = auth.uid() then p_emoji else emoji_challenger end,
                          emoji_opponent   = case when opponent   = auth.uid() then p_emoji else emoji_opponent end
   where id = p_id and status = 'done' and (challenger = auth.uid() or opponent = auth.uid());
end $$;

-- Eltern sehen alle Duelle ihrer Kinder (30 Tage).
create or replace function public.duels_of_account()
returns table (id uuid, group_name text, kid_name text, other_name text, kid_challenged boolean, kid_score smallint, other_score smallint, status text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select d.id, g.name, k.display_name, o.display_name, d.challenger = k.id,
         case when d.challenger = k.id then d.challenger_score else d.opponent_score end,
         case when d.challenger = k.id then d.opponent_score else d.challenger_score end,
         d.status, d.created_at
  from public.duels d
  join public.rank_groups g on g.id = d.group_id
  join public.profiles k on k.id in (d.challenger, d.opponent) and public.can_manage(k.id)
  join public.profiles o on o.id = case when d.challenger = k.id then d.opponent else d.challenger end
  where d.created_at > now() - interval '30 days'
  order by d.created_at desc;
$$;

revoke all on function public.duel_friends(uuid), public.create_duel(uuid, uuid, text[], int), public.my_duels(),
  public.report_duel(uuid, int), public.decline_duel(uuid), public.duel_emoji(uuid, text), public.duels_of_account() from public, anon;
grant execute on function public.duel_friends(uuid), public.create_duel(uuid, uuid, text[], int), public.my_duels(),
  public.report_duel(uuid, int), public.decline_duel(uuid), public.duel_emoji(uuid, text), public.duels_of_account() to authenticated;

-- ========== F146a: Antwortverlauf (identisch mit migration-antwortverlauf.sql) ==========
-- F146a: Antwortverlauf (nach migration-konten.sql und migration-datenschutz.sql). Wiederholbar.
-- Eine Zeile je gewerteter Antwort, damit sich später Muster je Person erkennen lassen (Abstände, Übungsarten, Tageszeit, Verwechslungen).
-- Nicht gespeichert wird der getippte Text, nur die grobe Fehlerart (err) und, wenn die Eingabe genau ein anderes Wort der Sammlung war, dessen Id.
-- Zweck, Dauer und Rechte siehe datenschutz.html. Aufbewahrung 12 Monate (purge_answer_log), mit dem Konto gelöscht (on delete cascade).
-- Das Protokoll läuft nur, wenn (1) profiles.log_answers an ist und (2) ein Elternteil des Kontos die Datenschutz-Version ab 2026-12-29
-- bestätigt hat (profiles.consent_version; neue Konten stimmen der aktuellen Version ohnehin zu). Sonst werden Zeilen still verworfen.
-- Die App läuft auch ohne diese Migration (Fehler 42P01/42883/PGRST202: es wird nichts protokolliert).

alter table public.profiles add column if not exists log_answers boolean not null default true;

create table if not exists public.answer_log (
  id          uuid primary key,                                         -- vom Gerät erzeugt: doppeltes Hochladen ist harmlos
  user_id     uuid not null references public.profiles(id) on delete cascade,
  word_id     text not null check (char_length(word_id) <= 120),        -- ohne Fremdschlüssel: Wort-Löschungen kosten nichts
  dir         text not null check (dir in ('recognize','recall','dictate','puzzle','forms')),   -- 'forms' = F158
  kind        text not null check (kind ~ '^[a-z]{2,12}$'),             -- Übungsart (due, new, free, hard, dictate, puzzle, check, ahead, ...)
  res         text not null check (res in ('ok','near','no')),
  err         smallint not null default 0 check (err between 0 and 4), -- 0 keine, 1 weiß nicht/leer, 2 Tippfehler, 3 falsch, 4 richtiges Wort, falsche Form
  given_id    text check (given_id is null or char_length(given_id) <= 120),
  box_before  smallint check (box_before between 0 and 6),
  box_after   smallint check (box_after between 0 and 6),
  gap_days    smallint check (gap_days is null or gap_days between 0 and 3700),
  late_days   smallint check (late_days is null or late_days between -3700 and 3700),
  rep         smallint not null default 0 check (rep between 0 and 2),
  ms          smallint check (ms is null or ms between 0 and 600),      -- Zehntelsekunden, bei 60 s gekappt
  sess        integer not null,
  pos         smallint not null default 0 check (pos between 0 and 1000),
  tz          smallint not null default 0 check (tz between -840 and 840),
  answered_at timestamptz not null
);
create index if not exists answer_log_user_time_idx on public.answer_log (user_id, answered_at);
create index if not exists answer_log_user_word_idx on public.answer_log (user_id, word_id, answered_at);
alter table public.answer_log enable row level security;

-- Wer darf für diese Person protokollieren? Schalter an und ein Elternteil des Kontos hat die neue Datenschutz-Version bestätigt.
create or replace function public.answer_log_allowed(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select pr.log_answers from public.profiles pr where pr.id = p_user), false)
     and exists (
       select 1 from public.profiles me
         join public.profiles par on par.account_id = me.account_id and par.role = 'parent'
        where me.id = p_user and par.consent_version is not null and par.consent_version >= '2026-12-29');
$$;

-- Eigene Zeilen lesen die Person selbst und die Eltern des Kontos (für Export und spätere Elternansicht). Der Betreiber sieht nichts.
-- Schreiben: nur die eigenen Zeilen, andere Wege gibt es nicht (kein Update, kein Löschen im Browser).
drop policy if exists answer_log_read on public.answer_log;
create policy answer_log_read on public.answer_log for select to authenticated
  using (user_id = auth.uid() or public.can_manage(user_id));
drop policy if exists answer_log_insert on public.answer_log;
create policy answer_log_insert on public.answer_log for insert to authenticated
  with check (user_id = auth.uid());
revoke all on public.answer_log from anon;
revoke update, delete, truncate on public.answer_log from authenticated;
grant select, insert on public.answer_log to authenticated;

-- Schutz wie bei F28: nie ein Fehler (sonst bliebe die Warteschlange im Gerät hängen), unpassende Zeilen werden still übersprungen.
create or replace function public.answer_log_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare tag date; n int;
begin
  if auth.uid() is null then return new; end if;   -- SQL-Editor, service_role
  if not public.answer_log_allowed(new.user_id) then return null; end if;
  if new.answered_at < now() - interval '60 days' or new.answered_at > now() + interval '1 day' then return null; end if;
  tag := (new.answered_at at time zone 'UTC')::date;
  select count(*) into n from public.answer_log
   where user_id = new.user_id and answered_at >= tag::timestamptz - interval '1 day' and answered_at < tag::timestamptz + interval '2 days';
  if n >= 6000 then return null; end if;   -- höchstens grob 2000 je Tag (3 Tage Fenster wegen Zeitzonen), erfundene Massen werden gekappt
  return new;
end;
$$;
drop trigger if exists answer_log_guard_trg on public.answer_log;
create trigger answer_log_guard_trg before insert on public.answer_log
  for each row execute function public.answer_log_guard();

-- Darf mein Gerät protokollieren? (Die App fragt das beim Laden und merkt es sich.)
create or replace function public.my_answer_log()
returns boolean language sql stable security definer set search_path = public as $$
  select public.answer_log_allowed(auth.uid());
$$;

-- Eltern bestätigen die neue Datenschutz-Version (für bestehende Konten; Datum im Format JJJJ-MM-TT, nicht in der Zukunft).
create or replace function public.confirm_privacy(p_version text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_parent() then raise exception 'Nur Eltern können die Datenschutzerklärung bestätigen.' using errcode = '42501'; end if;
  if p_version !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or p_version > to_char(current_date + 1, 'YYYY-MM-DD') then
    raise exception 'Ungültige Version.' using errcode = '22023';
  end if;
  update public.profiles set consent_version = p_version, consent_at = now()
   where id = auth.uid() and (consent_version is null or consent_version < p_version);
end;
$$;

-- Schalter je Person (Eltern des Kontos). Aus = es wird nichts mehr protokolliert; bereits Gespeichertes bleibt bis zum Löschen (delete_answer_log).
create or replace function public.set_log_answers(p_person uuid, p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_manage(p_person) then raise exception 'Keine Berechtigung.' using errcode = '42501'; end if;
  update public.profiles set log_answers = coalesce(p_on, true) where id = p_person;
end;
$$;

create or replace function public.delete_answer_log(p_person uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.can_manage(p_person) then raise exception 'Keine Berechtigung.' using errcode = '42501'; end if;
  delete from public.answer_log where user_id = p_person;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Aufbewahrung 12 Monate. Aufruf täglich durch die Function konten-aufraeumen (service_role).
create or replace function public.purge_answer_log()
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  delete from public.answer_log where answered_at < now() - interval '12 months';
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.answer_log_allowed(uuid), public.my_answer_log(), public.confirm_privacy(text),
  public.set_log_answers(uuid, boolean), public.delete_answer_log(uuid), public.purge_answer_log() from public, anon;
grant execute on function public.my_answer_log(), public.confirm_privacy(text),
  public.set_log_answers(uuid, boolean), public.delete_answer_log(uuid) to authenticated;
grant execute on function public.purge_answer_log() to service_role;


-- ========== F68b: Challenges mit drei Stufen (identisch mit migration-challenge-stufen.sql) ==========
alter table public.practice_days add column if not exists recall_right integer;
alter table public.practice_days drop constraint if exists practice_days_recall_right_check;
alter table public.practice_days add constraint practice_days_recall_right_check check (recall_right is null or recall_right >= 0);
comment on column public.practice_days.recall_right is 'richtige gewertete Antworten beim Schreiben an dem Tag (NULL = nicht erfasst, dann gilt recall_words)';

-- ========== F151: Set samt Wörtern löschen (identisch mit migration-set-loeschen.sql) ==========
-- F151: Set samt Wörtern löschen. One-off, re-runnable. Nach migration-inhalte-schutz.sql.
-- delete_deck_with_words(p_deck): alles oder nichts in einer Funktion. Löscht aktive und archivierte Wörter samt Lernstand und das Set.
-- Es bleibt gesperrt (mit Grund als Fehlertext, errcode VH006): fremde, Starter-, Premium- und veröffentlichte/gesperrte Sets,
-- Sets mit Freigabe an andere Familien und Sets, die ein Lernpfad benutzt.
create or replace function public.delete_deck_with_words(p_deck text)
returns integer language plpgsql security definer set search_path = public as $$
declare d public.decks; n integer; t text;
begin
  select * into d from public.decks where id = p_deck;
  if not found or not public.is_parent() or d.owner_account is distinct from public.my_account() then
    raise exception 'Dieses Set kannst du nicht löschen.' using errcode = 'VH006';
  end if;
  if d.starter then raise exception 'Starter-Sets verwaltet der Betreiber.' using errcode = 'VH006'; end if;
  if d.visibility = 'premium' and not public.is_operator() then
    raise exception 'Premium-Sets kann nur der Betreiber löschen.' using errcode = 'VH006';
  end if;
  if public.deck_locked(p_deck) then
    raise exception 'Das Set ist veröffentlicht und gesperrt. Der Betreiber entsperrt es zuerst.' using errcode = 'VH006';
  end if;
  if d.visibility = 'shared' or d.share_status in ('approved', 'requested') then
    raise exception 'Das Set ist für alle freigegeben oder beantragt. Zieh zuerst die Freigabe zurück.' using errcode = 'VH006';
  end if;
  if exists (select 1 from public.deck_shares where deck_id = p_deck)
     or exists (select 1 from public.account_decks where deck_id = p_deck and account_id <> d.owner_account) then
    raise exception 'Das Set ist mit anderen Familien geteilt. Nimm zuerst die Freigabe zurück.' using errcode = 'VH006';
  end if;
  if exists (select 1 from public.deck_access da join public.profiles p on p.id = da.user_id
             where da.deck_id = p_deck and p.account_id <> d.owner_account) then
    raise exception 'Das Set wird noch von einer anderen Familie benutzt.' using errcode = 'VH006';
  end if;
  select string_agg(title, ', ') into t from public.path_templates where steps @> jsonb_build_array(jsonb_build_object('deck', p_deck))
    or exists (select 1 from jsonb_array_elements(steps) s where s->>'deck' = p_deck);
  if t is not null then
    raise exception 'Das Set wird von Lernpfaden benutzt (%). Ändere oder lösche zuerst diese Pfade.', t using errcode = 'VH006';
  end if;

  perform set_config('vh.bypass_lock', '1', true);   -- Wörter mit Lernstand dürfen hier mit, auch ohne Archiv (die Prüfungen stehen oben)
  select count(*) into n from public.vocab where deck = p_deck;
  delete from public.vocab where deck = p_deck;
  delete from public.decks where id = p_deck;
  return n;
end $$;
revoke all on function public.delete_deck_with_words(text) from public, anon;
grant execute on function public.delete_deck_with_words(text) to authenticated;

create or replace function public.vocab_delete_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and old.archived_at is null and coalesce(current_setting('vh.bypass_lock', true), '') <> '1'
     and exists (select 1 from public.progress where word_id = old.id) then
    raise exception 'Das Wort hat Lernstand. Archiviere es zuerst, dann kannst du es aus dem Archiv endgültig löschen.' using errcode = 'VH004';
  end if;
  return old;
end $$;

-- ========== F165: Verständnisfragen zu Geschichten (identisch mit migration-geschichten-fragen.sql) ==========
alter table public.stories add column if not exists questions jsonb;
alter table public.stories drop constraint if exists stories_questions_ok;
alter table public.stories add constraint stories_questions_ok check (
  questions is null or (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) between 1 and 5 and char_length(questions::text) <= 4000));

-- ========== F165: Wörterbuch je Sprache (identisch mit migration-woerterbuch.sql) ==========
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

-- ========== Aufräumen (identisch mit migration-aufraeumen.sql, F14) ==========
-- Löscht Reste, die die App nicht mehr benutzt. Steht am Ende, damit ältere Blöcke oben nichts zurückholen.
drop view if exists public.progress_overview;
alter table public.profiles drop constraint if exists profiles_new_per_day_check;
alter table public.profiles drop column if exists new_per_day;

-- ========== F166: Geschichten als Kapitel (identisch mit migration-geschichten-kapitel.sql) ==========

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

-- ========== F167: Story-Konzept und Kurzfassung (identisch mit migration-geschichten-konzept.sql) ==========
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

-- ========== F187: Zeitbudget fürs tägliche Lernen (identisch mit migration-zeitbudget.sql) ==========
alter table public.profiles add column if not exists daily_minutes smallint;
alter table public.profiles drop constraint if exists profiles_daily_minutes_check;
alter table public.profiles add constraint profiles_daily_minutes_check check (daily_minutes is null or daily_minutes in (5, 10, 15));

create or replace function public.set_daily_minutes(p_profile uuid, p_minutes integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_minutes is not null and p_minutes not in (5, 10, 15) then
    raise exception 'Das sind keine gültigen Minuten.' using errcode = '22023';
  end if;
  if p_profile is distinct from auth.uid() and not public.can_manage(p_profile) then
    raise exception 'Das ist nicht deine Person.' using errcode = '42501';
  end if;
  update public.profiles set daily_minutes = p_minutes where id = p_profile;
  if not found then raise exception 'Diese Person gibt es nicht.' using errcode = '42501'; end if;
end $$;
revoke all on function public.set_daily_minutes(uuid, integer) from public, anon;
grant execute on function public.set_daily_minutes(uuid, integer) to authenticated;
