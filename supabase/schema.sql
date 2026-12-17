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
alter table public.progress add constraint progress_direction_check check (direction in ('recognize', 'recall'));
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

-- ========== Aufräumen (identisch mit migration-aufraeumen.sql, F14) ==========
-- Löscht Reste, die die App nicht mehr benutzt. Steht am Ende, damit ältere Blöcke oben nichts zurückholen.
drop view if exists public.progress_overview;
alter table public.profiles drop constraint if exists profiles_new_per_day_check;
alter table public.profiles drop column if exists new_per_day;
