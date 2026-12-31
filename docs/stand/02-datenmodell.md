# Stand: Datenmodell: Tabellen, Beziehungen, RLS, Funktionen und Trigger

(Teil von `docs/STAND.md`, Übersicht dort.)

## 2. Datenmodell

### Tabellen

**`decks`** – Vokabelsets

| Spalte | Typ | Bemerkung |
|---|---|---|
| `id` | text, **PK** | Slug aus dem Namen beim Anlegen (z. B. `englisch`, `franzoesisch-papa`). Ändert sich beim Umbenennen nicht. |
| `name` | text, not null | Anzeigename des Sets |
| `lang` | text, not null, Default `'en-GB'` | BCP-47-Sprachcode, steuert Vorlesestimme und englische Sonderregeln |
| `lang_name` | text, not null, Default `'Englisch'` | Beschriftung in der App („Was heißt das auf **Französisch**?“) |
| `sort` | integer, Default 0 | Reihenfolge |
| `created_at` | timestamptz | |

Das Schema legt das Set `englisch` (en-GB) fest an.

**`deck_access`** – wer welches Set sieht

| Spalte | Typ | Bemerkung |
|---|---|---|
| `user_id` | uuid → `auth.users(id)` on delete cascade | |
| `deck_id` | text → `decks(id)` on delete cascade, on update cascade | |
| `new_per_day` | smallint, nullable, Default null, check null oder ≥ 0 | Neue Wörter pro Tag für dieses Kind **in diesem Set**; leer (null) = ohne Limit (seit 11.12.2026, vorher Default 10, 0–50) |
| | **PK (`user_id`, `deck_id`)** | |

Beim Ausführen von `schema.sql` bekommt jedes Kind ohne Zuweisung einmalig `englisch`.

**`vocab`** – Vokabeln

| Spalte | Typ | Bemerkung |
|---|---|---|
| `id` | text, **PK** | Stabiler Slug: `"u" + slug(unit) + "-" + slug(en)`, bei Kollision `-2`, `-3` … (global über alle Sets eindeutig). Lernstand hängt an dieser id. |
| `deck` | text, not null, Default `'englisch'` → `decks(id)` on update cascade (kein on delete → Set mit Wörtern lässt sich nicht löschen) | |
| `unit` | text, not null | Freitext, meist eine Zahl |
| `en` | text, not null | **Wort in der Fremdsprache des Sets** (heißt aus historischen Gründen `en`, auch bei Französisch). Alternativen mit ` / `, `;` oder `,` getrennt (Komma nicht in Sätzen, siehe Antwortprüfung). |
| `de` | text, not null | Deutsche Bedeutung |
| `hint` | text, null | Optionaler Hinweis bei mehrdeutigem Deutsch (z. B. „zum Sitzen“ bei „Bank“). Nur beim Abrufen unter dem deutschen Wort sichtbar. |
| `example` | text, null | seit F57 (`migration-beispielsatz.sql`): Beispielsatz in der Fremdsprache, höchstens 200 Zeichen (Check `vocab_example_len`). Sichtbar nach der Antwort, bei neuen Wörtern auch vorher (Erkennen), in der Wortliste |
| `sort` | integer, Default 0 | Buchreihenfolge; global über alle Sets fortlaufend |
| `created_at` | timestamptz | |

Index `vocab_deck_idx` auf `deck`.

**`profiles`** – eine Zeile pro Login

| Spalte | Typ | Bemerkung |
|---|---|---|
| `id` | uuid, **PK** → `auth.users(id)` on delete cascade | |
| `username` | text, not null, **unique** | Teil der E-Mail vor dem @, kleingeschrieben |
| `display_name` | text, not null | Anfangs `initcap(username)`, änderbar durch Admin |
| `role` | text, Default `'kid'`, check in (`kid`, `admin`) | Admin wird per SQL gesetzt |
| `created_at` | timestamptz | |
| `avatar`, `theme`, `title` | text, null, check `^[a-z0-9_]{1,24}$` | seit F31: selbst gewählter Avatar, Farbe und Titel (id aus `UNLOCKS` in `rules.js`), null = nichts gewählt. Das Kind schreibt sie nur über `set_look()` |

**`progress`** – Lernstand pro Kind, Wort und Richtung

| Spalte | Typ | Bemerkung |
|---|---|---|
| `user_id` | uuid → `auth.users(id)` on delete cascade | |
| `word_id` | text → `vocab(id)` **on delete cascade** | Wort löschen = Lernstand weg |
| `direction` | text, not null, check in (`recognize`, `recall`), kein Default | Erkennen bzw. Abrufen. Die App schickt die Richtung immer mit. |
| `box` | smallint, Default 0, check 0–6 | 0 = neu, 1–5 = im Kasten, 6 = gelernt |
| `right_count` | integer, Default 0 | |
| `wrong_count` | integer, Default 0 | zählt auch „fast richtig“ |
| `last_seen` | timestamptz | Zeitpunkt der letzten gewerteten Übung in dieser Richtung |
| `checks` | smallint, not null, Default 0, check ≥ 0 | seit F05 (`migration-langzeit-check.sql`): bestandene Langzeit-Checks seit dem letzten Erreichen von Stufe 6. 0 = nächster Check nach 90 Tagen, ab 1 nach 180 Tagen. Nur beim Abrufen von Bedeutung |
| `updated_at` | timestamptz | vom Client beim Hochladen gesetzt |
| | **PK (`user_id`, `word_id`, `direction`)** | Keine Zeile = Stufe 0 |

Migration (Phase 1): Jede bisherige Zeile wurde `recall` (Stufe und Zähler bleiben), dazu kam eine `recognize`-Zeile mit derselben Stufe, Zählern 0 und demselben `last_seen`.

**`practice_days`** – eine Zeile pro Kind und lokalem Kalendertag

| Spalte | Typ | Bemerkung |
|---|---|---|
| `profile_id` | uuid → `profiles(id)` on delete cascade | (Achtung: verweist auf `profiles`, nicht wie `progress` auf `auth.users`) |
| `datum` | date | Lokales Datum des Geräts |
| `words` | integer ≥ 0 | gewertete Antworten an dem Tag, alle Sets (ohne freies Üben, ohne Wiederholungen; vor Phase 2 inkl. freies Üben) |
| `points` | integer, check **in (0, 50)** | **nur der Tagesbonus** (seit Phase 2). Die Wortpunkte stehen in `deck_days`. Der Constraint verhindert, dass eine alte App-Version Gesamtpunkte hochlädt. |
| `recall_words` | integer ≥ 0, Default 0 | davon beim Schreiben (Abrufen); seit F02, für Weg (a) der Tagesaufgabe. Tage davor haben 0. |
| `qualified` | boolean | Tagesaufgabe geschafft → zählt für die Serie |
| `joker` | boolean, Default false | Tag durch einen Serien-Joker überbrückt (seit F32). Check: Ein Joker-Tag hat `qualified = false` und `points = 0`. |
| `updated_at` | timestamptz | |
| | **PK (`profile_id`, `datum`)** | |

