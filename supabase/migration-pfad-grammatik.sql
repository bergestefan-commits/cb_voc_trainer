-- F102: Grammatik als Baustein im Lernpfad. Wiederholbar (läuft nach migration-pfad-ketten.sql, -verben.sql und -luecken.sql).
-- Ein Pfad-Schritt darf jetzt "typ": "grammatik" haben (Unit eines Sets mit Verben oder Lückensätzen, F06/F18)
-- und dazu eine kurze "erklaerung" (Text, höchstens 600 Zeichen), die auf der Pfad-Karte steht.
-- Sonst ändert sich nichts: path_done, learning_paths und der Lernstand hängen weiter an Set und Unit.
-- Die Prüfung steckt im Trigger path_templates_guard(); die Funktion wird nicht neu geschrieben,
-- sondern an einer Stelle ergänzt (nur wenn das noch nicht geschehen ist).

do $$
declare def text;
begin
  select pg_get_functiondef('public.path_templates_guard()'::regprocedure) into def;
  if def is not null and position('grammatik' in def) = 0
     and position($q$coalesce(s->>'typ', 'vokabeln') <> 'vokabeln' then$q$ in def) > 0 then
    def := replace(def, $q$coalesce(s->>'typ', 'vokabeln') <> 'vokabeln' then$q$,
      $q$coalesce(s->>'typ', 'vokabeln') not in ('vokabeln', 'grammatik')
       or (s ? 'erklaerung' and (jsonb_typeof(s->'erklaerung') <> 'string' or char_length(s->>'erklaerung') > 600)) then$q$);
    execute def;
  end if;
end $$;
