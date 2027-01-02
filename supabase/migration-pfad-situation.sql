-- F186: Eine Pfad-Unit bekommt einen Titel, eine Situation und Kann-Sätze. Wiederholbar (läuft nach migration-pfad-grammatik.sql).
-- Die Angaben stehen je Schritt in path_templates.steps: "titel" (Text, höchstens 60 Zeichen), "situation" (Text, höchstens 240),
-- "kann" (Liste aus höchstens 5 Texten mit höchstens 100 Zeichen). Alles ist freiwillig; Pfade ohne die Angaben laufen wie bisher.
-- Die Tabellen ändern sich nicht. Die Prüfung steckt im Trigger path_templates_guard(); die Funktion wird nicht neu geschrieben,
-- sondern an einer Stelle ergänzt (nur wenn das noch nicht geschehen ist). Die Grenzen entsprechen PATH_STEP_TITLE_MAX,
-- PATH_SITUATION_MAX, PATH_KANN_MAX und PATH_KANN_LEN in rules.js.

create or replace function public.path_step_extras_ok(s jsonb)
returns boolean language sql immutable as $$
  select (not (s ? 'titel') or (jsonb_typeof(s->'titel') = 'string' and char_length(s->>'titel') <= 60))
     and (not (s ? 'situation') or (jsonb_typeof(s->'situation') = 'string' and char_length(s->>'situation') <= 240))
     and (not (s ? 'kann') or (jsonb_typeof(s->'kann') = 'array' and jsonb_array_length(s->'kann') <= 5
          and not exists (select 1 from jsonb_array_elements(s->'kann') k where jsonb_typeof(k) <> 'string' or char_length(k #>> '{}') > 100)))
$$;

do $$
declare def text;
begin
  select pg_get_functiondef('public.path_templates_guard()'::regprocedure) into def;
  if def is not null and position('path_step_extras_ok' in def) = 0
     and position($q$char_length(s->>'erklaerung') > 600)) then$q$ in def) > 0 then
    def := replace(def, $q$char_length(s->>'erklaerung') > 600)) then$q$,
      $q$char_length(s->>'erklaerung') > 600))
       or not public.path_step_extras_ok(s) then$q$);
    execute def;
  end if;
end $$;