Migration (`migration-tagesaufgabe.sql`): nur die zwei Spalten mit Standardwert; bestehende Tage bleiben unverändert (qualified wird nicht neu berechnet). Eine alte App-Version kann weiter hochladen. Antworten beim freien Üben (für Weg c) werden **nicht** in der Datenbank gespeichert, nur im Gerät.

**`deck_days`** – Punkte pro Kind, Tag und Set (seit Phase 2)

| Spalte | Typ | Bemerkung |
|---|---|---|
| `profile_id` | uuid → `profiles(id)` on delete cascade | |
| `datum` | date | Lokales Datum des Geräts |
| `deck_id` | text → `decks(id)` on delete cascade, on update cascade | Set löschen löscht auch seine Punkte |
| `words` | integer ≥ 0 | gewertete Antworten in diesem Set an dem Tag |
| `points` | integer ≥ 0 | Wortpunkte in diesem Set (ohne Tagesbonus) |
| `updated_at` | timestamptz | |
| | **PK (`profile_id`, `datum`, `deck_id`)** | |

Migration: Die bisherigen Punkte aus `practice_days` wurden dem Set `englisch` gutgeschrieben (Gesamtpunkte minus 50, wenn die Tagesaufgabe geschafft war).

**`badges`** – Abzeichen pro Kind (seit Phase 2)

| Spalte | Typ | Bemerkung |
|---|---|---|
| `profile_id` | uuid → `profiles(id)` on delete cascade | |
| `badge_key` | text | z. B. `streak_7` (gesamt) oder `set_words_50:englisch` (pro Set, mit Set-id) |
| `deck_id` | text, null → `decks(id)` on delete cascade, on update cascade | gesetzt bei Set-Abzeichen |
| `earned_at` | timestamptz, Default now() | |
| | **PK (`profile_id`, `badge_key`)** | Einmal verdient, bleibt das Abzeichen. |

Migration: Serien von 7 / 30 / 100 Tagen wurden aus `practice_days` nachgetragen (`earned_at` = Tag, an dem die Serie die Marke erreichte, 12 Uhr).

**`app_settings`** – genau eine Zeile

| Spalte | Typ | Bemerkung |
|---|---|---|
| `id` | boolean, **PK**, Default true, check (`id`) | erzwingt eine einzige Zeile |
| `ranking_enabled` | boolean, Default false | seit F30 nicht mehr ausgewertet (Spalte bleibt; Ranglisten hängen an Gruppen) |

**`rank_groups`** (F30) – Ranglisten-Gruppen

| Spalte | Typ | Bemerkung |
|---|---|---|
| `id` | uuid, **PK**, Default `gen_random_uuid()` | |
| `name` | text, 1–30 Zeichen (check) | für Mitglieder anderer Familien sichtbar, Freitext |
| `owner_account` | uuid → `accounts(id)` on delete cascade | Eigentümerkonto; nur dessen Eltern (und der Betreiber) ändern die Gruppe |
| `deck_id` | text, null → `decks(id)` on delete set null | mit Set zählen nur dessen Wortpunkte (kein Tagesbonus) |
| `enabled` | boolean, Default true | aus = keine Rangliste |
| `join_code` | text, unique, `^[A-Z0-9]{8}$` | Beitrittscode, nur das Eigentümerkonto sieht ihn; neu erzeugbar |
| `created_at` | timestamptz | |

**`rank_group_members`** (F30): PK (`group_id` → `rank_groups` on delete cascade, `profile_id` → `profiles` on delete cascade), `added_at`. Kinder und Eltern. Beide Tabellen: RLS an, direkt nur für den Betreiber lesbar, nie schreibbar; alle Änderungen laufen über Funktionen (siehe „Neu seit F30“).

**View `progress_overview`** (security_invoker, gilt also mit den Rechten des Aufrufers): pro Kind `user_id, display_name, username, words_mastered (Wörter mit Abrufen auf Stufe 6), words_seen (Wörter mit irgendeinem Lernstand), last_practice (max last_seen)`. **Seit F29 nicht mehr benutzt, mit F14 gelöscht** (`migration-aufraeumen.sql`). Die Verwaltung baut ihre Übersicht aus `profiles` und berechnet „Zuletzt geübt“ selbst aus `progress.last_seen`.

### Beziehungen

```
auth.users 1─1 profiles 1─n practice_days
                 profiles 1─n deck_days n─1 decks
                 profiles 1─n badges   n─(0..1) decks
auth.users 1─n progress n─1 vocab n─1 decks
auth.users 1─n deck_access n─1 decks
```

### Set, Unit, Sprache

**F11 (Version 0.76.0):** Units haben optional einen Namen und eine Reihenfolge: Tabelle `deck_units(deck_id, unit, title, sort)`, `unit` ist weiterhin der Text aus `vocab.unit`. Ohne Zeile gilt die alte Zahlenreihenfolge ohne Namen. Umbenennen der Nummer (`rename_unit`) zieht alle Wörter mit und legt bei bestehender Zielnummer zusammen; Wort-Ids und Lernstände bleiben. Verwaltung: Seite Vokabeln, Bereich „Units benennen, sortieren und umbenennen“ (nur im eigenen Set). Kinder sehen „Unit 3 · Name“ in Wörterliste, Unit-Auswahl und Sternen und die Units in der gewählten Reihenfolge.

**Hinweistext Hör-Diktat und Satz-Puzzle (Version 0.76.1):** Statt „Das ändert deine Stufen nicht“ steht jetzt „Zum Üben: Hier kannst du Punkte sammeln, und Fehler werfen deine Wörter nicht zurück.“ (Startseite und Ergebnisseite), danach die Punktegrenze pro Tag. „Schwierige Wörter“ und „Frei üben“ blieben unverändert.

