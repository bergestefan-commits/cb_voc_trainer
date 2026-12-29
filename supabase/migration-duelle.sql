-- F64: Freunde-Duelle in Ranglisten-Gruppen (nach migration-ranglisten-gruppen.sql). Wiederholbar.
-- Freunde sind die Mitglieder derselben Ranglisten-Gruppe (die Eltern haben sie mit dem Gruppen-Code bestätigt, F30).
-- Ein Duell: 10 Wörter aus dem Set der Gruppe (nur Gruppen mit Set), die herausfordernde Person spielt zuerst, die andere spielt dieselben
-- 10 Wörter später. Danach fest vorgegebene Emojis (keine Texte, kein Chat). Gespielt wird nur zwischen Kindern; Eltern sehen die Duelle ihrer Kinder.
-- Kein Einfluss auf Stufen, Punkte, Level. Die Tabelle ist für Browser gesperrt: alles läuft über die Funktionen unten.
-- Die App läuft auch ohne diese Migration (Fehler 42883/PGRST202: kein Duell-Eintrag).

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
