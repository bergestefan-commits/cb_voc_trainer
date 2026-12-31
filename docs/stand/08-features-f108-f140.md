# Stand: Features F108 bis F140 und Design (Üben, Inhalte, Lernpfade, Menüs, 0.88 bis 0.103)

(Teil von `docs/STAND.md`, Übersicht dort.)

## F108: Wechselnde Rückmeldungen und „x in Folge“ (0.88.0)

- Der Anfang der Rückmeldung wechselt (z. B. „Super!“, „Genau!“, „Fast!“, „Ganz nah dran!“, „Noch nicht ganz.“), nie derselbe Text zweimal hintereinander. Lösung und Schreibweisen-Hinweis folgen unverändert; kein Text verrät die Antwort. Texte und `praiseIndex/praiseText` in `js/shared/rules.js`.
- Zähler „N in Folge“ ab 3 richtigen Antworten in Folge (neben „Wiederholen · 2 von 10“); der Fortschrittsbalken wird ab 3 gelb, ab 5 orange, ab 10 rot (`comboLevel`). Ohne Animation, bei `prefers-reduced-motion` auch kein Übergang. Der Zähler gilt nur innerhalb einer Runde, wird bei einer nicht richtigen Antwort null und ändert weder Punkte noch Stufen.
- Zwischenmeldungen: bei 5, 10, 15 … in Folge „N in Folge! Weiter so!“ in der Rückmeldung; beginnt die Wiederholung falscher Karten, steht einmal „Jetzt wiederholen wir, was noch nicht saß.“ über der Karte.
- Test: `tests/ueben.test.js`. Keine Migration, keine Function.

## F112: Tippen auf ein Wort spricht es aus (0.89.0)

- Beispielsatz: jedes Wort ist antippbar und wird einzeln vorgelesen (`sentenceParts` in rules.js trennt Satzzeichen ab, getestet in `tests/ueben.test.js`; `fillExample` in session.js). Gilt für die Karte, wo der Satz ohnehin sichtbar ist (`exampleVisible`: bei neuen Wörtern und nach der Antwort), und in der Wörterliste.
- Das Fremdwort auf der Erkennen-Karte (und in der Wörterliste) ist antippbar wie der Knopf „Anhören“. Bei Abrufen, Hör-Diktat und Satz-Puzzle ist nichts antippbar, solange die Antwort nicht sichtbar ist, es wird also nie eine Lösung verraten.
- Ohne Sprachausgabe bleibt alles normaler Text. Per Tastatur erreichbar (Tab, Enter/Leertaste); Enter auf einem Wort springt nicht zur nächsten Karte. Keine Migration, keine Function.

## F113: „Kann gerade nicht hören“ im Hör-Diktat (0.90.0)

- Im Hör-Diktat gibt es den Knopf „🔇 Kann gerade nicht hören“. Er beendet die Runde (schon beantwortete Karten sind gespeichert) und pausiert alle Hörübungen für `LISTEN_PAUSE_MIN`=15 Minuten. Keine Strafe: Stufen, Punkte und Serie bleiben unberührt.
- Die Pause steht nur im Gerät (`u.<uid>.nolisten`, Zeitpunkt; wird beim Abmelden mit den übrigen lokalen Daten gelöscht). Regeln `listenPauseUntil/listenPaused/listenPauseClock` in rules.js (getestet in `tests/ueben.test.js`).
- Freies Hör-Diktat: Start gesperrt mit Hinweis „pausiert bis HH:MM Uhr“; auch die Ersatzrunde „Wörter vorziehen“ sieht das Diktat dann als nicht möglich.
- Lernpfad: Solange die Pause läuft, entfällt der Diktat-Teil (`dictNeeded` false, wie ohne Sprachausgabe), der Pfad geht mit Puzzle oder der nächsten Unit weiter und hängt nie fest. Nach der Pause kommt das nicht erledigte Diktat wieder dran (die Pfadkarte kann dann zur früheren Unit zurückspringen, weil der Teil nicht als erledigt gespeichert wird). Die Pfad-Karte zeigt „Hör-Diktat pausiert bis …“. Keine Migration, keine Function.

## F114: Falsche Karten im Satz-Puzzle (0.91.0)