**F87a (Version 0.77.0): Lernpfad (Rahmen).** Ein Pfad ist eine geordnete Liste von Units aus Sets (`path_templates`, vom Betreiber auf betreiber-sets.html als JSON eingelesen, Beispiel `docs/lernpfad-beispiel.json`). Eltern starten ihn auf „Lernende“ für sich oder ein Kind (Block „Lernpfad“ in der Personenkarte: Pfad, Zieldatum, Tempo, Pause, beenden); `learning_paths` hält ihn, ein offener Pfad pro Person. Starten weist die Sets des Pfads zu (Erwachsene ohne Auswahl bekommen keine Zuweisung, sonst sähen sie nur noch diese Sets). Die App (`js/app/pfad.js`) zeigt die Karte „Dein Pfad“ oben auf „Üben“ mit Knopf „Heute lernen“ (erst Fälliges, dann die neuen Wörter der Tagesportion). Der Pfad steuert nur vorhandene Bausteine: die Unit-Auswahl der Pfad-Sets (Häkchen gesperrt, solange der Pfad läuft) und das Tageslimit für neue Wörter (`newLimit` nimmt das Minimum aus Limit der Eltern und Pfadportion). Regeln in rules.js (`path*`, Tests `tests/lernpfad.test.js`), alle Zahlen als Konstanten `PATH_*`: Unit n+1 öffnet bei 80 % der Wörter mit Erkennen ≥ 2 (`PATH_UNLOCK`); Portion = übrige Wörter ÷ Tage bis zum Datum (3 bis 15) oder nach Tempo (5/10/15); Fehlerquote der aktuellen Unit über 35 % (ab 10 Antworten, **alle bisherigen Antworten, nicht nur 7 Tage**, weil keine Antwort-Historie gespeichert wird) halbiert die Portion; nach über 7 Tagen ohne Üben und mindestens 15 Fälligen keine neuen Wörter; Pause = keine neuen Wörter; ist das Datum nicht zu schaffen, sagt die Karte, bis zu welcher Unit es reicht. **Schnuppern:** `plan_limits.path_units` (Gratis 2, sonst null = alle), `my_path_units()` auch für Kinder; die Grenze stoppt nur den geführten Pfad (weiche Grenze, Starter-Sets bleiben sichtbar). Danach Kaufhinweis: Eltern mit eingeschaltetem Kauf (`my_billing().enabled`) sehen „Tarif ansehen“ (konto.html), ohne Kauf „Der Pfad geht bald weiter.“, Kinder nur „Die nächste Unit schaltet dein Elternteil frei.“ Ohne die Migration (42P01) bleibt alles unsichtbar wie vorher. **F87c (Version 0.78.0): Hör-Diktat und Satz-Puzzle im Lernpfad.** Jede Unit des Pfads hat drei Teile in fester Reihenfolge: Wörter (bis 80 % sicher erkannt), Hör-Diktat, Satz-Puzzle (`pathStage` in rules.js). Erst danach öffnet die nächste Unit. Die Übungen laufen nur mit den eingeführten Wörtern bzw. Sätzen der aktuellen Unit (`start(kind, dir, path)` mit `path.pool`); außerhalb des Pfads bleiben sie freiwillig wie vorher. **Festlegungen:** Ein Teil gilt als erledigt, wenn die Runde zu Ende gespielt ist, unabhängig von richtig oder falsch (Hängenbleiben ausgeschlossen, die Wörter-Schwelle bleibt das Qualitätstor). Ein Teil **entfällt**, wenn er nicht möglich ist: Diktat ohne Sprachausgabe auf dem Gerät oder unter 5 eingeführten Wörtern, Puzzle unter 5 passenden Sätzen (`PUZZLE_MIN_SENTENCES`); ohne die Migration gibt es nur den Wörter-Teil. Die Entscheidung zum Entfallen gilt je Gerät (ein anderes Gerät mit Sprachausgabe zeigt das Diktat dann noch an). Der Stand steht in `path_done(path_id, deck_id, unit, kind, done_at)` (kein Rückschluss aus `progress` möglich, beide Übungen ändern keine Stufen), eigene Warteschlange `u.<uid>.pathq` (wie Abzeichen, zählt im Status „wartet“); ein neuer Pfad beginnt ohne erledigte Teile. Punkte und Tageslimits wie bei den freiwilligen Runden. Karte „Dein Pfad“ zeigt „Jetzt: Unit 2 · Hör-Diktat“ und den Knopf „Hör-Diktat starten“ bzw. „Satz-Puzzle starten“; „Heute lernen“ macht zuerst Fälliges, dann den Übungsteil, dann neue Wörter. Migration `migration-pfad-schritte.sql`, Test `supabase/tests/pfad-schritte.sql`.
**Set-Name in der Pfad-Datei (0.77.3):** Beim Einlesen darf bei „deck“ statt der Set-Id der genaue (eindeutige) Name des Sets stehen; er wird in die Id umgewandelt. **Unit-Auswahl nach dem Pfad (0.77.1):** Bevor der Pfad die Auswahl eines Sets überschreibt, merkt das Gerät die bisherige (`u.<uid>.unitsoff_pre.<Set>`). Steuert der Pfad das Set nicht mehr (beendet, auch auf einem anderen Gerät, oder gelöscht), stellt `applyPath` beim nächsten Start der Startseite die alte Auswahl wieder her. Bei Pause bleibt der Pfad aktiv und steuert die Units weiter, nur neue Wörter gibt es nicht. Hilfe: Abschnitt „Dein Lernpfad“ in „So funktioniert's“.
**Empfehlung statt Obergrenze, freies Lernen daneben (0.78.1):** Die Tagesportion des Pfads ist nur noch eine Empfehlung. Ist sie geschafft, zeigt die Karte „Noch mehr lernen“ und die Runde kommt ohne Pfad-Limit (`start("new", null, {…, max: Infinity})`); Obergrenzen bleiben das Limit der Eltern (`deck_access.new_per_day`, jetzt allein in `newLimit`), die freigegebenen Units und der Vorrat. Mehrarbeit zählt als eingeführt (`introducedToday`), `remaining` sinkt, also fällt die Portion der nächsten Tage (mit Zieldatum) kleiner aus; bei festem Tempo bleibt sie gleich, die Units öffnen früher. Der Pfad überschreibt die Unit-Auswahl nicht mehr: Pfad-Runden nehmen `pathInfo().openOff` (`path.off`, `pathNewPool`), freies Lernen („Wiederholen“, „Neue Wörter“ in der Set-Karte) nimmt die eigene Auswahl, hat Stufen und Punkte wie ohne Pfad und teilt den Lernstand mit dem Pfad (gelernte Wörter zählen für beide, auch für die Empfehlung des Tages). `applyPath()` stellt nur noch eine alte Pfad-Auswahl (bis 0.78.0) wieder her. Für die Tagesaufgabe zählt bei Pfad-Sets die Empfehlung (`pathNewLeft`) als „neue Wörter für heute“, Weg (b) ist also wie vorher mit der Tagesportion erreichbar. Keine Migration, keine Function.
**„Frei üben“ entfernt (Version 0.79.0).** Der Modus (Schreiben ohne Stufen und Punkte) war seit Diktat, Puzzle und schwierigen Wörtern überholt. Weg (c) der Tagesaufgabe zählt jetzt Antworten in den Übungsrunden `hard`, `dictate` und `puzzle` (`isPractice`, lokaler Zähler `freeday` bleibt, damit nichts verloren geht; `countFree`, `FREE_MIN_WORDS`, `freePool()` bleiben, weil Diktat/Puzzle sie nutzen). Entfernt: Block und Knopf in index.html, `start("free")` und der Zweig in `pickRound`, `FREE_ROUND`, Hinweis „Lerne erst neue Wörter“, Ergebnistext. Tagesaufgabe-Hinweis und Hilfe nennen die drei verbleibenden Wege. Gesammelte Tage, Flammen, Punkte und Abzeichen bleiben unberührt (keine Migration, keine Function). Ältere Absätze in diesem Dokument, die „Frei üben“ erwähnen, beschreiben den Stand davor.
**Wörter vorziehen (Version 0.80.0): Ersatzrunde für die Flamme.** Ist nichts fällig, gibt es nichts Neues und bietet das Set weder schwierige Wörter noch Hör-Diktat noch Satz-Puzzle, erscheint in „Üben“ der Block „Wörter vorziehen“ (`aheadOffered` in rules.js; sonst versteckt). Die Runde `ahead` (`AHEAD_ROUND` = 10, `aheadCardsOf`) nimmt die am frühesten fälligen, noch nicht fälligen Karten der gewählten Units (Schreiben, sobald freigeschaltet, sonst Erkennen). **Festlegung:** reine Übungsrunde wie die schwierigen Wörter (`PRACTICE_KINDS`): sie ändert weder Stufen noch Termine (`last_seen` bleibt, die Abstände im Karteikasten werden nicht verfälscht), gibt keine Punkte und keine Abzeichen, zählt nicht für (a)/(b), sondern nur für Weg (c) über den lokalen Zähler `freeday` (10 Antworten). Fehler wiederholen sich am Rundenende wie sonst. Punkte-Farming ist ausgeschlossen: es gibt keine Wortpunkte, der Tagesbonus von 50 gibt es nur einmal am Tag. Keine Migration, keine Function. Tests: `tests/rules.test.js` (vorziehen).
**Eigene Lernpfade der Eltern (Version 0.81.0).** Neue Seite `pfade.html` (Menüpunkt „Lernpfade“, `js/admin/pfade.js`, Editor `js/shared/pfad-editor.js`, den später auch der Betreiber nutzt). `path_templates` bekommt `owner_account` (leer = zentral) und `sort`; Niveau und Ziel sind optional. RLS: lesen zentral für alle, eigene nur die Familie (Eltern und Kinder; der Betreiber sieht fremde private Pfade nicht); schreiben zentral nur Betreiber, eigene nur Eltern des Kontos; einen Pfad starten nur mit einem sichtbaren Pfad (`learning_paths_write`). Trigger `path_templates_guard` prüft die Schritte (Form, keine doppelte Unit, kein Grammatik-Schritt), bei eigenen Pfaden `deck_visible` für jedes Set, Id-Präfix `e` + 4 Zeichen der Konto-Id (`pathOwnPrefix`), höchstens 20 je Konto (`PATH_OWN_MAX`), Eigentümer und Id ändern sich nie. **Festlegungen:** (1) Ein Pfad wird live gelesen: Änderungen wirken sofort auf laufende Pfade, der Lernstand der Wörter bleibt (er hängt an den Wörtern, nicht am Pfad); Schritte hinzufügen, entfernen und umsortieren verschiebt nur, wo der Pfad steht (`pathProgress` zählt die geschafften Units von vorn). Neue Sets bekommen die Personen mit laufendem Pfad gleich zugewiesen (`assignPathDecks`, Kinder immer, Erwachsene nur mit vorhandener Auswahl). (2) Löschen: nicht, solange der Pfad bei irgendjemandem läuft (aktiv oder pausiert), Trigger `path_templates_delete_guard` (Fehler 23001, Text nennt die Zahl der Personen); beendete Pfade verschwinden mit; beim Löschen des ganzen Kontos gilt die Sperre nicht (Kaskade). (3) Set nicht mehr sichtbar (nicht mehr geteilt, Premium abgelaufen, Zuweisung entfernt): die Unit zählt nicht als geschafft, der Pfad wartet dort (`st.hidden`, Karte: „Set nicht freigeschaltet“), die Eltern sehen in der Personenkarte einen Hinweis und den Knopf „Sets des Pfads zuweisen“. Eine sichtbare, aber leere Unit zählt weiter als geschafft. (4) Tarif: die Grenze `path_units` (Gratis 2) gilt für zentrale und eigene Pfade gleich, sonst ließe sie sich mit eigenen Pfaden umgehen. Test: `supabase/tests/eigene-pfade.sql`, `tests/lernpfad.test.js`.

