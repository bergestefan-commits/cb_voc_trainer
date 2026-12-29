-- Großer Lernpfad mit Etappen (F140): Reihenfolge, next_id, Rechte, Sperre, Bestand. Ändert nichts (Transaktion mit rollback).
-- Aufruf: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/pfad-serien.sql
begin;

insert into public.accounts (id, name, type, plan) values
  ('aaaaaaaa-0000-0000-0000-00000000000a', 'Familie A', 'family', 'beta'),
  ('eeeeeeee-0000-0000-0000-00000000000e', 'Betreiber', 'family', 'beta');
insert into auth.users (id, email, raw_app_meta_data) values
  ('a0000000-0000-0000-0000-000000000001', 'eltern_a@test.local', '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('a0000000-0000-0000-0000-000000000002', 'kind_a@test.local',   '{"account_id":"aaaaaaaa-0000-0000-0000-00000000000a","role":"kid"}'),
  ('e0000000-0000-0000-0000-000000000001', 'betreiber@test.local','{"account_id":"eeeeeeee-0000-0000-0000-00000000000e","role":"kid"}');
update public.profiles set role = 'parent' where username in ('eltern_a', 'betreiber');
update public.profiles set is_operator = true where username = 'betreiber';
insert into public.decks (id, name, lang, lang_name, owner_account, share_status) values
  ('c-it', 'Italienisch', 'it-IT', 'Italienisch', 'eeeeeeee-0000-0000-0000-00000000000e', 'approved'),
  ('c-es', 'Spanisch', 'es-ES', 'Spanisch', 'eeeeeeee-0000-0000-0000-00000000000e', 'approved');

-- Bestand vor der Migration: vier verkettete Pfade, eine Person lernt auf A2 (wie live). Die Migration-Daten laufen unten noch einmal.
insert into public.path_templates (id, title, lang, level, goal, steps) values
  ('xt-a1', 'Italienisch für die Reise (A1)', 'it', 'A1', 'reise', '[{"deck":"c-it","unit":"1"}]'),
  ('xt-a2', 'Italienisch für die Reise (A2)', 'it', 'A2', 'reise', '[{"deck":"c-it","unit":"2"}]'),
  ('xt-b1', 'Italienisch für die Reise (B1)', 'it', 'B1', 'reise', '[{"deck":"c-it","unit":"3"}]'),
  ('xt-b2', 'Italienisch für die Reise (B2)', 'it', 'B2', 'reise', '[{"deck":"c-it","unit":"4"}]'),
  ('xt-es', 'Spanisch X', 'es', 'A1', 'reise', '[{"deck":"c-es","unit":"1"}]');
update public.path_templates set next_id = 'xt-a2' where id = 'xt-a1';
update public.path_templates set next_id = 'xt-b1' where id = 'xt-a2';
update public.path_templates set next_id = 'xt-b2' where id = 'xt-b1';
insert into public.learning_paths (profile_id, template_id) values ('a0000000-0000-0000-0000-000000000002', 'xt-a2');
create temp table lp0 as select * from public.learning_paths;

-- Bestand: die Migration ist schon eingespielt; erneut ausführen muss gehen (wiederholbar, ändert die Test-Ids nicht)
\i supabase/migration-pfad-serien.sql
-- Die Zusammenfassung des Bestands macht die Migration nur für die echten Ids (it-*-reise); hier wie dort per Reihenfolge
insert into public.path_series (id, title, lang, goal) values ('xt-reise', 'Test für die Reise', 'it', 'reise');
select public.set_series_order('xt-reise', array['xt-a1','xt-a2','xt-b1','xt-b2']) where false;
update public.path_templates t set series_id = 'xt-reise', stage_no = v.no from (values ('xt-a1', 1), ('xt-a2', 2), ('xt-b1', 3), ('xt-b2', 4)) as v(id, no) where t.id = v.id;

do $$
declare
  ea uuid := 'a0000000-0000-0000-0000-000000000001'; ka uuid := 'a0000000-0000-0000-0000-000000000002'; op uuid := 'e0000000-0000-0000-0000-000000000001';
  n int; t text; ok boolean;
begin
  -- 1) Bestand: Serie mit vier Etappen, next_id unverändert, laufender Pfad unberührt
  select count(*) into n from public.path_templates where series_id = 'xt-reise'; assert n = 4, 'vier Etappen: ' || n;
  select string_agg(id, ',' order by stage_no) into t from public.path_templates where series_id = 'xt-reise';
  assert t = 'xt-a1,xt-a2,xt-b1,xt-b2', 'Reihenfolge ' || t;
  assert (select next_id from public.path_templates where id = 'xt-a1') = 'xt-a2' and (select next_id from public.path_templates where id = 'xt-b2') is null, 'next_id';
  assert (select count(*) from public.path_templates where id = 'xt-es' and series_id is null) = 1, 'Einzelpfad bleibt';
  assert not exists (select 1 from public.learning_paths a full join lp0 b using (id) where a.profile_id is distinct from b.profile_id or a.template_id is distinct from b.template_id or a.status is distinct from b.status), 'learning_paths unverändert';

  -- 2) Eltern und Kinder lesen, schreiben nicht
  perform set_config('request.jwt.claims', json_build_object('sub', ea, 'role', 'authenticated')::text, true); set local role authenticated;
  assert (select count(*) from public.path_series where id = 'xt-reise') = 1, 'Eltern lesen Serie';
  begin insert into public.path_series (id, title, lang) values ('x', 'X', 'it'); assert false, 'Eltern dürfen keine Serie anlegen';
  exception when insufficient_privilege or check_violation then null; when others then if sqlstate not in ('42501') then raise; end if; end;
  begin perform public.set_series_order('xt-reise', array['xt-a1']); assert false, 'Eltern dürfen nicht ordnen';
  exception when sqlstate '42501' then null; end;
  reset role;

  -- 3) Betreiber: Reihenfolge ändern ohne Entsperren, next_id folgt
  perform set_config('request.jwt.claims', json_build_object('sub', op, 'role', 'authenticated')::text, true); set local role authenticated;
  perform public.set_series_order('xt-reise', array['xt-a1','xt-b1','xt-a2','xt-b2']);
  assert (select next_id from public.path_templates where id = 'xt-a1') = 'xt-b1', 'next_id nach Umordnen A1';
  assert (select next_id from public.path_templates where id = 'xt-b1') = 'xt-a2', 'next_id nach Umordnen B1';
  assert (select next_id from public.path_templates where id = 'xt-b2') is null, 'letzte Etappe ohne next_id';
  perform public.set_series_order('xt-reise', array['xt-a1','xt-a2','xt-b1','xt-b2']);

  -- 4) Etappe herausnehmen und wieder aufnehmen
  perform public.set_series_order('xt-reise', array['xt-a1','xt-a2','xt-b2']);
  assert (select series_id from public.path_templates where id = 'xt-b1') is null and (select next_id from public.path_templates where id = 'xt-b1') is null, 'herausgenommen';
  assert (select next_id from public.path_templates where id = 'xt-a2') = 'xt-b2', 'Lücke geschlossen';
  perform public.set_series_order('xt-reise', array['xt-a1','xt-a2','xt-b1','xt-b2']);

  -- 5) Regeln: andere Sprache, doppelte Etappe, Inhalt bleibt gesperrt
  begin perform public.set_series_order('xt-reise', array['xt-a1','xt-es']); assert false, 'andere Sprache';
  exception when check_violation then null; end;
  begin perform public.set_series_order('xt-reise', array['xt-a1','xt-a1']); assert false, 'doppelt';
  exception when check_violation then null; end;
  begin update public.path_templates set title = 'Geändert' where id = 'xt-a1'; assert false, 'Titel bleibt gesperrt';
  exception when sqlstate 'VH003' then null; end;
  reset role;
  perform set_config('request.jwt.claims', '{}', true);

  -- 6) Etappe löschen schließt die Lücke (Bypass wie SQL-Editor), Serie löschen löst die Etappen
  delete from public.path_templates where id = 'xt-b1';
  assert (select next_id from public.path_templates where id = 'xt-a2') = 'xt-b2', 'nach Löschen verbunden';
  delete from public.path_series where id = 'xt-reise';
  assert (select count(*) from public.path_templates where id like 'xt-%' and series_id is not null) = 0, 'Etappen gelöst';
  raise notice 'pfad-serien.sql ok';
end $$;

rollback;
