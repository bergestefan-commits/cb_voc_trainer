-- F85: Leere Familien- und Einzelkonten werden automatisch gelöscht. Idempotent, im SQL Editor ausführen (erst Test, dann live).
-- Ein Konto ohne Personen wird entfernt, sobald die letzte Person es verlässt (gelöscht oder per move_person() verschoben).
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

-- Einmalig: schon vorhandene leere Konten (ohne Personen, Sets und Ranglisten) aufräumen.
delete from public.accounts a
where not exists (select 1 from public.profiles p where p.account_id = a.id)
  and not exists (select 1 from public.decks d where d.owner_account = a.id)
  and not exists (select 1 from public.rank_groups g where g.owner_account = a.id);