**Zentrale Lernpfade im Betreiber-Bereich (Version 0.82.0).** Neue Seite `betreiber-pfade.html` (Menüpunkt „Lernpfade“, `js/operator/pfade.js`, derselbe Editor `pfad-editor.js` im Modus „zentral“). Liste der zentralen Pfade in der Reihenfolge `sort` (↑ ↓ nummeriert neu durch; diese Reihenfolge sehen auch die Eltern), je Pfad „läuft bei N Personen (M Familien)“ über `path_usage()` (nur Betreiber, `migration-zentrale-pfade.sql`), Bearbeiten, Löschen (zwei Klicks; die Datenbank lehnt es ab, solange der Pfad läuft). Der Editor bietet nur Sets an, die alle sehen können (geteilt, Starter) oder Premium; die Pfad-Datei bleibt als zweiter Weg (zog von betreiber-sets.html hierher). Fremde eigene Pfade der Familien sieht der Betreiber nicht. Die Festlegungen von Version 0.81.0 gelten gleich. Test: `supabase/tests/zentrale-pfade.sql`.

**Lesen, Hören, Schreiben gewichten (Version 0.83.0, F106).** Jeder Pfad hat `path_templates.focus` = `{lesen, hoeren, schreiben}` mit 0 aus, 1 normal, 2 viel (leer = überall normal, also genau wie bisher; Prüfung `pathFocusCheck`, in SQL `path_focus_ok`). **Lesen** = Satz-Puzzle, **Hören** = Hör-Diktat: aus lässt den Teil der Unit weg, viel verlangt eine zweite Runde (`path_done.kind` `dictate2`/`puzzle2`, Stufen `dictate2`/`puzzle2` in `pathStage`). **Schreiben** ändert nur die Wiederholrunden des Pfads (`pathDueVariants`): aus = nur Auswählen, normal = gemischt, viel = zuerst alles Fällige zum Tippen, dann gemischt; die Stufen der Wörter und das freie Lernen bleiben unberührt. Die Wörter selbst bleiben die Grundlage und öffnen die nächste Unit wie bisher (80 % Erkennen). Im Editor (Eltern und Betreiber) drei Auswahlfelder „Schwerpunkte“; die Voreinstellung je Ziel (`PATH_FOCUS_BY_GOAL`, z. B. Reise viel Hören, Schule viel Schreiben) greift, bis jemand von Hand etwas ändert. Laufende Pfade lesen die Gewichtung live. Migration `migration-pfad-gewichtung.sql`; ohne sie laufen Lesen der Pfade und Kinder-App wie vorher (Fehler 42703 wird abgefangen), Speichern der Gewichtung braucht sie. Das Sprechen (KI) ist nicht Teil davon. Test: `tests/lernpfad.test.js`, `supabase/tests/pfad-gewichtung.sql`.