- Zur Wortbank kommen ein bis zwei Karten, die nicht zum Satz gehören (`puzzleDecoyCount`: 1 bei bis zu 4 Wörtern, sonst 2). Sie stammen aus anderen Beispielsätzen des Sets (`puzzleDecoys` in rules.js, getestet in `tests/ueben.test.js`). Ein Hinweis über dem Satz sagt, dass Karten zu viel sind.
- Ein Ablenker sieht nie aus wie ein Wort des Satzes (Groß-/Kleinschreibung und Satzzeichen am Rand egal) und nie wie ein anderer Ablenker; so bleiben gleiche Karten austauschbar und andere richtig gelegte Reihenfolgen mit denselben Wörtern gelten weiter als richtig. Gewertet wird unverändert nur der Satz (`puzzleJudge`): ein Ablenker statt eines Satzworts ergibt „fast“, nie „richtig“.
- Es lassen sich höchstens so viele Karten legen, wie der Satz Wörter hat; „Prüfen“ gilt erst dann. „Weiß ich nicht“ legt die richtigen Karten, die Ablenker bleiben liegen. Gibt es im Set keine passenden anderen Sätze, sieht das Puzzle aus wie vorher. Punkte, Tageslimit und Pfad-Schritt unverändert. Keine Migration, keine Function.

## F133: Inhalte sicher ändern, Stufe 1 und 2 (0.95.0)

Vorbild ist die Spezifikation `F133-spezifikation.md`; umgesetzt sind **Stufe 1 (Sicherheitsnetz)** und **Stufe 2 (Sperre)**, Entwurf und Veröffentlichen (Stufe 3) noch nicht. Migration `supabase/migration-inhalte-schutz.sql` (nach `migration-pfad-anpassung.sql`; ersetzt `rename_unit` und die Leserichtlinie von `vocab`), Test `supabase/tests/inhalte-schutz.sql` und `tests/inhalte.test.js`.

**Archiv.** `vocab.archived_at`; archivierte Wörter sehen nur Bearbeitende (RLS `vocab_read`), die Kinder-App filtert zusätzlich für Eltern in der Lern-App (`fetchVocab`). Der Lernstand (`progress`) bleibt. Trigger `vocab_delete_guard`: ein Wort mit Lernstand wird nur gelöscht, wenn es archiviert ist (`VH004`); ohne Lernstand oder ohne angemeldete Person (Konto löschen, SQL) geht Löschen wie vorher. vokabeln.html: Knopf „Archivieren“, Reiter „Archiv“ (zurückholen, endgültig löschen mit Betroffenen-Zahl und zwei Klicks). Der Import setzt `archived_at` auf leer; neue Wort-Ids berücksichtigen archivierte Ids. Admin-Seiten laden ohne die Spalte weiter (`hasArchive`, 42703).

**Verlauf und Rückgängig.** `content_log` (Zeit, Person, Tabelle, Schlüssel, Op, alt, neu, `tx` = Transaktion, `note`, `undone_at`) wird per Trigger für `vocab`, `deck_units`, `decks`, `path_templates` geschrieben (nur wenn sich eine Zeile wirklich ändert; Aufräumen nach 365 Tagen). Lesen: Betreiber alles, Eltern ihr Konto. `undo_content_tx(tx, row?)` nimmt alle Zeilen einer Transaktion neueste zuerst zurück (alles oder nichts), nur wenn die Zeile seitdem unverändert ist (`VH005`). Ein Umbenennen (`note` „Unit umbenannt“) ist nicht rückgängig zu machen, man benennt zurück. `contentLogLine`/`contentLogGroups` in rules.js. `js/shared/inhalt.js` zeichnet Verlauf und Sperrhinweis (vokabeln.html, betreiber-pfade.html).

**Betroffene, Verschieben, Umbenennen.** `content_impact(deck, ids?, unit?)` zählt Personen, Familien und Wörter mit Lernstand (nur Zahlen). `move_words(ids, deck, unit)` (F131) ändert nur `vocab.deck`/`unit`; Wort-Ids und `progress` bleiben; Ergebnis nennt Kinder ohne `deck_access` aufs Ziel und betroffene Pfade. `rename_unit` schreibt zusätzlich `path_templates.steps` (ohne Doppelte beim Zusammenlegen), `path_done` und `learning_paths.skipped` um. (`review_templates` und `next_id` verweisen auf Pfad-Ids, nicht auf Units, und bleiben unberührt.)

