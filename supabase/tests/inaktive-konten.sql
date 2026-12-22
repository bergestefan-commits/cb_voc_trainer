-- F44b: Test von inactive_accounts() (letzte Aktivität je Konto). Ändert nichts (alles in einer Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/inaktive-konten.sql
begin;
insert into public.accounts (id, name, created_at) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'Alt', now() - interval '30 months'),
  ('bbbbbbbb-0000-0000-0000-00000000000b', 'AktivKind', now() - interval '30 months'),
  ('cccccccc-0000-0000-0000-00000000000c', 'Betreiber', now() - interval '30 months'),
  ('dddddddd-0000-0000-0000-00000000000d', 'Angemeldet', now() - interval '30 months');
insert into auth.users (id, email, raw_app_meta_data, last_sign_in_at) values
  ('a0000000-0000-0000-0000-000000000001', 'alt@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"parent"}', null),
  ('b0000000-0000-0000-0000-000000000001', 'kind@test.local', '{"account_id":"bbbbbbbb-0000-0000-0000-00000000000b","role":"kid"}', null),
  ('c0000000-0000-0000-0000-000000000001', 'chef@test.local', '{"account_id":"cccccccc-0000-0000-0000-00000000000c","role":"parent"}', null),
  ('d0000000-0000-0000-0000-000000000001', 'login@test.local', '{"account_id":"dddddddd-0000-0000-0000-00000000000d","role":"parent"}', now() - interval '2 days');
update public.profiles set is_operator = true where id = 'c0000000-0000-0000-0000-000000000001';
insert into public.practice_days (profile_id, datum) values ('b0000000-0000-0000-0000-000000000001', current_date - 3);
update public.accounts set inactive_notice_at = now() - interval '5 days' where id = 'aaaaaaaa-0000-0000-0000-00000000000a';

do $$
declare r record; n int;
begin
  select * into r from public.inactive_accounts() where account_id = 'aaaaaaaa-0000-0000-0000-00000000000a';
  if r.last_activity > now() - interval '29 months' or r.last_activity < now() - interval '31 months' then raise exception 'Alt: Anlegedatum erwartet, ist %', r.last_activity; end if;
  if r.notice_at is null then raise exception 'Alt: Vermerk fehlt'; end if;
  select * into r from public.inactive_accounts() where account_id = 'bbbbbbbb-0000-0000-0000-00000000000b';
  if r.last_activity < now() - interval '4 days' then raise exception 'Übung des Kindes zählt nicht: %', r.last_activity; end if;
  select * into r from public.inactive_accounts() where account_id = 'dddddddd-0000-0000-0000-00000000000d';
  if r.last_activity < now() - interval '3 days' then raise exception 'Anmeldung zählt nicht: %', r.last_activity; end if;
  select count(*) into n from public.inactive_accounts() where account_id = 'cccccccc-0000-0000-0000-00000000000c';
  if n <> 0 then raise exception 'Betreiber-Konto darf nicht vorkommen'; end if;
end $$;

-- Browser-Rollen dürfen die Funktion nicht aufrufen
do $$
begin
  set local role authenticated;
  begin perform * from public.inactive_accounts(); raise exception 'authenticated darf inactive_accounts() nicht aufrufen';
  exception when insufficient_privilege then null; end;
  set local role anon;
  begin perform * from public.inactive_accounts(); raise exception 'anon darf inactive_accounts() nicht aufrufen';
  exception when insufficient_privilege then null; end;
  reset role;
end $$;
rollback;