**Aufbauende Lernpfade (Version 0.92.0).** Jeder Pfad kann ein Feld „Danach weiter mit“ haben (`path_templates.next_id`, Editor der Eltern und des Betreibers). Ist der letzte Schritt eines laufenden Pfads geschafft (`pathInfo().finished`, nur mit Wörtern im Set und nicht pausiert), ruft die Kinder-App nach dem Laden vom Server `advance_path(p_path, p_today)` auf (`pathAutoAdvance` in pfad.js, einmal je Pfad und Sitzung, danach alles neu laden). Die Funktion (security definer, nur die Person selbst oder ihre Eltern) beendet den alten Pfad (`finished_at`) und startet den neuen mit **Tempo** und **Zieldatum** des alten; das Datum geht nur mit, solange es nicht vorbei ist (sonst ohne Datum; reicht die Zeit nicht, zeigt die Karte wie bisher die Warnung), und weist die Sets des neuen Pfads zu (Kinder immer, Erwachsene nur mit vorhandener Auswahl). Die geschafften Pfade stehen in `learning_paths.review_templates`: ihre Units bleiben in der Wiederholung der Pfad-Karte und der Pfad-Runden, bekommen aber nie neue Wörter. **Regeln der Datenbank** (Trigger `path_templates_guard`): Folgepfad gleiche Sprache, zentrale Pfade nur auf zentrale, eigene auf zentrale oder Pfade derselben Familie, kein Kreis (`pathNextProblem` in rules.js prüft dasselbe im Editor); wird der Folgepfad gelöscht, wird `next_id` leer. **Grenzen:** Folgepfad für das Konto nicht sichtbar, Sprache anders oder Kreis in den Daten: die App bleibt bei „Geschafft“ und sagt (Kind: „Frag deine Eltern“) warum; Gratis-Tarif (`path_units`): schaltet er weniger Units frei, als der Pfad hat, startet nichts von selbst (`plan_limit`). Ob wirklich alles geschafft ist, meldet die App (der Lernstand liegt auf dem Gerät); die Funktion verhindert nur Fremdzugriff und das Überspringen der Tarif-Grenze. Wer keinen Folgepfad eingetragen hat, merkt nichts. Glückwunsch auf der Karte (`u.<uid>.pathnext`, 3 Tage oder „Okay“). Migration `migration-pfad-ketten.sql` (Manifest, Probe); ohne sie läuft alles wie vorher (Fehler 42703 wird abgefangen). Test: `tests/pfad-ketten.test.js`, `supabase/tests/pfad-ketten.sql`. Italienische Reisepfade: Skript `italienisch-kette.sql` (Projektdateien) oder das Feld im Editor. Seit 0.94.1 startet der Folgepfad direkt nach dem Speichern des letzten Schritts (`pathAdvanceSoon` in pfad.js, am Ende von `flush()`): nur online, nur wenn nichts mehr wartet (`pendingCount()` = 0, Lernstand beim Server) und keine Runde läuft; ein Flag und `pathAdvanceTried` verhindern doppelte Aufrufe. Der Hinweis „sobald du online bist“ bleibt nur ohne Verbindung oder bei wartendem Lernstand (`pathNextHint`). Seit 0.94.2 gibt `show()` die beendete Runde (`S`) frei, sobald die Ergebnisseite verlassen wird („Zurück“), und prüft dann `pathAdvanceSoon()`; `flush()` merkt sich Aufrufe während eines laufenden Speicherns (`flushAgain`) und läuft danach noch einmal.

**„Zu leicht / zu schwer“ im Lernpfad (Version 0.93.0, F122).** Auf der Pfad-Karte (nur bei laufendem, nicht pausiertem Pfad) gibt es den Knopf „Zu leicht oder zu schwer?“. Die Meldung speichert `set_path_feedback(p_path, p_feedback)` (`learning_paths.feedback` 'easy'/'hard', `feedback_at`); Kinder dürfen `learning_paths` nicht schreiben, deshalb die Funktion (die Person selbst oder Eltern des Kontos). **Die App ändert nichts von selbst.** Die Eltern (bei Erwachsenen sie selbst) sehen auf „Lernende“ im Pfad-Block die Meldung (`pathFeedbackBox` in lernende.js) mit Vorschlägen aus `pathAdjustOptions` (rules.js): zuerst weniger bzw. mehr neue Wörter (Tempo eine Stufe, oder bei laufendem Zieldatum das Datum 14 Tage später bzw. früher, weil die Tagesportion dann am Datum hängt), danach der Pfad eine Niveaustufe leichter bzw. höher (`pathLevelStep`: gleiche Sprache, bevorzugt gleiches Ziel und der eingetragene Folgepfad; nur mit Niveau am Pfad). „Übernehmen“ wechselt den Pfad mit Tempo und noch gültigem Zieldatum, die Sets werden zugewiesen, die Units des alten Pfads bleiben in der Wiederholung (`review_templates`, wenn die Ketten-Migration da ist). **Ruhe:** jede Entscheidung, auch „So lassen“, löscht die Meldung und setzt `feedback_handled_at`; danach ist 7 Tage (`PATH_FEEDBACK_DAYS`, in SQL dieselbe Zahl) keine neue Meldung möglich (der Knopf verschwindet, die Funktion lehnt mit `cooldown` ab); bis zur Entscheidung kann nicht doppelt gemeldet werden (`pending`). Migration `migration-pfad-rueckmeldung.sql`; ohne sie fehlt der Knopf (Spalten fehlen, Fehler 42703 wird abgefangen). Test: `tests/pfad-rueckmeldung.test.js`, `supabase/tests/pfad-rueckmeldung.sql`.

