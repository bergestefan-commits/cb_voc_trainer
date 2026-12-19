-- Migration: Kind in ein anderes Konto verschieben (F72), Dezember 2026
-- Einmal im Supabase SQL Editor ausführen (zuerst im lokalen Test, dann live), BEVOR die neue App-Version online geht.
-- Setzt migration-konten.sql (F41) und migration-sets-eigentuemer.sql (F42) voraus. Kann gefahrlos mehrfach ausgeführt werden.
-- Ändert keine Tabellen und keine Zugriffsregeln, legt nur die Funktion move_person() an.
--
-- Der Betreiber verschiebt ein Kind in ein anderes Familienkonto. Lernstand, Punkte, Abzeichen und Aussehen bleiben bei der Person
-- (sie hängen an der Person, nicht am Konto). Rangliste und Verwaltung wechseln automatisch mit, weil beides über profiles.account_id läuft.
-- Set-Zuweisungen (deck_access) zu Sets, die das Zielkonto nicht sehen darf, entfallen; die übrigen bleiben.
begin;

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
  -- F30: Ranglisten-Gruppen verlassen (nur, wenn migration-ranglisten-gruppen.sql schon gelaufen ist)
  left_groups := 0;
  if to_regclass('public.rank_group_members') is not null then
    execute 'with l as (delete from public.rank_group_members where profile_id = $1 returning 1) select count(*) from l' into left_groups using p_person;
  end if;
  update public.profiles set account_id = p_target where id = p_person;
  return jsonb_build_object('removed', to_jsonb(removed), 'kept', kept, 'groups', left_groups);
end;
$$;
revoke all on function public.move_person(uuid, uuid) from public, anon;
grant execute on function public.move_person(uuid, uuid) to authenticated;

commit;