**Sperre.** Gesperrt (`deck_locked`): Starter-Sets, Premium-Sets und für alle freigegebene Sets, deren Eigentümerkonto einen Betreiber hat; zentrale Pfade (`path_locked`, `owner_account` leer). Trigger auf `vocab`, `deck_units`, `path_templates` lehnen Ändern, Einfügen, Löschen ab (`VH003`), solange nicht `content_unlocks` einen laufenden Eintrag hat. Entsperren nur der Betreiber (`unlock_content`, 30 Minuten, Obergrenze 120; `lock_content`), `content_locks()` liefert die Liste für die Hinweiskästen. Neue zentrale Pfade und neu angelegte, gleich gesperrte Sets sind 30 Minuten offen; nur die Reihenfolge (`sort`) der Pfade ist immer änderbar. Ohne angemeldete Person gilt die Sperre nicht (SQL Editor, Edge Functions mit service_role); `rename_unit` zieht gesperrte zentrale Pfade bewusst mit. Eltern-Sets, die für alle freigegeben sind, bleiben frei änderbar (Festlegung 6 der Spezifikation).

**Festlegungen (Empfehlungen der Spezifikation, von Stefan mit „bitte umsetzen“ übernommen):** Endgültig löschen darf auch ein Elternteil aus dem Archiv, ohne 30-Tage-Automatik (Papierkorb-Frist entfällt); Unit umbenennen zieht Pfade mit; Warnung statt Auswahl bei geänderter Bedeutung eines Worts mit Lernstand.

## F103: Einstufungstest (0.100.0)

Vorbild ist die Spezifikation `F103-spezifikation.md` (Projektordner `f103/`). Vor dem ersten Üben findet eine Person heraus, bei welchem Pfad einer Kette sie einsteigt (z. B. Italienisch A1 bis B2).

- **Angebot:** Karte „Wo steigst du ein?“ auf der Pfadkarte, nur bei einem frischen Pfad (kein Wort geübt) mit Folgepfad („Danach weiter mit“), ohne Tarifgrenze (`path_units` leer), mindestens zwei Niveaus mit je mindestens 6 noch neuen Wörtern, einmal je Pfadstart (eine Zeile `placements` je Pfad). Ohne die Migration erscheint nichts.
- **Test:** Sitzungsart `placement` (Übungsart wie `jump`: nur Erkennen mit „Weiß ich nicht“, keine Punkte, keine Stufen, Wörter bleiben neu). Blöcke je Niveau mit 8 Wörtern aus allen Units des Niveaus (nur aus dem Set der ersten Unit, damit die Antworten aus demselben Set kommen). Bestanden ab 6 von 8 (`PLACEMENT_PASS` 0,75, mindestens `PLACEMENT_MIN` 6 Wörter). Zweiteilung: Start beim mittleren Niveau, höher bei bestanden, tiefer sonst, höchstens 3 Blöcke (24 Wörter). Annahme: wer ein Niveau kann, kann auch die darunter.
- **Ergebnis:** Vorschlag = Niveau über dem höchsten bestandenen (höchstens das letzte), nichts bestanden = am Anfang bleiben. Der Text sagt ausdrücklich, dass nur der Wortschatz geprüft wurde (`PLACEMENT_NOTE`).
- **Entscheidung:** Erwachsene (Eltern-Rolle) sehen sofort „Bei … starten“ / „Beim Anfang bleiben“ (`decide_placement`). Bei Kindern geht der Vorschlag an die Eltern („Lernende“, Box `placementBox`); das Kind kann nicht selbst entscheiden (auch die Datenbank lehnt das ab). Übernehmen beendet den bisherigen Pfad und startet den vorgeschlagenen mit Tempo und noch gültigem Zieldatum und weist die Sets zu; die Wörter darunter bleiben neu und sind im freien Lernen da, die Pfade darunter kommen nicht in die Wiederholung.
- **Daten:** `migration-einstufung.sql` (Tabelle `placements`, `report_placement` rechnet den Vorschlag selbst nach, `decide_placement`, Hilfsfunktionen `start_path_row`/`path_chain_ids`; `advance_path` nutzt dieselbe Startlogik, Verhalten unverändert). Tests: `tests/einstufung.test.js`, `supabase/tests/einstufung.sql`.
- **Grenzen:** Das Ergebnis ist nur so gut wie die Staffelung der Wörter nach Niveau; deshalb nur ein Vorschlag. Kette über mehrere Sets: nur Wörter des ersten Sets werden getestet. Stefan (mit Lernstand) bekommt den Test nicht angeboten. Noch offen: Tippen oder Hören als zweite Aufgabenart.
## Design „Luft“: ruhigere Gestaltung der Kinder-App (0.96.0 bis 0.98.0)

