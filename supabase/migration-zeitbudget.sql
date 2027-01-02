-- F187: Zeitbudget fürs tägliche Lernen. Im Supabase SQL-Editor ausführen (wiederholbar).
-- profiles.daily_minutes = Minuten pro Tag, die sich die Person vornimmt: 5, 10 oder 15. null = nicht eingestellt (die App rechnet dann wie früher,
-- die Einheit der Tageseinheit mit 10 Minuten). Kinder dürfen profiles nicht schreiben, deshalb gibt es set_daily_minutes():
-- aufrufen dürfen die Person selbst und ihre Eltern im selben Konto (can_manage). Die Werte entsprechen TIME_BUDGETS in js/shared/rules.js.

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