**Der Pfad merkt selbst, ob er zu leicht oder zu schwer ist (Version 0.94.0, F123).** Grundlage ist neu `progress.first_ok` (1 = die erste gewertete Antwort auf das Wort in dieser Richtung war richtig, 0 = nicht, leer = unbekannt; `firstOkOf` in rules.js, gesetzt in `record()`, beim Hochladen immer mit). **Es werden nur Antworten ab dieser Version gezählt** (kein Nachtragen alter Zeilen, sonst wären Wörter ohne Fehler überrepräsentiert): bestehende Pfade melden also erst nach neuen Wörtern etwas. Die Regeln (`pathUnitStats`, `pathSignal`): Tippen wiegt doppelt (raten geht nicht). **Zu leicht** = die letzten zwei begonnenen Units (je mindestens 6 begonnene Wörter und Gewicht 8) mit mindestens 90 % sofort richtig. **Zu schwer** = über die letzten zwei Units mindestens Gewicht 12, unter 60 % sofort richtig und mindestens ein Viertel der Wörter zurückgefallen (Erkennen Stufe 1 nach mindestens zwei Fehlern). **Die App ändert den Pfad nie selbst.** Zu schwer meldet sie den Eltern (`report_path_signal` Quelle `auto`, höchstens einmal am Tag und Pfad versucht, gleiche Ruhezeit wie der Knopf aus F122). Zu leicht bietet sie erst einen **Sprungtest** an (`pathJumpPlan`: bis 15 neue Wörter aus den nächsten bis zu 3 zusammenhängenden Units mit je mindestens 3 neuen Wörtern, Erkennen mit „Weiß ich nicht“, Übungsart `jump` ohne Punkte, Stufen, Tagesaufgabe und Wiederholung; bestanden ab 80 %, nur wenn der Tarif nicht begrenzt). Nur ein bestandener Test wird gemeldet (Quelle `test`, mit Ergebnis und getesteten Units); Ablehnen oder Durchfallen = 7 Tage nicht wieder anbieten (auf dem Gerät gemerkt). Die Eltern sehen auf „Lernende“ (`pathFeedbackBox`, Text `pathReportText`) nach einem bestandenen Test zuerst **„Die getesteten Units überspringen“**, dann Tempo bzw. Zieldatum, dann Pfad eine Stufe höher; bei „zu schwer“ wie in F122 erst weniger neue Wörter, dann eine Stufe tiefer. **Übersprungene Units** (`learning_paths.skipped`, nur Eltern schreiben) gelten für den Pfad als geschafft, ihre Wörter bleiben unverändert **neu**: nicht in Pfad-Runden (weder neu noch fällig), aber im freien Lernen und in der Wörterliste da; die Eltern können das Überspringen zurücknehmen. Migration `migration-pfad-anpassung.sql` (nach `migration-pfad-rueckmeldung.sql`); ohne sie läuft alles wie vorher (Fehler 42703 wird abgefangen, `hasFirstOk`). Test: `tests/pfad-anpassung.test.js`, `supabase/tests/pfad-anpassung.sql`.

**Pfad-Vorschlag ohne KI (Version 0.84.0, F107).** Units haben Themen und ein Niveau: `deck_units.topics` (Ids aus `PATH_TOPICS` in rules.js, höchstens 4) und `deck_units.level` (A1 bis B2); eintragen auf vokabeln.html unter „Units benennen, sortieren, umbenennen und einordnen“ (Niveau, Themen als Haken, Knopf „Themen aus dem Namen ableiten“ mit `topicsFromTitle`). Im Pfad-Editor (Eltern und Betreiber) gibt es „Pfad vorschlagen lassen“: Sprache, Umfang (kurz 4, mittel 8, lang 12 Units), dazu Ziel und Niveau von oben. `pathSuggest` (rules.js, rein, getestet) nimmt für jedes Thema des Ziels (`PATH_GOAL_TOPICS`, wichtigstes zuerst) die beste freie Unit mit passendem Niveau und füllt danach mit Units auf, die ein Thema des Ziels haben; sortiert wird nach Set (das Set mit der wichtigsten Unit zuerst), innerhalb eines Sets bleibt dessen Reihenfolge, weil die Units aufeinander aufbauen. Die Sprache im Block ist die der Sets im Editor, sonst die des Pfads, sonst die erste Sprache mit Themen (Sprachen ohne Themen stehen hinten und sind so gekennzeichnet). Die Meldung nennt die **fehlenden Themen** und wie viele **Units ohne Themen oder Niveau** nicht berücksichtigt wurden (Sets ohne Angaben fallen also nicht heimlich weg). Der Vorschlag ersetzt die Units im Editor (bei vorhandenen Units erst nach zweitem Tippen) und wird erst mit „Speichern“ gespeichert. Der Betreiber sieht nur Sets, die alle sehen können. `rename_unit` führt beim Zusammenlegen auch Themen und Niveau nach. Migration `migration-unit-themen.sql`; ohne sie fehlen nur Themen und Niveau (Fehler 42703 wird abgefangen). Für den Pilotpfad „Spanisch für die Reise (A1)“ gibt es `unit-themen.sql` (im Projektordner f87/pilot-spanisch). Test: `tests/lernpfad.test.js`, `supabase/tests/unit-themen.sql`.

