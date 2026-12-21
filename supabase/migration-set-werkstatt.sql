-- F70 Set-Werkstatt (einmalig, wiederholbar). Spalten für Starter-Sets, Angaben zum Set, Anbietername;
-- ersetzt decks_guard() (Eltern setzen starter/reviewed_at nie; starter nur bei für alle freigegebenen Sets).
-- Keine RLS-Änderung. Nach migration-sets-eigentuemer.sql ausführen (die ersetzt decks_guard() sonst wieder durch die alte Fassung).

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

create or replace function public.decks_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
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