Auf Stefans Wunsch („luftiger, weniger funktional“), Richtung A der Entwürfe. Nur Gestaltung, keine Migration, keine Function, keine Regeländerung. Drei aufeinander aufbauende PRs.

- **0.96.0 Grundstil (`style.css`):** warmer Grundton, weiche Schatten statt 2-px-Rahmen (`--shadow`, `--shadow-sm`), Rundungen `--r`/`--r-md`/`--r-sm`, runde Knöpfe, Reiter als Pille, Farbthemen und Dunkelmodus angepasst. Eingabefelder, Tabellen und Verwaltungskarten der Elternseiten behalten ihre Linien (Schritt 5 steht noch aus).
- **0.97.0 Start „Üben“:** Karte „Heute dran“ mit großer Zahl und Knopf „Los geht’s“ (`dueGo`); Gemischt/Schreiben/Erkennen sind eine Auswahl (`.seg`), die nur die Variante merkt (`duedir`) und erst mit „Los geht’s“ startet; ist bei der gewählten Variante nichts fällig, nimmt der Knopf die erste mit Fälligem. Weitere Übungen als Liste „Mehr üben“ (`.moreRow`, IDs und Hinweis-Elemente bleiben). Zahlen und Unit-Auswahl in einer Karte. Der Auswahlrahmen der Set-Karte erscheint nur bei mehreren Sets (`.setCards.multi`).
- **0.98.0 Lernkarte und Ergebnis:** Karte ohne Linienpapier, zentriert, ohne äußere Kartenfläche (`.session`), Antworten als einzelne Karten, Rückmeldung und „Weiter“ breit; Ergebnis zentriert mit gestapelten Knöpfen.
- Platz für Grafiken (Schritt 4) ist noch nicht eingebaut: sie kommen von Stefan (Scenario). Der Name bleibt aus den Texten heraus nur, wo er ohnehin schon steht.

## Violett und Figur-Platzhalter (0.99.0)

Der Name bleibt „Vokabelheft“ (Stefan, 28.12.2026: ein neuer Name wird noch gesucht). Dieser Stand nimmt nur das Aussehen mit. Baut auf dem Design „Luft“ (PR 101 bis 103) auf. Keine Migration, keine Function.

