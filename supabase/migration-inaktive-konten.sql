-- Migration: Inaktive Konten erinnern und löschen (F44b), Dezember 2026
-- Einmal im Supabase SQL Editor ausführen (zuerst im lokalen Test, dann live). Kann gefahrlos mehrfach ausgeführt werden.
-- Neu: accounts.inactive_notice_at (wann die Erinnerungs-E-Mail rausging) und die Funktion inactive_accounts(), die je Konto die
-- letzte Aktivität liefert: späteste Anmeldung einer Person, späteste Übung (practice_days, progress), mindestens das Anlegedatum.
-- Betreiber-Konten kommen nicht vor. Nur der Service-Schlüssel (Edge Function konten-aufraeumen) darf die Funktion aufrufen.
-- Danach: Secrets setzen, `supabase functions deploy konten-aufraeumen --no-verify-jwt`, GitHub-Secrets für den Zeitplan (siehe README).
begin;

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

commit;
