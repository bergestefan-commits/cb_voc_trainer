-- Migration: Starter-Sets nur durch den Betreiber verwalten (F90), Dezember 2026
-- Einmal im Supabase SQL Editor ausführen (zuerst lokal, dann live). Kann gefahrlos mehrfach ausgeführt werden.
-- Ersetzt decks_guard() und share_deck_with_code(): Bei Sets mit starter = true lehnt die Datenbank für Nicht-Betreiber Löschen,
-- Ändern (auch Zurückziehen) und Teilen ab. Das gilt auch für Eltern aus der Familie des Betreibers (dem das Set gehört).
-- Keine RLS-Änderung. Nach migration-sets-eigentuemer.sql und migration-set-werkstatt.sql ausführen (die ersetzen die Funktionen sonst wieder).
begin;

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

commit;