**Lücken im Pfad per KI füllen (Version 0.85.0).** Nur für den Betreiber, über die vorhandene Set-Werkstatt (`vokabeln-set`, F70). Im Pfad-Editor auf betreiber-pfade.html zeigt „Pfad vorschlagen lassen“ die fehlenden Themen; „Fehlende Themen mit KI in der Set-Werkstatt vorbereiten“ öffnet betreiber-sets.html mit ausgefülltem Formular (`wsGapPrefill`: Thema, Sprache, Niveau, Zielgruppe, eine Unit je Thema, 10 Wörter je Unit, höchstens 8 Units und 60 Wörter). **Der KI-Aufruf startet nicht von selbst**: Der Betreiber prüft das Formular und drückt „Entwurf erstellen“; gespeichert wird erst nach seiner Prüfung, wie immer als privater Entwurf. Claude bekommt nur Thema, Sprache, Niveau, Zielgruppe, Mengen und die Themen-Ids (`brief`, bereinigt in `wsBrief` und in der Function), keine Namen, keine Lerndaten, keine Daten von Kindern. Jede Unit des Entwurfs trägt ein bis zwei Themen aus der festen Liste (`topics` im Schema, nur Ids der Liste, höchstens 4); beim Speichern gehen Niveau und Themen mit `wsUnitRows` in `deck_units`, damit der nächste Vorschlag die neuen Units findet (der Entwurf muss dafür zum Starter-Set oder für alle freigegeben sein). **Protokoll und Kosten:** Alle Werkstatt-Aufrufe (Entwurf, Ändern, Prüfen) laufen jetzt über `reserveFeature` (`use_feature`, Tokens über `record_ai_tokens`, Erstattung bei Fehlern wie bei Foto und Beispielsätzen): Aufrufe mit fehlenden Themen heißen `path_gaps` („Lernpfad: Lücken füllen“), die übrigen `set_workshop` („Set-Werkstatt“); beides erscheint in der Karte „KI-Kosten“ auf betreiber-system.html. Der Betreiber hat kein Kontingent, Eltern haben die Funktion nicht (serverseitig `is_admin`, dazu `use_feature`). Keine Migration; `functions deploy vokabeln-set` nötig. Test: `tests/werkstatt.test.js`, `supabase/tests/vokabeln-set.test.ts`, `supabase/tests/pfad-luecken.sql`. **Neue Sprachen (0.85.1):** Im Vorschlag-Block des Betreiber-Editors stehen zusätzlich alle Sprachen der Werkstatt (EN, ES, FR, IT) mit dem Zusatz „(noch keine Inhalte)“; gibt es dort noch keine Units, gelten alle Themen des Ziels als fehlend und der Knopf für die Werkstatt erscheint.

**Lücken in Teilen füllen (Version 0.86.0).** Ein echter Pfad braucht rund 20 Wörter je Unit (wie der spanische Pilotpfad), nicht 7 bis 8. Die Vorbelegung aus dem Pfad-Editor plant deshalb 20 Wörter je Unit (`wsGapPlan`, gewünschte Gesamtzahl änderbar, je Unit 10 bis 20). Ein KI-Aufruf bleibt bei höchstens `WS_MAX_WORDS` = 60 Wörtern (ca. 2.700 Antwort-Token, rund 40 bis 60 Sekunden; 160 Wörter in einem Aufruf wären rund 2 Minuten und kämen an die Laufzeitgrenze der Function), darum zerlegt die Werkstatt größere Aufträge in Teile mit je höchstens 3 Units (8 Units = 3 + 3 + 2, 160 Wörter, drei Aufrufe). Vor dem Start zeigt der Hinweis Units, Wörter, Teile und die geschätzte Kostenspanne (`wsPlanText`/`wsCostCents`, Sonnet rund 7 Cent für 160 Wörter, Opus etwa das Doppelte; der echte Wert steht danach in „KI-Kosten“). Der Betreiber löst jeden Teil selbst aus („Teil 2 von 3 erstellen“), prüft ihn und speichert ihn. Alle Teile landen im selben Set: Teil 1 legt das private Set an, Teil 2 und 3 hängen Wörter und Units an (Sortierung und Unit-Reihenfolge schließen an). **Keine Doppelten:** Die Werkstatt schickt Claude die schon gespeicherten Fremdwörter (höchstens 200) und Unit-Namen des Sets (`avoid_words`, `avoid_units`, nur Inhalt des Sets), und die Prüfung lehnt Wörter oder Units, die ein früherer Teil schon hat, als Fehler ab. **Abbruch:** Jeder Teil wird einzeln gespeichert; scheitert das Speichern eines späteren Teils, werden nur dessen Wörter zurückgenommen, die fertigen Teile bleiben. Der Stand des Laufs liegt in `LS` (`ws.gapjob`), nach dem Neuladen geht es beim nächsten Teil weiter, „Lauf beenden“ lässt das Gespeicherte stehen. Function `vokabeln-set` neu deployen (neue Brief-Felder); keine Migration. Tests: `tests/werkstatt.test.js` (F109), `supabase/tests/vokabeln-set.test.ts`.

**Bestehende Units per KI einordnen (Version 0.87.0).** Nur für den Betreiber, nur für eigene Sets. Auf vokabeln.html steht im Bereich „Units benennen, sortieren, umbenennen und einordnen“ (Set gewählt) der Block „Niveau und Themen von Claude vorschlagen lassen“. „Vorschlag holen“ nennt erst Units, Aufrufe und Kosten (Bestätigung durch zweiten Tipp), dann geht je höchstens 12 Units ein Aufruf an `vokabeln-set` (neuer Modus `themen`, `UNIT_TAG_BATCH` = 12). Ohne Haken „auch Units mit Niveau und Themen neu bewerten“ kommen nur Units ohne Niveau oder ohne Themen dran (`unitTagCandidates`). Claude bekommt je Unit Nummer, Namen und bis zu 60 Wörter (nur Fremdwort und Deutsch; größere Units werden gekürzt), dazu Name, Sprache und Niveau des Sets, nichts sonst (`unitTagBrief`, in der Function nochmal bereinigt). Es antwortet je Unit mit Niveau (A1 bis B2) und bis zu 4 Themen aus der festen Liste; die Antwort wird geprüft (`unitTagClean`). **Nichts wird von selbst gespeichert:** Der Vorschlag steht als Liste mit Haken, Niveau-Auswahl und Themen-Haken, der Betreiber ändert, was nicht passt, und drückt „Ausgewählte übernehmen“ (ein `upsert` auf `deck_units`, Name und Reihenfolge bleiben). Protokoll und Kosten: Kennung `unit_tags` („Units einordnen (Themen, Niveau)“) in „KI-Kosten“, kein Kontingent für den Betreiber, Erstattung bei Fehlern. Berechnet (Sonnet): rund 0,9 Cent für 8 Units mit je 20 Wörtern, rund 2,7 Cent für einen vollen Aufruf mit 12 Units à 60 Wörtern (Eingabe ca. 11.500 Token, Antwort unter 600). Keine Migration; `functions deploy vokabeln-set` nötig. Tests: `tests/werkstatt.test.js` (F110), `supabase/tests/vokabeln-set.test.ts`.