- **Farben:** Hauptfarbe Violett (`--cover` #5b4bd6, dunkel #6a5be8, Text weiß 6,1:1 bzw. 4,9:1), Text-Violett `--ink`, Koralle `--tab`. Das Farbthema „heft“ heißt jetzt „Violett“ (die Kennung bleibt). Freigeschaltete Themen sind unverändert.
- **Symbol:** neue App-Symbole `icon-180/192/512.png` (violett mit weißer Figur), `theme-color` und Manifest-Farben.
- **Figur:** `img/figur.svg` ist ein Platzhalter und wird später durch die Scenario-Grafik ersetzt (gleicher Dateiname). Sie steht in der Kopfzeile, auf der Anmeldung, der Karte „Heute dran“ und dem Ergebnis.
- Name, Untertitel, Mails und Functions sind unverändert.

## Eltern- und Betreiberseiten im neuen Design (0.101.0)

Schritt 5 des Designs „Luft“ (Stefan, 29.12.2026). Nur Gestaltung, keine Migration, keine Function, keine Regeländerung.

- **Navigation am Handy:** schwebende Leiste mit Abstand zum Rand, Schatten statt Linie, aktiver Bereich als weiche Fläche; eine Zeile für alle Bereiche (`--cols` wird jetzt auch in `renderParentNav` gesetzt, vorher brach die Leiste bei sechs Einträgen in zwei Zeilen um).
- **Felder, Tabellenkarten, Dialoge:** 1,5-px-Rahmen, Rundungen `--r-sm`, Tabellenzeilen am Handy als Karten mit Schatten, Dialoge ohne Rahmen.
- **Erklärtexte:** die langen Hilfetexte auf Lernende, Sets, Vokabeln und Ranglisten sind eingeklappt („So funktioniert es“, `.helpBox`).
- Gilt für Eltern- und Betreiberseiten, weil beide `style.css` und die gleiche Navigation nutzen.

## Lernpfade: Abstand zwischen den Pfad-Boxen (0.101.1)

Auf pfade.html und betreiber-pfade.html standen die Boxen der einzelnen Pfade ohne Abstand untereinander. Die Listen sind jetzt eine Spalte mit Abstand, die Boxen haben den leichten Schatten. Nur `style.css`.

## Lernpfade: Titelabstand und Cache der Elternseiten (0.101.2)

- **Lücke im Betreiber-Pfadkarten:** Titel und Zeile darunter lagen als getrennte Elemente direkt in der Spalte der Karte (Abstand 20 px je Element). Titel und Zeile stehen jetzt in einem gemeinsamen Block (`js/operator/pfade.js`).
- **Alte style.css nach einem Merge:** nur die Kinder-App meldete den Service Worker an. Auf allen Eltern- und Betreiberseiten kam style.css deshalb bis zu 10 Minuten aus dem Browser-Cache von GitHub Pages. `parent.js` meldet den Service Worker jetzt auch dort an (er fragt je Aufruf beim Server nach). Gilt ab dem zweiten Aufruf einer Seite nach dieser Version.

## F140: Großer Lernpfad mit Etappen (0.102.1)

Die vier italienischen Pfade A1 bis B2 sind ein großer Pfad „Italienisch für die Reise“ mit vier Etappen (Stefan, 29.12.2026). Spezifikation: F140 im Projektordner.

- **Daten** (`migration-pfad-serien.sql`): Tabelle `path_series`, `path_templates.series_id/stage_no`; `next_id` wird aus der Reihenfolge der Etappen gesetzt, deshalb laufen automatischer Wechsel, Einstufungstest, Sprungtest und Rückmeldung unverändert. Lernstand und laufende Pfade bleiben unberührt (kein Eingriff in `learning_paths`, `progress`, `path_done`, `placements`). Die Migration fasst die vier italienischen Pfade selbst zusammen.
- **Lernende:** Wegleiste (✓ A1 · ● A2 · ○ B1 · ○ B2) und „Gesamt: 13 von 40 Units“. Etappen vor dem Einstieg per Test gelten als „übersprungen“ und zählen nicht mit.
- **Eltern:** Die Auswahl zeigt den großen Pfad als einen Eintrag, darunter „Starten bei“ (Etappe). Laufender Pfad: „Etappe 2 von 4“.
- **Betreiber:** Karte je großem Pfad, Etappen eingeklappt, Reihenfolge, Hinzufügen und Herausnehmen ohne Entsperren.
- **Festlegungen:** nur zentrale Pfade (eigene große Pfade der Eltern später), Zieldatum weiter je Etappe, Gratis-Grenze weiter je Etappe, Titel der Etappen unverändert.

## Startseite: nur ein Symbol neben der Begrüßung (0.101.3)

Neben „Hallo Mia!“ standen der Oktopus (Kopfzeile) und das selbst gewählte Symbol der Person. Der Oktopus ist aus der Kopfzeile entfernt; dort steht nur noch das eigene Symbol. Der Oktopus bleibt auf der Anmeldeseite, in der Karte „Heute dran“ und auf dem Ergebnis.

## Einheitlicher Pfeil bei ausklappbaren Bereichen (0.101.5)

Bei „Lernpfad“ und „Sets“ in den Personenkarten (Seite Lernende) fehlte der Pfeil, weil die Zeile als Flex dargestellt wird; „Problemwörter und Übungstage“ und „Units benennen …“ (Vokabeln) hatten die Standard-Dreiecke des Browsers. Jetzt zeigen alle den gleichen kleinen Pfeil, der sich beim Aufklappen dreht. Nur `style.css`. Die Bereiche mit `.pick` (▾/▴) und die Hilfen (ⓘ) waren schon in Ordnung.

## Menüleiste der Lern-App mit Symbolen und Verwaltung (0.101.4)

- Die Leiste „Üben, Wörter, Ich“ hat jetzt schlichte Symbole mit dem Wort darunter (`index.html`, `#nav` in `style.css`).
- **Verwaltung** ist ein vierter Punkt der Leiste (Symbol Regler, `#tab-admin`), sichtbar nur für Eltern und Einzelkonten (`isParentRole` in `show()`, views.js). Kinder sehen weiter drei Punkte.
- Unter „Ich“ gibt es den Knopf „Zur Verwaltung“ nicht mehr. „Passwort ändern“ ist ein unauffälliger Link (`#kontoLink`, weiter nur für Eltern und Einzelkonten). Der Knopf „Zur Verwaltung“ auf der leeren Startseite (F75) bleibt.

## Dieselbe Menüleiste in Verwaltung und Betreiberbereich (0.103.0)

- Auf allen Eltern- und Betreiberseiten steht unter dem Kopf die gleiche Leiste wie in der Lern-App: Üben, Wörter, Ich, Verwaltung (`renderAppNav` in `parent.js`, `APP_NAV_ITEMS`, Stil `.appNav` in `style.css`). „Verwaltung“ ist der aktive Punkt, auch auf den Betreiberseiten.
- Üben, Wörter und Ich führen in die App und öffnen gleich den passenden Reiter (`./#practice`, `./#list`, `./#profile`; `startView()` in `js/app/main.js` liest den Hash einmal und entfernt ihn).
- Die Leisten der Verwaltung (Lernende, Sets, …) und des Betreiberbereichs bleiben als zweite Ebene darunter (am Handy unten, am Rechner eine Zeile darunter).

## Sets: Familienbereich entfernt (0.103.1)

Name der Familie und Konto-Code stehen nur noch auf der Seite Konto (Abschnitt Familie), nicht mehr oben auf der Seite Sets. Der Hinweis im Teilen-Dialog verweist auf „Konto“. Der eigene Code steht dort weiter im Teilen-Dialog (`shareOwnCode`).

## Betreiberseiten: Abmelden als Text (0.103.2)

Auf den Betreiberseiten steht oben rechts nur noch „Abmelden“ als schlichter Text (wie „gespeichert“ in der App, `.logoutText`). Die Knöpfe „Verwaltung“ und „Zur App“ sind weg; dorthin führt die obere App-Leiste (Üben, Wörter, Ich, Verwaltung). Die Seiten der Verwaltung haben ihre Knöpfe im Kopf (Betreiber, Zur App, Abmelden) unverändert.

## Verwaltung: Kopfzeile aufgeräumt (0.103.3)

Auf den Seiten der Verwaltung steht oben rechts nur noch „Abmelden“ als schlichter Text. „Zur App“ ist weg (dorthin führt die obere App-Leiste). „Betreiber“ ist der letzte Punkt der zweiten Menüebene und nur für den Betreiber sichtbar (`renderParentNav` in `parent.js`).

## Elternteil einladen auf „Lernende“ (0.103.4)

Der Block „Elternteil einladen“ (Einladungslink, offene Links, Widerrufen) ist von konto.html auf admin.html („Lernende“) umgezogen, direkt unter der Überschrift und vor „Kinder“. Code steht jetzt in `js/admin/lernende.js` (`loadInvites`, Link erzeugen, Kopieren); Einzelkonten sehen ihn weiterhin nicht. Auf konto.html bleiben Familienname und Konto-Code.

**Unregelmäßige Verben (F06, Version 0.110.0).** Ein Verb ist ein normales Wort im Set mit zwei zusätzlichen Spalten `vocab.past` und `vocab.participle` (`migration-verben.sql`; beide oder keine, höchstens 60 Zeichen, Alternativen mit „ / “, z. B. „got – got / gotten“). Festlegung: keine eigene Tabelle, damit Stufen, Punkte, Sync, Units, Import und Lernpfad unverändert gelten (Grundlage für F18 und F102). Erkennen-Karte: Grundform und Deutsch stehen da, aus vier Paaren („went – gone“) das richtige wählen; falsche Paare sind regelmäßig gebildet (goed), vertauscht, halb richtig oder von einem anderen Verb (`verbChoices`). Schreiben-Karte: zwei Felder, beide Formen tippen; richtig nur, wenn beide stimmen, „fast richtig“ bei Tippfehlern ohne falsche Form (`verbJudge`). Wörterliste zeigt die Formen. Verwaltung: Spalte und Feld „Verb: Past – Participle“ (`went – gone`), Import mit `past`/`participle` (fehlen sie, bleiben vorhandene Formen; beide leer löscht sie). Ohne die Migration läuft alles wie vorher (42703). Startliste: `docs/unregelmaessige-verben-entwurf.json` (63 Verben, von Claude geschrieben, von Stefan noch gegenzulesen). Hör-Diktat und Satz-Puzzle behandeln Verben wie normale Wörter (Diktat: Grundform). Tests: `tests/verben.test.js`, `tests/check.test.js`, `supabase/tests/verben.sql`.

**Grammatik-Lückentexte und Plurale (F18, Version 0.111.0).** Gleiche Grundidee wie bei F06: ein Lückensatz ist ein normales Wort im Set, nur mit der neuen Spalte `vocab.cloze` (`migration-luecken.sql`; Satz mit der Lücke `___`, höchstens 200 Zeichen). `en` = Lösung (Alternativen mit „ / “), `de` = Übersetzung des Satzes, `hint` = Hinweis, der nach einer falschen Antwort erscheint. Unregelmäßige Plurale sind dieselbe Form („one mouse, two ___“ → mice). Erkennen-Karte: Satz mit Lücke, aus vier Lösungen die richtige wählen (die falschen kommen aus anderen Lückensätzen, bevorzugt derselben Unit; nie eine, die auch richtig wäre). Schreiben-Karte: Lösung tippen, gleiche „fast richtig“-Logik wie sonst. Nach der Antwort steht der ganze Satz da (ein Klammerhinweis wie „(go)“ fällt weg) und kann angehört werden; die Lösung wird vorher nie vorgelesen. Hör-Diktat, Paare finden und Tempo überspringen Lückensätze (auch im Lernpfad), Wörterliste zeigt den Satz. Verwaltung: Spalte und Feld „Lückensatz“, Import mit `cloze` (fehlt es, bleibt der Satz; „“ löscht; ohne `___` Fehlermeldung). Startliste: `docs/grammatik-luecken-entwurf.json` (42 Sätze in 6 Units, von Claude geschrieben, von Stefan noch gegenzulesen). Ohne Migration läuft alles wie vorher. Tests: `tests/luecken.test.js`, `supabase/tests/luecken.sql`.

**Grammatik als Baustein im Lernpfad (F102, Version 0.112.0).** Weil Verben (F06) und Lückensätze (F18) normale Wörter in Units eines Sets sind, kann ein Pfad sie schon als Units aufnehmen. Neu ist der Schritt-Typ `grammatik` (`migration-pfad-grammatik.sql`, Trigger `path_templates_guard` ergänzt): ein Schritt hat `typ: "grammatik"` und optional `erklaerung` (Text, höchstens 600 Zeichen). Auf der Pfad-Karte steht dann der Kasten „Grammatik“ mit der Erklärung; Hör-Diktat und Satz-Puzzle entfallen bei diesem Schritt (Teil entfällt wie sonst, wenn er nicht möglich ist). Lernstand, `path_done` und `learning_paths` ändern sich nicht. Im Pfad-Editor (Eltern wie Betreiber) gibt es je Schritt das Häkchen „Grammatik“ und das Erklärfeld; in der Betreiber-JSON gehen `typ` und `erklaerung`. Festlegung: keine eigenen Grammatik-Einheiten mit Thema und Übungsarten, sondern die bestehenden Übungen (F06/F18) als Baustein; Erklärtexte schreibt, wer den Pfad pflegt. Tests: `tests/pfad-grammatik.test.js`, `supabase/tests/pfad-grammatik.sql`; `tests/lernpfad.test.js` lehnt jetzt andere Typen ab statt „grammatik“.

**Import-Korrekturen (0.112.1).** Lückensätze werden im Import an Unit, Lösung und Satz erkannt (zwei Sätze mit derselben Lösung gehen beide durch, 42 von 42). Die Vorschau nennt übersprungene Einträge (doppelt in der Liste, en oder de fehlt). Die Fehlermeldung endet nicht mehr auf „..“ und nennt past/participle und cloze.