- Die **Sprache** ist eine Eigenschaft des **Sets** (`decks.lang`, `decks.lang_name`). Ein Set hat genau eine Fremdsprache; die andere Seite ist immer Deutsch.
- Eine **Unit** ist nur ein Textfeld an der Vokabel. Units existieren implizit dadurch, dass Wörter denselben `unit`-Wert im selben Set haben. Unit „3“ in Set A und Unit „3“ in Set B sind unabhängig voneinander (die App filtert immer zuerst nach Set). Seit F11 kann eine Unit einen Namen und eine Reihenfolge haben (siehe unten); ohne diese wird numerisch sortiert (`parseFloat`), nicht-numerische Units kommen danach alphabetisch.
- Hierarchie also: **Set (Sprache) → Unit (Text) → Vokabel → zwei Richtungen**. Sichtbarkeit wird pro Set und Person gesteuert, nicht pro Unit.

### Zugriffsregeln (RLS) im Klartext

Alle Tabellen haben RLS an. Nicht angemeldete Besucher (`anon`) bekommen auf keine Tabelle, die View oder `ranking(uuid, date)` Rechte. Ein Kind kann seine eigene „Neue pro Tag“-Einstellung lesen (eigene `deck_access`-Zeilen), aber nicht ändern.

| Tabelle | Lesen | Schreiben |
|---|---|---|
| `accounts` (F41) | eigenes Konto; Betreiber alle | nur Betreiber (insert, update), kein delete |
| `decks` (F42) | eigene, benannt geteilte, für alle freigegebene und freigeschaltete Premium-Sets (`can_see_deck`); Kinder zusätzlich nur mit `deck_access`; Betreiber auch Sets mit offenem Antrag | Eltern: eigene Sets (nie `shared`/`premium`/`source`, Trigger `decks_guard`; Antrag nur mit `share_all_parents`); Betreiber entscheidet über Anträge und Premium |
| `deck_access` | eigene Zuweisungen; Eltern die des eigenen Kontos | Eltern für Personen des eigenen Kontos und nur für Sets, die sie sehen |
| `vocab` | nur Wörter aus sichtbaren Sets | Eltern nur im eigenen Set (Premium nur Betreiber) |
| `profiles` | eigenes Profil; Eltern die Personen des eigenen Kontos; Betreiber alle | Spaltenrecht nur `display_name`, und nur Eltern für Personen des eigenen Kontos. Rolle, Konto, Betreiber-Merkmal nur per SQL. Kinder gar nicht. Kein insert/delete per API, Anlage nur über Trigger. |
| `progress` | eigene Zeilen; Eltern die des eigenen Kontos (auch der Betreiber nur dort) | jedes Kind nur eigene Zeilen (insert/update/delete). Admin schreibt hier nicht. (Phase 1 hat daran nichts geändert; die Regeln prüfen nur `user_id`.) |
| `practice_days` | eigene Zeilen; Eltern die des eigenen Kontos | jedes Kind nur eigene Zeilen (insert/update/delete) |
| `deck_days` | eigene Zeilen; Eltern die des eigenen Kontos | jedes Kind nur eigene Zeilen (insert/update/delete) |
| `badges` | eigene Zeilen; Eltern die des eigenen Kontos | jedes Kind nur eigene Zeilen (insert/update/delete) |
| `app_settings` | alle Angemeldeten | nur Betreiber (update) |
| `deck_shares` (F42) | Eigentümer- und Empfängerkonto (nur Eltern) | anlegen nur über `share_deck_with_code()`, löschen Eigentümer oder Empfänger |
| `account_decks` (F42) | eigenes Konto; Betreiber alle | nur Betreiber |

Wichtig: Die Datenbank prüft nur, **wem** eine Zeile gehört, nicht ob die Werte plausibel sind. Ein Kind könnte über die API seine eigenen Stufen und Punkte beliebig setzen (siehe Abschnitt 9).

### Funktionen und Trigger

| Name | Art | Was sie tut |
|---|---|---|
| `my_account()`, `is_parent()`, `is_operator()` | SQL, security definer | seit F41: Konto, Rolle `parent` und Betreiber-Merkmal der angemeldeten Person. |
| `can_manage(p)` | SQL, security definer | seit F41: `is_parent()` und Person `p` gehört zum eigenen Konto (auch für sich selbst). |
| `is_admin()` | SQL, security definer | liefert seit F41 `is_operator()`. Nur noch für die Edge Functions (per RPC); keine Zugriffsregel benutzt sie. |
| `can_see_deck(d)` | SQL, security definer | true, wenn das Set für das eigene Konto sichtbar ist (`deck_visible`: eigenes, benannt geteiltes, für alle freigegebenes, freigeschaltetes Premium) und Elternteil oder Eintrag in `deck_access` (F42). |
| `handle_new_user()` + Trigger `on_auth_user_created` | nach Insert in `auth.users` | legt das Profil an: `username = lower(Teil vor @)`, `display_name = initcap(username)`, Rolle `kid`. |
| `ranking(p_today date default null)` | SQL, security definer, nur für `authenticated` | Liefert für **alle Kinder des eigenen Kontos** (seit F41) `display_name, points (gesamt = deck_days + Tagesboni), week_points (p_today und 6 Tage davor), is_me`, sortiert nach Wochenpunkten, dann Gesamtpunkten, dann Name. `p_today` ist das lokale Datum des Geräts (Fix 15) und wird auf Server-Datum ±1 Tag begrenzt; ohne Angabe gilt das Server-Datum. **Nur wenn `ranking_enabled`**, sonst leere Liste. Seit F31 zusätzlich `avatar` und `title` (ids). Gibt keine anderen Daten heraus. |
| `set_look(p_avatar, p_theme, p_title)` | SQL, security definer, nur für `authenticated` | seit F31: setzt die drei Look-Spalten der **eigenen** Profilzeile (sonst darf ein Kind sein Profil nicht ändern). Ob das Level reicht, prüft nur die App (Punkte stehen im Browser, vgl. F28). |

Benutzerkonten werden von Hand im Supabase-Dashboard angelegt (`<benutzername>@<emailDomain>`, PIN als Passwort, Selbstregistrierung aus, keine E-Mail-Bestätigung). Rolle, Konto und Betreiber-Merkmal per SQL-Update (seit F41, siehe README „Konten und Rollen“).

---

