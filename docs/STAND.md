# Vokabelheft – aktueller Stand

Stand: 5. Dezember 2026, nach **Phase 1** aus `KONZEPT.md` (Lernstand pro Richtung, Multiple Choice, Wiederholung am Rundenende, Hinweisfeld, Fixes 8 und 21) und der **Ergänzung „Richtung bei Heute fällig wählbar“**, sowie nach **Phase 2** (Belohnungen auf drei Ebenen: Punkte pro Set, Level, Abzeichen, neue Sterne und Tagesaufgabe, „Neue pro Tag“ pro Set, Set-Karten, Fixes 15 und 16) und der **Aufteilung der Skripte** in `js/` (ohne Änderung am Verhalten), sowie **F29** (Lern-Sets auch für Admins einstellbar) und dem Paket **F01/F02/F03/F32** (neue Tagesaufgabe mit drei Wegen, Serien-Joker), sowie **F35** (Rundenpunkte und Tagesbonus auf der Ergebnisseite getrennt) und **F21** (Unit-Auswahl für alle Übungen), **F37** (Feinschliff Unit-Auswahl), **F04** (Frei üben nur mit eingeführten Wörtern) und **F38** (kindgerechte Erklärung der Belohnungen „So funktioniert's“), sowie **F14** (Aufräumen: Altlasten-Dateien, veraltete Texte, tote Spalte `profiles.new_per_day`, View `progress_overview`, Abschnitt „Lernende“ in der Verwaltung), sowie **„Kein Standard-Limit für neue Wörter“** (11.12.2026: `deck_access.new_per_day` leer = ohne Limit, keine Obergrenze 50, höchstens 10 neue Wörter pro Runde), sowie **F08** (12.12.2026: eigene Übungsrunde „Meine schwierigen Wörter“), **F22** (Multiple-Choice-Ablenker erkennen Synonyme wie „groß“ / „riesig“) und **F33** (Level-Abzeichen für Level 5, 10 und 20), sowie **F31** (Level schaltet Avatare, Farben und Titel frei, Auswahl im Reiter „Ich“ unter „Mein Look“), sowie **F40** (13.12.2026, erster Teil von F39: Testumgebung, `config.js` schaltet zwischen echter Datenbank und eigenem Test-Supabase-Projekt um), sowie **F50** (13.12.2026: Rangliste als auffälliger Block ganz oben im Reiter „Ich“, mit eigenem Platz und Abstand nach oben), sowie **F65** (13.12.2026: beim Schreiben reicht eine von mehreren Lösungen, auch bei Trennung mit Komma oder Semikolon), sowie **F30** (19.12.2026: Ranglisten-Gruppen), sowie **F05** (14.12.2026: Langzeit-Check gelernter Wörter nach 90 bzw. 180 Tagen, Spalte `progress.checks`), sowie **F75** (21.12.2026: leere Startseite ohne Sets zeigt Eltern den Knopf „Zur Verwaltung“, Kindern einen Hinweis; Knopf in „Ich“ grün und zuerst; auch für Eltern ohne Vokabeln, z. B. leeres Set, mit Abmelden-Knopf), sowie **Fix Service Worker** (21.12.2026: `sw.js` holt Dateien mit `cache: "no-cache"` und beim Installieren mit `cache: "reload"`, damit der 10-Minuten-Cache von GitHub Pages keine alten Skripte ausliefert), sowie **F57** (16.12.2026: Beispielsatz pro Wort, Spalte `vocab.example`, Funktion `vokabeln-saetze`).
Vorher: Branch `main`, letzter Merge „bypass of 1.000 rows“ (PR #8).
Grundlage ist der tatsächliche Code (`index.html`, `admin.html`, die Skripte unter `js/`, `sw.js`, Edge Function) und alle SQL-Dateien, nicht nur README und Kommentare.
Das Dokument ist für jemanden gedacht, der den Code nicht vor sich hat und konzeptionell weiterarbeiten soll.

Begriffe, die im Text immer gleich verwendet werden:

| Begriff | Bedeutung |
|---|---|
| **Set** | Ein Vokabelset (Tabelle `decks`), z. B. „Englisch“. Hat genau eine Fremdsprache. |
| **Unit** | Ein Freitext-Feld an jeder Vokabel (`vocab.unit`), z. B. `"3"`. Es gibt keine eigene Unit-Tabelle. |
| **Stufe** | Fach im Karteikasten (`progress.box`), 0 bis 6, **pro Wort und Richtung**. |
| **Richtung** | **Erkennen** (`recognize`: Fremdsprache → Deutsch, Multiple Choice) oder **Abrufen** (`recall`: Deutsch → Fremdsprache, Tippen; in der App „schreiben“). |
| **Karte** | Ein Wort in einer Richtung. Fälligkeit und Runden arbeiten mit Karten. |
| **Kind** | Profil mit Rolle `kid`. |
| **Admin** | Profil mit Rolle `admin` (die Eltern). |

---

## 1. Architektur

### Bausteine

```
 iPad / Browser (PWA)                      Supabase (Region Irland)                    Anthropic
 ┌───────────────────────────┐   HTTPS    ┌──────────────────────────────┐   HTTPS   ┌─────────────┐
 │ index.html + js/app/      │──────────▶│ Auth (E-Mail + Passwort/PIN)  │           │ Claude-API  │
 │ admin.html + js/admin/    │           │ PostgREST: Tabellen, View, RPC│           │             │
 │ sw.js       (Offline)     │           │ Postgres mit RLS              │           │             │
 │ localStorage (Cache+Queue)│──────────▶│ Edge Function „vokabeln-foto“ │─────────▶│             │
 └───────────────────────────┘           └──────────────────────────────┘           └─────────────┘
          ▲
          │ statische Dateien
   GitHub Pages (eigene Domain über CNAME)
```

- **Hosting:** GitHub Pages, Branch `main`, Root-Verzeichnis. Eigene Domain über die Datei `CNAME`. Kein Build-Schritt, kein Paketmanager, kein Framework. Deploy = Push.
- **Backend:** Supabase (Postgres + Auth + Edge Functions). Der Browser spricht nur mit Supabase. Es gibt keine weiteren Drittanbieter-Anfragen aus dem Browser (keine CDNs, Fonts, Analytics).
- **KI:** Nur die Edge Function `vokabeln-foto` ruft serverseitig die Claude-API auf (Modell `claude-sonnet-5-6 (einstellbar)`). Der API-Schlüssel liegt als Supabase-Secret, nie im Repository.

### Dateien

| Datei | Aufgabe |
|---|---|
| `index.html` | Kinder-App (nur Markup): Login, Üben (Erkennen per Multiple Choice, Abrufen per Tippen), Startseite mit Level und Set-Karten, Wortliste, Profil mit Abzeichen und Rangliste. Lädt die Skripte aus `js/shared/` und `js/app/`. |
| `admin.html` | Verwaltung: Sets anlegen/umbenennen/löschen, Kinder-Übersicht (Stufenbalken pro Richtung, Serie/Level/Punkte/Abzeichen, pro Set: Zuweisung, Fortschritt, Sterne, Punkte, „Neue pro Tag“), Ranglisten (Gruppen mit Gruppen-Code, F30), Import (JSON und Foto), Wörtertabelle mit Hinweisfeld. |
| `config.js` | Seit F40 zwei Umgebungen in `window.VOKABELHEFT_ENVS`: `live` (echte Datenbank) und `test` (eigenes Supabase-Projekt für Entwicklung, leer = nicht eingerichtet). `vhPickEnv()` wählt: `?env=test` / `?env=live` in der Adresse (gemerkt in `vh.env`), sonst gemerkte Wahl, sonst `localhost`/`127.0.0.1` → test, alles andere → live; test nur, wenn eingetragen. Ergebnis in `window.VOKABELHEFT_CONFIG` (`env`, `testMissing`, `local`, Adresse, öffentlicher Schlüssel, `storagePrefix`, `emailDomain`). Die Schlüssel sind absichtlich öffentlich; Schutz kommt aus RLS. |
| `style.css` | Gemeinsames Aussehen beider Seiten. |
| `js/shared/store.js` | Beide Seiten: Supabase-Client, localStorage-Helfer, HTML-Escaping, seitenweises Laden (`fetchAll`). |
| `js/shared/dates.js` | Datumshilfen nach lokalem Kalender. |
| `js/shared/rules.js` | **Eine Quelle für alle Regeln** (App und Verwaltung): Intervalle, Rundengrößen, Punkte, Level, Sterne, Serie, Abzeichen-Bedingungen, Ranglisten-Plätze (`rankingInfo`, seit F50). Ohne DOM und ohne App-Zustand. |
| `js/app/synonyms.js` | Seit F22: Liste deutscher Synonymgruppen (`SYNONYMS`) für die Multiple-Choice-Ablenker. Nur Daten. |
| `js/app/check.js` | Antwortprüfung (`norm`, `answerParts`, `judge`), Bedeutungsvergleich (`meanings`, `senses`) und Auswahl der Ablenker (`pickDistractors`) für Multiple Choice. Ohne DOM. |
| `js/app/model.js` | App-Zustand, Lernstand pro Richtung, Fälligkeit, Neu-Limits, Sets und Units. |
| `js/app/rewards.js` | Belohnungszustand (Tage, Set-Tage, Abzeichen), Serie, Punkte, Sterne, Abzeichen vergeben, Tagesaufgabe. |
| `js/app/sync.js` | Laden vom Server, lokales Speichern, Warteschlangen, Hochladen, Umrechnung alter Stände. |
| `js/app/views.js` | Bildschirme: Startseite, Belohnungsanzeige, Animation, Abzeichen, Rangliste, Wortliste, Profil. |
| `js/app/session.js` | Übungsrunden: Rundenaufbau, Karten, Bewertung, Wiederholung, Ergebnis, Aussprache. |
| `js/app/main.js` | Anmelden, Abmelden, Laden, Start. Wird zuletzt geladen. |
| `js/admin/main.js` | Programm der Verwaltung. |

**Aufbau der Skripte (seit Dezember 2026):** Klassische Skriptdateien (keine ES-Module, kein Build-Schritt). Alle Dateien einer Seite teilen sich eine gemeinsame oberste Ebene; so teilen sie den veränderlichen Zustand (`user`, `progress`, `S` …). Deshalb gilt: Die Reihenfolge der `<script>`-Tags ist wichtig, und ein Name auf oberster Ebene darf pro Seite nur einmal vorkommen. `rules.js` und `check.js` (mit `synonyms.js`) lassen sich ohne Browser in Node laden und testen. |
| `sw.js` | Service Worker: erst Netz, sonst Cache, nur für eigene Dateien (gleicher Origin, GET). Supabase-Anfragen werden nicht angefasst. Cache-Name `vokabelheft-db-v<APP_VERSION>` (Format Major.Minor.Bugfix, z. B. `v0.50.0`). Die Liste `APP` enthält alle Dateien unter `js/`; jede neue Datei muss dort eingetragen werden. |
| `manifest.webmanifest`, `icon-*.png` | PWA-Installation („Zum Home-Bildschirm“). |
| `lib/supabase.js` | Supabase-JS-Client v2.117.3, lokal abgelegt (minifiziert). |
| `supabase/schema.sql` | Komplettes Schema inkl. RLS, Trigger, Belohnungstabellen. Idempotent. Endet mit dem Aufräum-Block aus `migration-aufraeumen.sql`. |
| `supabase/seed.sql` | 131 Englisch-Vokabeln Unit 1–6. Wiederholbar (Upsert). |
| `supabase/migration-karteikasten.sql` | Einmalig: Stufen 0–6 erlauben, Spalte `profiles.new_per_day` (seit F14 wieder gelöscht). |
| `supabase/migration-belohnungen.sql` | Einmalig: `practice_days`, `app_settings`. Die frühere `ranking()` daraus wurde in Phase 2 entfernt (sonst entstünde beim erneuten Ausführen eine zweite, mehrdeutige Version). |
| `supabase/migration-ebenen.sql` | Einmalig (Phase 2): `deck_access.new_per_day`, Tabellen `deck_days` und `badges` mit RLS, Aufteilung der bisherigen Punkte, Nachtragen der Serien-Abzeichen, neue `ranking(p_today)`. Übernimmt den alten Wert aus `profiles.new_per_day` nur, solange es die Spalte gibt (seit F14). Derselbe Block steht auch in `schema.sql`. |
| `supabase/migration-neue-pro-tag.sql` | Einmalig: `deck_access.new_per_day` darf leer sein (= ohne Limit), Default leer, keine Obergrenze 50 mehr. Beim ersten Lauf wird der alte Standard 10 zu „ohne Limit“. Kein RLS. Derselbe Block steht auch in `schema.sql`. |
| `supabase/migration-freischaltungen.sql` | Einmalig (F31): Spalten `profiles.avatar/theme/title`, Funktion `set_look()`, `ranking()` zusätzlich mit `avatar` und `title`. Kein RLS. Derselbe Block steht auch in `schema.sql` (vor dem Aufräum-Block). |
| `supabase/migration-ranglisten-gruppen.sql` | Einmalig (F30): Tabellen `rank_groups`, `rank_group_members`, Gruppenfunktionen, `ranking(p_group, p_today)` ersetzt `ranking(date)`, einmalige Datenübernahme aus `ranking_enabled` (nur beim ersten Lauf), `move_person()` ersetzt. Derselbe Block (ohne Datenübernahme) steht in `schema.sql` vor dem Aufräum-Block. Test: `supabase/tests/ranglisten.sql`. |
| `supabase/migration-aufraeumen.sql` | Einmalig (F14): löscht die View `progress_overview` und die Spalte `profiles.new_per_day`. Ändert keine Daten, die die App benutzt, und kein RLS. Derselbe Block steht am Ende von `schema.sql`. |
| `supabase/migration-richtungen.sql` | Einmalig (Phase 1): Spalte `progress.direction`, neuer Primärschlüssel, Verdopplung des bisherigen Lernstands, `box` Default 0, `vocab.hint`, angepasste View (die View ist seit F14 gelöscht). Derselbe Block steht auch in `schema.sql`. |
| `supabase/functions/vokabeln-foto/index.ts` | Edge Function (Deno): Foto → Vokabelliste über Claude. |
| `README.md` | Einrichtungsanleitung für die Eltern (Deutsch). |
| `CLAUDE.md` | Hinweise für KI-Assistenten, die am Code arbeiten. |
| `docs/STAND.md`, `docs/KONZEPT.md` | Dieses Dokument und das Konzept für die Phasen 1–3. |

### Datenflüsse

| Was | Von → nach | Wann |
|---|---|---|
| Login (Benutzername + `@<emailDomain>`, PIN als Passwort) | Browser → Supabase Auth | beim Anmelden |
| Profil, Sets, Vokabeln, eigener Lernstand, eigene Übungstage | Supabase → Browser → localStorage | beim Start, beim Zurückkehren in die App und wenn wieder Internet da ist (den Knopf „Neue Vokabeln laden“ gibt es seit 0.61.0 nicht mehr) |
| Ergebnis jeder Antwort (Richtung, Stufe, Zähler, Zeitpunkt) | Browser → localStorage-Warteschlange → Supabase `progress` (Upsert) | 1,5 s nach der Antwort, beim Verlassen der App, bei „online“ |
| Tageswerte (gewertete Antworten, Tagesbonus, Tagesaufgabe) | Browser → Warteschlange → Supabase `practice_days` | wie oben |
| Punkte pro Set und Tag | Browser → Warteschlange → Supabase `deck_days` | wie oben |
| Abzeichen | Browser → Warteschlange → Supabase `badges` (nur neue, vorhandene bleiben unverändert) | wenn verdient |
| Rangliste | Browser holt mit `my_rank_groups()` die eigenen Gruppen, dann mit lokalem Datum `ranking(p_group, p_today)` → Browser | beim Öffnen von „Ich“ und beim Wechsel der Gruppe |
| Foto einer Vokabelseite | Browser (verkleinert auf max. 2000 px JPEG) → Edge Function → Claude-API → zurück als JSON | nur Admin, auf Knopfdruck. Nichts wird gespeichert. |
| Vokabel-Änderungen, Set-Zuweisungen, Einstellungen | admin.html → Supabase | sofort beim Ändern eines Felds |

---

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

## 3. Funktionen aus Kindersicht

### Bildschirme

| Bildschirm | Inhalt |
|---|---|
| **Anmelden** | Benutzername + PIN. Ohne Internet: Hinweis „Zum Anmelden brauchst du Internet“. Login bleibt danach gespeichert. |
| **Laden** | „Lade deine Vokabeln …“. Hat das Kind kein Set: „Dir ist noch kein Vokabelset zugewiesen. Frag deine Eltern.“ mit Abmelde-Knopf. |
| **Welche Sets?** | Kinder sehen die ihnen zugewiesenen Sets (RLS). **Admins (seit F29):** Haben sie in der Verwaltung mindestens ein Set angehakt, sehen sie in der Lern-App **nur diese** Sets (Set-Karten, Fälligkeit, Tagesaufgabe, Abzeichen-Gruppen, Wörter-Reiter); ohne Häkchen wie bisher alle Sets. Gefiltert wird im Browser (`keepVisibleDecks()` nach dem Laden und beim Start aus dem Gerätespeicher); RLS ist unverändert. Ist das zuletzt gewählte Set nicht mehr sichtbar, wechselt die App auf das erste sichtbare. Lernstand, Punkte und Abzeichen ausgeblendeter Sets bleiben erhalten; ihre Punkte zählen weiter für Gesamtpunkte und Level. |
| **Üben** (Startseite, Reiter „Üben“) | Oben: Flamme mit Serie, **Level** mit Balken bis zum nächsten Level („1.190 Punkte · noch 310 bis Level 4“), Tagesaufgabe mit Fortschritt. Flamme, Schild und Level sind antippbar und öffnen „So funktioniert's“ beim passenden Abschnitt (seit F38). Darunter **eine Karte pro Set** (immer, auch bei nur einem Set): Name, „N fällig im Set“ (seit F37), Fortschrittsbalken „x von y Wörtern sicher“, Punkte gesamt und diese Woche, Sterne x / y. Tippen wählt das Set (grün umrandet). Die Set-Karten zählen immer **alle** Units (Überblick). Direkt darunter der Bereich **„Welche Units übst du?“** (seit F21): Checkboxen pro Unit mit Wortzahl und Sternen, dazu „Alle Units“; einklappbar; der Zustand wird pro Person im Gerät gemerkt (`unitsopen`, seit F37), ohne gespeicherten Wert ist er ab 600 px Breite offen, sonst eingeklappt, eingeklappt mit Zusammenfassung („Alle Units · N Wörter“, „Units 3, 4, 5 · N Wörter“, „Unit 3 · …“, ab 6 Units „N Units · …“). Die Auswahl gilt für **alle Übungen**; alles unterhalb bezieht sich nur auf die gewählten Units. Sind alle Units abgewählt: Warnung „Wähle mindestens eine Unit.“, alle Übungsknöpfe ausgegraut. Darunter die Zahlen: heute fällig (Wörter mit mindestens einer fälligen Richtung) / im Kasten / gelernt / noch neu, jeweils **in den gewählten Units**, mit dem Präfix „In deiner Auswahl:“. Sind alle Units gewählt, stimmen die Zahlen mit der Set-Karte überein, dann entfällt das Präfix (seit F37). Bereich **„Heute fällig“ mit drei Knöpfen**: „Schreiben: N fällig“ (Deutsch → Fremdsprache), „Erkennen: N fällig“ (Fremdsprache → Deutsch), „Gemischt: N fällig“ (beide Richtungen). Leere Varianten sind ausgegraut („nichts fällig“), die zuletzt gewählte ist grün hervorgehoben (Standard: Gemischt). Die Zahlen zählen nur gewählte Units. Liegt in abgewählten Units etwas Fälliges, steht darunter der antippbare Hinweis „+ N fällig in anderen Units“ (wählt alle Units an). Darunter „Neue Wörter lernen“, „Frei üben“ und **„Meine schwierigen Wörter“** (seit F08: Knopf „Schwierige Wörter üben“ mit Zeile „N Wörter mit Fehlern …“; ohne solche Wörter ausgegraut mit „Noch keine schwierigen Wörter …“). Einmaliger Hinweis zur Übernahme von Lernstand aus der alten Version. Den Umschalter Schreiben/Karteikarten gibt es nicht mehr. |
| **Übungsrunde** | „Beenden“, Zähler („Wiederholen · 3 von 20“, bei Wiederholungen „Nochmal · …“), Fortschrittsbalken, Karte, dann je nach Richtung vier Antwortknöpfe oder ein Eingabefeld. |
| **Ergebnis** | „x / n“ (nur Erstversuche), Lob abhängig von der Quote (100 %, ≥ 70 %, ≥ 40 %, darunter), Belohnungen dieser Runde als Plaketten: „+N Punkte“ = **nur die Wortpunkte dieser Runde** (genau der Zuwachs in `deck_days`, ohne Bonus; entfällt bei 0, z. B. beim freien Üben), „Tagesaufgabe geschafft! +50 Bonus“ als eigene Plakette nur in der Runde, in der sie geschafft wurde, dazu Serie, neues Level (ggf. „+1 Joker“), neue Sterne, neue Abzeichen. Eine Summe aus beidem wird nicht angezeigt. Berechnung: `roundSummary()` in `js/shared/rules.js` (seit F35); Liste der beim ersten Versuch nicht richtigen Wörter, „Noch eine Runde“ / „Weiter wiederholen (N)“ / „Noch mehr neue Wörter“ (nur wenn noch etwas da ist), „Zurück“. |
| **Wörter** (Reiter) | Alle Wörter des aktuellen Sets, gruppiert nach Unit, mit Sternen pro Unit, Hinweis in Klammern hinter dem Deutschen und **zwei Punktreihen** pro Wort: oben Erkennen, unten Schreiben (je 6 Punkte = Stufe; Tooltip „erkennen: Stufe n, heute fällig“ usw.). Filter nach Unit. |
| **Ich** (Reiter) | Anzeigename, Benutzername. Direkt darunter, wenn eingeschaltet, die **Rangliste** als eigener hervorgehobener Block (seit F50): Überschrift „🏆 Rangliste“ mit „Punkte der letzten 7 Tage“, groß der eigene Platz („Platz 2 von 5“) und darunter der Abstand nach oben („Noch 36 Punkte bis Platz 1!“; auf Platz 1 „Du bist ganz vorne! Super!“ bzw. bei Gleichstand „Du teilst dir Platz 1 …“; allein „Noch übt hier nur du.“). Die Liste zeigt pro Zeile Platz (🥇🥈🥉 für 1–3, sonst „4.“), Avatar, Name, Titel und Wochenpunkte; gleiche Wochenpunkte = gleicher Platz; die eigene Zeile ist umrandet. Ohne eigene Zeile (z. B. Admin) fehlt die Platz-Zeile. Danach Speicherstatus, „Neue Vokabeln laden“, „Verwaltung“ (nur Admin), „Abmelden“, „Mein Look“. Bereich **Abzeichen**: „Für alles zusammen“ und je Set eine Gruppe; verdiente Abzeichen farbig mit Datum („seit 5.12.2026“), offene grau mit Beschreibung, was dafür nötig ist. Ganz unten der Abschnitt **„So funktioniert's“** mit allen Erklärungen (seit F38). |
| **So funktioniert's** (Overlay, seit F38) | Fenster über der Startseite mit „Schließen“ oben und „Alles klar!“ unten; nur der Inhalt scrollt. Acht Abschnitte mit Symbol und 2–4 kurzen Sätzen in Du-Form: Was heißt „fällig“? (Karteikasten, Pausen 1/3/7/14/30 Tage, Erkennen und Schreiben getrennt, Langzeit-Check nach 90/180 Tagen), Meine schwierigen Wörter (seit F08), Flamme und Serie, Tagesaufgabe (drei Wege, +50 Bonus), Schilde (Joker), Level und Punkte (mit Tabelle der Schwellen für Level 2–6), Sterne pro Unit, Abzeichen (mit Knopf „Zu meinen Abzeichen“ → Reiter „Ich“). Öffnet sich beim Antippen von Flamme, Schild oder Level-Balken direkt beim passenden Abschnitt (kurz gelb hinterlegt) und **einmalig automatisch** beim ersten Start nach dem Update. Schließt auch per Escape oder Tipp neben das Fenster. |

Oben rechts steht immer eine Statusanzeige: „gespeichert“ oder „N wartet auf Internet“.

### Rundenarten

Die Richtung der Karte bestimmt die Antwortform. Es gibt keinen Modus-Schalter mehr.

| Art | Welche Karten | Wie viele | Reihenfolge | Wirkung |
|---|---|---|---|---|
| **Heute fällig** | fällige Karten des aktuellen Sets **aus den gewählten Units** (seit F21; vorher unabhängig von der Auswahl), je nach gewählter Variante: **Schreiben** = nur Abrufen-Karten, **Erkennen** = nur Erkennen-Karten, **Gemischt** = eine Karte pro Wort; ist ein Wort in beiden Richtungen fällig, kommt **Abrufen** dran. | max. 20 pro Runde (in jeder Variante) | die 20 am längsten überfälligen (bei Gleichstand niedrige Stufe zuerst), dann gemischt | ändert Stufe, gibt Punkte |
| **Neue Wörter lernen** | **Erkennen**-Karten für Wörter mit Erkennen-Stufe 0 aus den gewählten Units, die heute noch nicht dran waren | höchstens `NEW_ROUND` = 10 pro Runde, und nur bis zum Tageslimit des Sets, falls eins eingestellt ist (`deck_access.new_per_day` minus heute in diesem Set schon eingeführte; leer = ohne Limit) | Buchreihenfolge (`sort`) | ändert Stufe, gibt Punkte |
| **Frei üben** | **Abrufen**-Karten (Tippen) für die **schon eingeführten** Wörter der gewählten Units (Erkennen ab Stufe 1, seit F04). Gibt es keine, ist der Knopf ausgegraut mit dem Hinweis „Lerne erst neue Wörter.“ | 10 | gewichteter Zufall, Gewicht `2^(6 − Abrufen-Stufe)` (neu = 64, gelernt = 1) | **ändert nichts** an Stufe/Datum, keine Punkte, keine Wiederholung am Rundenende, zählt **nicht** für die Tagesaufgabe |
| **Meine schwierigen Wörter** (seit F08) | Wörter der gewählten Units mit **mindestens einem Fehler** (`wrong_count` aus Erkennen + Schreiben), die schon eingeführt (Erkennen ≥ 1) und **noch nicht gelernt** (Schreiben < 6) sind. Jede falsche Antwort wirft ein Wort auf Stufe 1 zurück, die Fehlerzahl ist also zugleich, wie oft es zurückgefallen ist. Richtung: **Abrufen**, sobald freigeschaltet (Erkennen ≥ 2), sonst Erkennen (Multiple Choice) | höchstens `HARD_ROUND` = 10 | die schwierigsten zuerst ausgewählt (meiste Fehler, dann höchste Fehlerquote, dann niedrigste Schreib-Stufe; `hardWordsOf`/`hardCardsOf` in rules.js), dann gemischt | **ändert nichts** an Stufe/Datum/Zählern, keine Punkte, keine Abzeichen-Prüfung. Falsche Antworten kommen am Rundenende noch einmal (wie bei gewerteten Runden, nur Übung). Antworten zählen wie freies Üben für Weg (c) der Tagesaufgabe |

### Erkennen: Multiple Choice

- Karte zeigt das Fremdwort („Was heißt das auf Deutsch?“) und sofort „▶ Anhören“.
- Bis zu **4 deutsche Antworten** (Knöpfe, auf dem Handy untereinander, sonst 2 × 2), plus „Weiß ich nicht“ (= falsch). Tastatur: Ziffern 1–4 wählen, Enter = weiter.
- **Ablenker** (`choicesFor`): aus demselben Set, zuerst aus derselben Unit, dann aus anderen Units. Ausgeschlossen werden:
  - das Wort selbst,
  - Wörter, deren deutsche Bedeutungen sich mit denen des Worts oder eines schon gewählten Ablenkers überschneiden. Bedeutungen = deutscher Text getrennt an `,` `;` `/`, ohne Klammerzusätze, Satzzeichen und führenden Artikel (der/die/das/ein/eine …), kleingeschrieben. „die Küche“ und „Küche (Raum)“ gelten also als gleich.
  - **Synonyme (seit F22):** Wörter aus derselben Synonymgruppe in `js/app/synonyms.js` gelten als gleiche Bedeutung, z. B. „groß“ / „riesig“, „Papa“ / „Vater“, „toll“ / „super“. Das gilt für die ganze Bedeutung („auf Wiedersehen“ = „tschüss“) und für einzelne Wörter darin („Inlineskaten ist toll“ = „Inlineskaten ist super“), mit einfachen Endungen (-e, -er, -en, -es, -em, -n, -s: „ein großer Hund“ = „ein riesiger Hund“). Die Liste ist fest im Code (rund 75 Gruppen mit Grundwortschatz), gilt für alle Sets (die Antworten sind immer Deutsch) und lässt sich durch eine neue Zeile erweitern; ein Wort darf nur in einer Gruppe stehen (Test). Im Grundwortschatz von Unit 1–6 trifft das heute „dad – Papa“ / „father – Vater“ und „mum – Mama“ / „mother – Mutter“.
  - Wörter mit gleichem Fremdwort (sonst wären zwei Antworten richtig).
- Hat das Set zu wenige passende Wörter, gibt es entsprechend weniger Optionen.
- Bewertung: richtig oder falsch, kein „fast richtig“. Nach der Antwort wird die richtige Option grün, eine falsch gewählte rot markiert, darunter steht die Lösung.

### Abrufen: Tippen

- Karte zeigt Deutsch („Was heißt das auf Englisch?“) und, falls vorhanden, darunter den **Hinweis** (`vocab.hint`).
- Eingabe, „Prüfen“ oder „Weiß ich nicht“ (= falsch). „▶ Anhören“ erscheint nach der Bewertung.

### Ablauf einer Runde

1. Kind wählt Rundenart (bei „Heute fällig“ zusätzlich die Variante). Die Runde wird einmal zusammengestellt (`pickRound`), als Liste von Karten. „Weiter wiederholen“ auf der Ergebnisseite bleibt bei derselben Variante.
2. Für jede Karte: zeigen → Antwort → Bewertung → sofort lokal speichern und Upload in 1,5 s planen.
3. **Wiederholung am Rundenende** (nur „Heute fällig“ und „Neue Wörter“): Falsch oder fast richtig beantwortete Karten werden hinten an die Runde angehängt, in derselben Richtung. Eine Karte verlässt die Runde, sobald sie richtig ist, spätestens nach **2 Wiederholungen**. Wiederholungen sind nur Übung: keine Stufenänderung, keine Punkte, kein Tageszähler, nicht im Ergebnis „x / n“.
4. Am Ende: Ergebnisseite. Nach jeder gewerteten Runde wird geprüft, ob in **keinem** Set mehr eine Karte fällig ist (→ Tagesaufgabe). Sterne und Level vorher/nachher werden verglichen und Abzeichen geprüft; höchstens eine Animation (Serien-Meilenstein > Level > Abzeichen > Sterne).
5. „Beenden“ bricht ab; bereits beantwortete Karten sind gespeichert.

### Antwortprüfung (nur Abrufen)

Normalisierung (`norm`) von Eingabe und Lösung:
- Kleinschreibung; typografische Apostrophe (’ ‘ ` ´) werden zu `'`.
- Satzzeichen `. ! ? ; : " …` werden zu Leerzeichen; Kommas vereinheitlicht („a,b“ = „a, b“), Komma am Ende entfernt; mehrfache Leerzeichen zusammengefasst.
- **Nur bei Sets mit Sprachcode `en…`:** `color→colour`, `favorite→favourite`, `mom→mum`; Kurzformen werden ausgeschrieben (i'm, you're, we're, they're, it's, what's, here's, that's, she's, he's, don't, isn't, aren't, can't→cannot, let's). „I'm“ und „I am“ sind damit gleich.
- **Nicht** normalisiert: Akzente/Umlaute, Bindestriche, Artikel. Groß/Klein ist egal.

Bewertung (`judge`):
- Leere Eingabe → falsch.
- Mögliche Lösungen (`answerParts`, seit F65): der ganze `en`-Text **und** jede einzelne Lösung, getrennt an ` / `, `;` und `,`. Eine davon reicht: bei „big, large“ ist „big“ allein richtig, „big, large“ auch. **Ausnahme:** Ein Teil, der mit `.` `!` `?` oder `…` endet, gilt als Satz und wird **nicht** am Komma getrennt („Dogs are my friends, but not cats.“ verlangt den ganzen Satz). Vor F65 trennte nur ` / `. **Klammerzusätze sind freiwillig:** Bei „(to) live“ zählen „to live“, „live“ und „(to) live“; Kommas, Semikolons und Schrägstriche in Klammern trennen nicht („mouse (pl. mice, rats)“ bleibt ein Teil).
- Folge für Einträge wie „mouse, mice“ (Einzahl, Mehrzahl): Seit F65 reicht auch „mouse“ oder „mice“ allein. Soll beides verlangt werden, den Eintrag als Satz schreiben oder anders formulieren.
- Dieselbe Trennung gilt beim Multiple Choice für „gleiches Fremdwort“ (`foreignAlts`): Ein Wort mit „large“ wird kein Ablenker für „big, large“.
- Erklärung für Kinder (`helpHtml()`, Abschnitt „Was heißt fällig?“): „Gibt es für ein Wort mehrere Übersetzungen, reicht beim Schreiben eine davon.“
- Exakt gleich (nach Normalisierung) → **richtig**.
- Sonst wird jede Lösung einzeln geprüft (Levenshtein-Distanz):
  - Distanz 1 und Länge **dieser** Lösung ≥ 4 Zeichen → **fast richtig**
  - Distanz 2 und Länge **dieser** Lösung ≥ 12 Zeichen → **fast richtig**
  - (Phase 1: früher zählte die Länge des ganzen `en`-Texts, dadurch wurden bei „grandad / grandfather“ auch für „grandad“ zwei Tippfehler toleriert.)
- Alles andere → **falsch**.

Rückmeldung: „Richtig!“, „Fast! Achte auf die Schreibweise:“ bzw. „Nicht ganz. Richtig ist:“ jeweils mit der Lösung (beim Abrufen der komplette `en`-Text, beim Erkennen das Deutsche).

### Aussprache

- Browser-Sprachsynthese (`speechSynthesis`), keine externen Dienste.
- Sprache = `lang` des Sets; Stimme mit exakt passendem Code, sonst irgendeine mit gleichem Sprachpräfix, sonst Standard. Tempo 0,9.
- Gelesen wird der Text bis zum ersten ` / ` (bei „big, large“ also beides), nie das Deutsche.
- Knopf „▶ Anhören“: beim Erkennen sofort sichtbar, beim Abrufen erst nach der Bewertung (sonst würde er die Lösung verraten).

---

## 4. Wiederholungssystem (Karteikasten)

### Zwei Richtungen

Jedes Wort hat zwei unabhängige Stufen: **Erkennen** und **Abrufen**. Ziel ist Abrufen: **„gelernt“ heißt Abrufen auf Stufe 6.** Erkennen kann ebenfalls 6 erreichen, das ist aber nur Voraussetzung.

| Schritt | Was passiert |
|---|---|
| Neues Wort | startet mit Erkennen (Runde „Neue Wörter“) |
| Erkennen erreicht Stufe 2 | **Abrufen wird freigeschaltet.** Gibt es noch keine Abrufen-Zeile (oder nur eine mit Stufe 0), wird sie mit Stufe 1 und `last_seen = jetzt` angelegt → erstmals fällig am nächsten Tag. Eine vorhandene Abrufen-Zeile (z. B. aus der Migration) behält ihre Stufe. |
| Erkennen fällt wieder unter 2 | Abrufen ist **pausiert** (nicht fällig), bis Erkennen wieder Stufe 2 hat. Die Abrufen-Stufe bleibt erhalten. |

### Stufen und Intervalle (je Richtung gleich)

| Stufe | Bedeutung | wieder fällig nach |
|---|---|---|
| 0 | neu (keine Zeile, oder Zeile mit 0 aus der Zeit vor Phase 1) | – (Erkennen kommt nur über „Neue Wörter“) |
| 1 | im Kasten | 1 Tag |
| 2 | im Kasten | 3 Tagen |
| 3 | im Kasten | 7 Tagen |
| 4 | im Kasten | 14 Tagen |
| 5 | im Kasten | 30 Tagen |
| 6 | gelernt | Abrufen: **Langzeit-Check** nach 90 Tagen, nach bestandenem Check nach 180 Tagen (seit F05). Erkennen: nie wieder |

Konstanten im Code: `INTERVAL_DAYS = {1:1, 2:3, 3:7, 4:14, 5:30}`, `CHECK_DAYS = [90, 180]`, `CHECK_FAIL_BOX = 4`, `LEARNED = 6`, `RECALL_FROM = 2`, `MAX_REPEAT = 2`. Abstand je Stufe: `intervalOf(box, checks)`, Fälligkeit: `dueDayOf(p)` / `rowDue(dir, p, heute)`, Übergänge: `stepOf(dir, p, ergebnis)`, alle in `rules.js` mit Tests.

### Langzeit-Check (seit F05)

Schulvokabeln werden über Jahre gebraucht, deshalb kommt ein gelerntes Wort beim **Abrufen** (Schreiben) zurück:

| Ergebnis beim Check | Abrufen | `checks` | nächster Check |
|---|---|---|---|
| richtig | bleibt 6 (gelernt) | +1 | nach 180 Tagen |
| fast richtig | bleibt 6 (gelernt), Karte kommt am Rundenende noch einmal | bleibt | im selben Abstand wie zuletzt (90 oder 180 Tage) |
| falsch | **→ 4**, Karte kommt am Rundenende noch einmal | → 0 | – (wieder Stufe 4 → 5 → 6, danach erneut 90 Tage) |

- Der Check ist eine normale Abrufen-Karte in „Heute fällig“ (Varianten Schreiben und Gemischt), zählt für die Fällig-Zahlen, die Tagesaufgabe und gibt Punkte wie jede Abrufen-Karte. Oben auf der Karte steht „Langzeit-Check“ statt „Wiederholen“, richtig beantwortet „Richtig! Das sitzt immer noch.“
- Zählen `right_count`/`wrong_count` wie sonst. Die Abdeckungsregel für Erkennen gilt auch hier (Erkennen auf Stufe 6 ist aber nie fällig).
- Falsch beim Check: Das Wort ist nicht mehr gelernt. Sterne (★★★ braucht überall Stufe 6) und „x Wörter sicher“ können sinken, verdiente Abzeichen bleiben.
- Die Wortliste zeigt bei einem fälligen Check im Tooltip „gelernt, Langzeit-Check heute“.
- Ohne Migration (Spalte `checks` fehlt) lädt die App den Lernstand ohne die Spalte und lädt sie nicht hoch (`hasChecks` in `sync.js`, erkannt am Fehlercode 42703). Dann gilt jeder Check als erster (90 Tage).

### Übergänge (nur bei „Heute fällig“ und „Neue Wörter“, nur beim ersten Versuch)

| Ergebnis | Erkennen | Abrufen | `right_count` | `wrong_count` | `last_seen` |
|---|---|---|---|---|---|
| richtig | +1 (max. 6) | +1 (max. 6) | +1 | – | jetzt |
| fast richtig | – (gibt es nicht) | bleibt, Karte kommt am Rundenende noch einmal | – | **+1** | jetzt |
| falsch | → 1, Karte kommt am Rundenende noch einmal | → 1, Karte kommt am Rundenende noch einmal | – | +1 | jetzt |

Neue Wörter: richtig → Erkennen 1, falsch → ebenfalls Erkennen 1. Da Erkennen kein „fast richtig“ kennt, kann kein neues Wort mehr auf Stufe 0 hängen bleiben.

**Schreiben deckt Erkennen mit ab:** Wird eine Abrufen-Karte beim ersten Versuch **richtig** beantwortet und ist Erkennen für dieses Wort heute ebenfalls fällig, steigt Erkennen auch um 1 (max. 6) und bekommt `last_seen = jetzt`. Es gibt dafür keine zusätzlichen Punkte, und `right_count`/`wrong_count` beim Erkennen ändern sich nicht (es wurde keine Erkennen-Karte beantwortet). Fast richtig oder falsch beim Abrufen ändert Erkennen nicht. Das gilt in jeder Variante von „Heute fällig“.

### Fälligkeit

- Rechnet die App selbst, also auch offline.
- Tage werden als **lokale Kalendertage** gezählt (`dayNum` = Tage seit 1970 in lokaler Zeit), damit „morgen“ um Mitternacht beginnt.
- Eine Karte (Wort + Richtung) ist fällig, wenn: Zeile vorhanden **und** Stufe 1–5 (Abrufen: 1–6) **und** `heute ≥ Tag(last_seen) + Intervall(Stufe)`, beim Abrufen zusätzlich **Erkennen ≥ 2**. Fehlt `last_seen`, ist die Karte sofort fällig.
- Stufe 0 ist nie fällig, Stufe 6 nur beim Abrufen als Langzeit-Check (seit F05).
- Die Zahl „heute fällig“ und „Gemischt“ zählen **Wörter** (mindestens eine Richtung fällig), „Schreiben“ und „Erkennen“ die Karten ihrer Richtung. Nach der Migration sind meist beide Richtungen gleichzeitig fällig; „Gemischt“ und „Schreiben“ erledigen dann durch die Abdeckungsregel beide auf einmal.

### Limit für neue Wörter

- `deck_access.new_per_day`, in der Verwaltung **pro Person und Set** einstellbar, seit F29 auch für Admins. **Standard: leer = ohne Limit** (seit 11.12.2026; vorher Default 10, höchstens 50). Eine Zahl ab 0 begrenzt, nach oben gibt es keine Grenze. Admins ohne Zuweisung üben ohne Limit. Regeln: `newLimitOf`, `newLeftOf`, `newRoundSize` in `rules.js`.
- Eine Runde „Neue Wörter“ hat höchstens `NEW_ROUND` = 10 Wörter; danach kann man einfach die nächste Runde starten. Ohne Limit zeigt die Karte „Noch N neue Wörter · 10 pro Runde“, mit Limit wie bisher „Heute noch x von y“.
- Folge für die Tagesaufgabe Weg (b): Ohne Limit sind „neue Wörter verfügbar“, solange es in den gewählten Units noch neue gibt. Weg (b) greift dann erst, wenn alle neuen Wörter eingeführt sind; Weg (a) (10 Antworten) bleibt unverändert.
- Gezählt wird lokal im Gerät (`u.<uid>.newday` = `{day, ids[]}`): jedes Wort, das in einer „Neue Wörter“-Runde beim ersten Versuch beantwortet wurde; für das Limit eines Sets zählen nur dessen Wörter. Am nächsten Kalendertag beginnt die Zählung neu.
- Wörter, die heute schon eingeführt wurden, kommen heute nicht noch einmal in den Neu-Pool.
- Neue Wörter kommen nur aus den **ausgewählten Units** (seit F21 gilt die Auswahl auch für „Heute fällig“). Gespeichert werden seit Phase 1 die **abgewählten** Units; neu importierte Units sind dadurch automatisch ausgewählt (Fix 8).

### Freies Üben

- 10 Abrufen-Karten aus den gewählten Units, nur schon eingeführte Wörter (Erkennen ≥ 1, `freePool()` in model.js, seit F04), Gewicht `2^(6 − Abrufen-Stufe)`.
- Ändert keine Stufe, keinen Zähler, kein Datum. Keine Punkte, keine Wiederholung am Rundenende, zählt nicht für die Tagesaufgabe (seit Phase 2).

---

## 5. Belohnungssystem

Seit Phase 2 auf **drei Ebenen**. Alle Werte sind Konstanten in `js/shared/rules.js`.

| Ebene | Belohnungen |
|---|---|
| **Unit** | Sterne 0–3 |
| **Set** | Punkte (gesamt und diese Woche), Fortschrittsbalken „x von y Wörtern sicher“, Set-Abzeichen |
| **Gesamt** | eine Tagesserie, Level, übergreifende Abzeichen, Rangliste |

### Regeln

| Belohnung | Regel | Konstanten | Wo gespeichert / berechnet | Ebene |
|---|---|---|---|---|
| **Punkte** | Erkennen: richtig +10, falsch 0. Schreiben: richtig +15, fast richtig +7, falsch 0. Nur bei „Heute fällig“ und „Neue Wörter“, nur beim ersten Versuch (nicht bei Wiederholungen am Rundenende, nicht beim freien Üben). Die Abdeckungsregel (Schreiben hebt Erkennen mit an) gibt keine Extrapunkte. | `POINTS = {recognize:{ok:10}, recall:{ok:15, near:7}}` | pro Set und Tag in `deck_days.points` (lokal `deckDays`, dann Upload) | **Set** |
| **Tagesbonus** | +50, sobald die Tagesaufgabe geschafft ist (einmal pro Tag) | `DAY_BONUS = 50` | `practice_days.points` (nur 0 oder 50), `qualified = true` | gesamt |
| **Gesamtpunkte** | Summe aller Set-Punkte + aller Tagesboni | – | berechnet | gesamt |
| **Tagesaufgabe** | einer von drei Wegen, siehe eigener Abschnitt unten (seit F01–F03) | `DAY_MIN_WORDS = 10`, `DAY_MIN_RECALL = 5`, `FREE_MIN_WORDS = 10` | `practice_days.qualified`, `.words`, `.recall_words`; freie Antworten nur im Gerät (`freeday`) | gesamt |
| **Serie (Flamme)** | Anzahl aufeinanderfolgender Tage mit Tagesaufgabe, rückwärts ab heute; ist heute noch nicht geschafft, ab gestern. **Joker-Tage überbrücken, zählen aber nicht mit** (die Serie wächst nur an echten Tagen). Flamme leuchtet, wenn heute geschafft. Eine Serie über alle Sets. | – | `streakFrom()` aus `days` | gesamt |
| **Serien-Joker** | siehe eigener Abschnitt unten (seit F32) | `JOKER_MAX = 3`, `JOKER_START_DATE` | Bestand berechnet, Joker-Tage in `practice_days.joker` | gesamt |
| **Level** | aus den Gesamtpunkten. Level n beginnt bei `250 · (n−1) · n / 2`: Level 2 ab 250, 3 ab 750, 4 ab 1.500, 5 ab 2.500, 6 ab 3.750 … Balken zeigt den Weg zum nächsten Level. | `LEVEL_STEP = 250` | berechnet, nicht gespeichert | gesamt |
| **Sterne pro Unit** | nach der **niedrigsten** Stufe aller Wörter der Unit, es zählt die höchste erfüllte Bedingung: ★★★ Schreiben überall = 6; sonst ★★ Schreiben überall ≥ 3; sonst ★ Erkennen überall ≥ 2; sonst 0. Sterne können sinken (neue Wörter in der Unit, Rückfall auf Stufe 1). | – | live aus `progress` berechnet | **Unit**; Summe „★ x / y“ pro Set auf der Set-Karte |
| **Fortschritt Set** | „x von y Wörtern sicher“ = Wörter mit Schreiben auf Stufe 6 | – | berechnet | **Set** |
| **Abzeichen** | siehe unten. Einmal verdient, bleibt es. | `BADGES`, `SET_BADGES` | `badges` | Set bzw. gesamt |
| **Rangliste** | Anzeigename und Punkte der letzten 7 Tage (nach dem lokalen Datum des Kindes, Fix 15), eigene Person hervorgehoben. Nur in **Gruppen** (seit F30), sonst fehlt der Block. | – | `ranking(p_group, p_today)` aus `deck_days` (+ `practice_days`, nur ohne Set) | pro Gruppe, über deren Mitglieder |

### Abzeichen

| Schlüssel | Name in der App | Bedingung | Ebene |
|---|---|---|---|
| `streak_7` / `streak_30` / `streak_100` | Eine Woche dabei / Ein Monat dabei / 100 Tage! | längste Serie (über alle bekannten Tage; Joker-Tage überbrücken, zählen nicht mit) ≥ 7 / 30 / 100 | gesamt |
| `level_5` / `level_10` / `level_20` | Level 5 / Level 10 / Level 20 (Symbol 🚀) | Level aus den Gesamtpunkten (alle Sets, auch ausgeblendete, plus Tagesboni) ≥ 5 / 10 / 20; Liste `LEVEL_BADGES` in `rules.js` (seit F33) | gesamt |
| `two_languages_3stars` | Zwei Sprachen | in Sets mit zwei verschiedenen Sprachen (erste zwei Buchstaben von `lang`) je mindestens eine Unit mit 3 Sternen | gesamt |
| `words_500` | 500 Wörter sicher | 500 Wörter mit Schreiben = 6 über alle Sets | gesamt |
| `set_first_unit_3stars:<set>` | Erste Unit geschafft | eine Unit des Sets mit 3 Sternen | Set |
| `set_all_units_1star:<set>` | Überall angefangen | alle Units des Sets mit mindestens 1 Stern | Set |
| `set_words_50/100/250:<set>` | 50 / 100 / 250 Wörter sicher | so viele Wörter des Sets mit Schreiben = 6 | Set |
| `set_complete:<set>` | Set komplett | alle Units des Sets mit 3 Sternen | Set |

Geprüft wird nach jedem erfolgreichen Laden vom Server (dadurch werden Abzeichen für schon erreichte Ziele nachträglich vergeben, auch die Level-Abzeichen für schon erreichte Level) und am Ende jeder gewerteten Runde. Steigt man in einer Runde auf Level 5, 10 oder 20, zeigt die Animation das Level (Vorrang), das Abzeichen erscheint als Plakette auf der Ergebnisseite. Wird ein Level über den Tagesbonus beim freien Üben (Weg c) erreicht, kommt das Abzeichen beim nächsten Laden dazu.

### Tagesaufgabe: drei Wege (seit F01, F02, F03)

„Sichtbare Sets“ = die Sets, die die Person in der Lern-App sieht (F29). Regeln: `dayTaskByPractice`, `dayTaskAfterRound`, `nothingLeft`, `dayTaskHint` in `js/shared/rules.js`; die Lage in den Sets liefert `daySituation()` in `js/app/model.js`.

| Weg | Bedingung | Wann geprüft |
|---|---|---|
| **(a) Genug geübt** | ≥ 10 gewertete Antworten an dem Tag (ohne freies Üben, ohne Wiederholungen) **und** davon ≥ 5 beim Schreiben. Die Schreib-Bedingung entfällt, wenn in den **gewählten Units** der sichtbaren Sets (je Set dessen eigene Auswahl) gerade keine Schreiben-Karte fällig ist (seit F37, `recallDueSelected` in `situationOf`). Fälliges Schreiben in abgewählten Units zählt dafür nicht; der Hinweis zeigt dann nur „Antworten x/10“. | nach jeder gewerteten Antwort |
| **(b) Alles erledigt** | eine gewertete Runde endet mit mindestens einer Antwort, danach ist in keinem sichtbaren Set eine Karte fällig **und** in keinem sichtbaren Set sind noch neue Wörter verfügbar (Tageslimit des Sets erreicht oder keine neuen Wörter in den gewählten Units übrig). Ein einzelnes neues Wort reicht also nicht mehr. | am Ende jeder Runde „Heute fällig“ / „Neue Wörter“ |
| **(c) Nichts zu tun** | wie (b) ist nichts fällig und nichts Neues verfügbar; dann zählen 10 beim freien Üben beantwortete Karten an dem Tag. Freies Üben bleibt sonst ohne Punkte und ohne Wirkung auf Stufen. | am Ende jeder Frei-üben-Runde |

Tagesbonus +50, egal über welchen Weg. Neue Wörter werden pro Set mit dessen Tageslimit und **dessen** Unit-Auswahl gezählt.

**Unit-Auswahl und Tagesaufgabe (seit F21):** „Nichts mehr fällig“ (für b und c) prüft **alle** Units der sichtbaren Sets, nicht nur die gewählten; sonst ließe sich (b) durch Abwählen erzwingen. „Keine neuen Wörter verfügbar“ zählt weiter nur die gewählten Units (abgewählte sind oft noch nicht im Unterricht dran). Weg (a) und (c) sind unverändert. Die Lage berechnet `situationOf()` in `rules.js` (mit `dueOther` = fällig in abgewählten Units).

**Anzeige** auf der Startseite: immer der Weg, der gerade am nächsten liegt (`dayTaskHint`). Ist nichts zu tun: „Heute ist nichts fällig: übe 10 Wörter frei, damit deine Serie weiterläuft (x/10)“. Liegt Fälliges in abgewählten Units und wäre (b) der nähere Weg, oder gibt es in den gewählten Units nichts mehr zu üben: „Tagesaufgabe: Noch N fällig in anderen Units. Wähle sie oben an, dann kannst du alles erledigen.“ Sonst (b), wenn weniger Karten bis „alles erledigt“ fehlen als bis (a) („noch N Karten, dann ist für heute alles erledigt“), sonst (a) mit beiden Zählern („Antworten x/10 · Schreiben y/5“; ohne fällige Schreiben-Karte nur „Antworten x/10“).

### Serien-Joker (seit F32)

- **Bestand** wird nicht gespeichert, sondern aus den Daten berechnet (`jokerStock` in `rules.js`, gleich in App und Verwaltung): am Einführungstag `JOKER_START_DATE` 1 Joker; danach Tag für Tag das Level aus den kumulierten Punkten (alle Sets, auch ausgeblendete, plus Tagesboni), +1 Joker pro Levelaufstieg, höchstens 3 (darüber verfällt er), −1 pro Joker-Tag. Vor dem Einführungstag gibt es keine Joker und keine für frühere Levelaufstiege.
- **Verbrauch** (`jokerPlan` in `rules.js`, `useJokers()` in `js/app/rewards.js`): beim Aufbau der Startseite (also beim Start und nach einem Tageswechsel) werden die Tage zwischen dem letzten geschafften oder überbrückten Tag und gestern gesucht. Reicht der Bestand (Stand gestern) für **alle**, wird jeder dieser Tage als Joker-Tag gespeichert (`joker = true`, `qualified = false`, `points = 0`). Reicht er nicht, wird nichts verbraucht und die Serie reißt. Lücken, die vor dem Einführungstag beginnen, werden nie überbrückt.
- Verbraucht wird nur, wenn die Tage in dieser Sitzung frisch vom Server geladen wurden (`rewardsFresh`). So wird kein Tag als Joker-Tag überschrieben, den ein anderes Gerät schon geschafft hat. Offline wird die Prüfung beim nächsten Laden nachgeholt.
- **Anzeige:** 🛡️ mit Zahl neben der Flamme (grau bei 0). Nach einem Verbrauch einmalig die Animation „Ein Joker hat deine Serie gerettet!“ bzw. „2 Joker haben …“. Beim Levelaufstieg in Animation und Plakette zusätzlich „+1 Joker“ oder „Joker-Vorrat voll“. In der Verwaltung steht der Bestand in der Spalte „Gesamt“.

### Erklärung für Kinder: „So funktioniert's“ (seit F38)

Text und Aufbau in `helpHtml()` (`js/app/views.js`), dieselbe Funktion für das Overlay (`openHelp(abschnitt)`, `closeHelp()`) und den Abschnitt im Reiter „Ich“ (`#helpInline`, neu gerendert in `renderProfile()`). **Alle Zahlen kommen aus den Konstanten in `rules.js`**: `MILESTONES`, `LEVEL_BADGES` (Satz im Level-Abschnitt), `DAY_MIN_WORDS`, `DAY_MIN_RECALL`, `FREE_MIN_WORDS`, `DAY_BONUS`, `JOKER_MAX`, `POINTS`, `INTERVAL_DAYS` (Pausen im Fällig-Abschnitt), `CHECK_DAYS` (Langzeit-Check im Fällig-Abschnitt, seit F05), `levelStart()` für die Level-Tabelle (Level 2–6). Die Abschnitte haben `data-sec` = `due`, `streak`, `day`, `joker`, `level`, `stars`, `badges`; Flamme, Schild und Level-Balken sind Knöpfe mit `data-help` und springen zum jeweiligen Abschnitt. `maybeShowHelp()` am Ende von `afterLoad()` (`main.js`) zeigt das Overlay einmal pro Person und Gerät (`helpseen`), aber nur wenn die Startseite sichtbar ist. Der Level-Abschnitt sagt auch, dass Set-Karten nur Wortpunkte ohne Bonus zeigen (vgl. Nr. 74).

### Freischaltungen pro Level (seit F31)

Mit jedem Level wird etwas freigeschaltet, keine Bonuspunkte. Tabelle `UNLOCKS` in `rules.js` (je Eintrag `level`, `kind` = `avatar` | `theme` | `title`, `id`, `name`, bei Avataren `icon`):

| Level | neu |
|---|---|
| 1 | Avatare 🦊 🐱 🐶 🐰, Farbe „Heft“ (Standard) |
| 2 | Farbe „Ozean“, Avatar 🐬 |
| 3 | Titel „Wörterfan“, Avatar 🐼 |
| 4 | Farbe „Beere“, Avatar 🦄 |
| 5 | Titel „Vokabel-Ass“, Avatar 🐯 |
| 6 | Farbe „Sonne“, Avatar 🐙 |
| 7 | Titel „Sprachtalent“, Avatar 🦉 |
| 8 | Farbe „Nacht“, Avatar 🐲 |
| 9 | Avatare 🦁 🚀 |
| 10 | Titel „Vokabelprofi“, Farbe „Gold“ |
| 12 / 15 / 20 | Avatar 👑 / Titel „Wortgenie“ + 🌟 / Titel „Vokabel-Legende“ + 🏆 |

- Titel sind bewusst geschlechtsneutral (statt „Wortsammlerin“).
- **Auswahl** im Reiter „Ich“ unter „Mein Look“ (`renderLook()` in `views.js`): Gesperrtes ist grau mit „🔒 Level N“, darüber steht, was beim nächsten Level kommt (`nextUnlock`). Ohne Auswahl: kein Avatar, Farbe „Heft“, kein Titel (`LOOK_DEFAULT`).
- **Wirkung:** Avatar vor „Hallo …!“, Titel statt der Unterzeile im Kopf, Farbe als `data-theme` am `<html>` (CSS-Variablen in `style.css`, je mit Dunkel-Variante). Avatar und Titel erscheinen auch in der Rangliste.
- **Gültigkeit:** `lookOf(gespeichert, level)` lässt nur Freigeschaltetes zu, sonst Standard; der gespeicherte Wert bleibt (z. B. auf einem neuen Gerät, bevor die Punkte geladen sind). Neu angewendet in `renderRewards()` (`applyLook()` in `rewards.js`).
- **Speichern:** lokal sofort, hochgeladen über `set_look()` in `flush()` (`pushLook()` in `sync.js`); geladen in `refreshRewards()` aus `profiles`. Fehlt die Migration, bleibt die Auswahl nur im Gerät, sonst läuft alles normal.
- **Levelaufstieg:** Plakette „Neu: …“ auf der Ergebnisseite und in der Level-Animation die Zeile „Neu für dich: … Aussuchen unter „Ich“.“ (`newUnlocks`, `unlockText`). Hat die Serien-Animation Vorrang, bleibt nur die Plakette.
- Die Erklärung „So funktioniert's“ nennt die Freischaltungen im Level-Abschnitt; die Level-Tabelle hat eine Zeile „neu“.

### Animationen

Reines CSS, respektieren „Bewegung reduzieren“, verschwinden nach 2,8 s (mit Zusatzzeile, z. B. Freischaltungen: 4,5 s) oder per Tipp. Pro Runde höchstens eine: Serien-Meilenstein (7/30/100) > neues Level > neues Abzeichen > neue Sterne.

### Verwaltung

Zeigt pro Kind Serie, Level, Gesamtpunkte und Zahl der Abzeichen, und pro Set Fortschritt, Sterne und Punkte (gesamt und letzte 7 Tage). Serie, Level und Sterne rechnet sie mit denselben Funktionen wie die App (`js/shared/rules.js`).

---

## 6. Admin-Seite (`admin.html`)

Zugang: eigene Anmeldung mit Benutzername **oder** voller E-Mail und Passwort. Ist das Profil kein Elternteil (`parent`), erscheint „Kein Zugriff“. Seit F41 sieht die Verwaltung nur Personen des eigenen Kontos; Sets, Import und Wörtertabelle erscheinen für Eltern des eigenen Kontos (Betreiber-Funktionen siehe F42), der Abschnitt „Ranglisten“ (F30) für alle Eltern (`is_operator`). Die eigentliche Absicherung macht RLS.

### Funktionen

**Vokabelsets**
- Tabelle aller Sets mit editierbarem Namen, Sprache (`lang_name`), Sprachcode (`lang`) und Wortzahl. Speichern beim Verlassen des Felds.
- Neues Set: Name, Sprache, Sprachcode → id = Slug des Namens (eindeutig gemacht), `sort` = bisheriges Maximum + 1.
- Löschen: nur wenn das Set keine Wörter hat, mit Doppelklick-Bestätigung („Wirklich?“). Zuweisungen werden mitgelöscht.

**Lernende** (Kinder und Erwachsene; bis F14 hieß der Abschnitt „Kinder“)
- Liste aller Profile (`profiles`): oben die Kinder, darunter ein abgesetzter Abschnitt **„Erwachsene“** mit allen Admin-Konten (auch dem eigenen, leicht getönt). Beide Abschnitte nutzen dieselbe Zeilenfunktion (`personRow`) und dieselben Regeln (`js/shared/rules.js`). „Zuletzt geübt“ wird aus dem neuesten `progress.last_seen` berechnet.
- Pro Person: Anzeigename (editierbar), Benutzername, **zwei Stufenbalken** „Erkennen“ und „Schreiben“ (Verteilung der Wörter **der zugewiesenen Sets** auf Stufe 0–6 mit Legende), **Gesamt** (Serie, Level, Punkte inkl. Boni, Zahl der Abzeichen), „Zuletzt geübt“.
- Spalte **Sets**, pro Set: Checkbox (schreibt `deck_access`); bei zugewiesenen Sets darunter „x / y sicher · ★ a / b“, „P Punkte · W in 7 Tagen“ und das Feld **„Neue pro Tag“** (leer mit „∞“ = ohne Limit, sonst eine Zahl ab 0 ohne Obergrenze; schreibt `deck_access.new_per_day`). Neu zugewiesene Sets starten ohne Limit. Bei Admins ohne Häkchen steht dort „Keine Auswahl: übt in der App alle Sets (Neue pro Tag: ohne Limit)“, und die Stufenbalken zählen über alle Sets. Ein Admin-Häkchen wirkt nur in der Lern-App; Set-Verwaltung, Import und Wörtertabelle zeigen in der Verwaltung immer alle Sets.
- „Aktualisieren“ lädt Sets und Kinder neu.
- Kinder anlegen geht **nicht** hier, sondern im Supabase-Dashboard.

**Vokabeln importieren** (siehe Formate unten)
- Auswahl Ziel-Set und optional Unit (gilt für Wörter ohne eigene Unit).
- „Foto auslesen“ (mehrere Fotos möglich) oder JSON ins Textfeld einfügen.
- „Vorschau“ gleicht mit dem Set ab und zeigt pro Zeile einen Status:
  - **neu** – gibt es noch nicht (angehakt)
  - **ändern** – gleiche id oder gleiche Unit + gleiches Fremdwort (ohne Groß/Klein), aber anderer Text oder Hinweis (angehakt, zeigt „vorher“)
  - **gleich** – existiert genau so (keine Checkbox, wird nicht importiert)
  - **schon da** – Fremdwort steht im Set bereits in einer **anderen** Unit (nicht angehakt)
- Doppelte Einträge innerhalb der Liste (gleiche Unit + Fremdwort) werden übersprungen.
- „N importieren“ macht ein Upsert der angehakten Zeilen. Kinder sehen neue Wörter beim nächsten Öffnen.

**Alle Vokabeln**
- Filter nach Set und Unit, Anzahl im Set.
- Unit, Fremdwort, Deutsch und **Hinweis** direkt editierbar (grünes/rotes Aufleuchten). Nur der Hinweis darf leer sein (wird dann entfernt). Die id bleibt dabei gleich, der Lernstand bleibt erhalten.
- Löschen mit Doppelklick; löscht auch den Lernstand aller Kinder zu diesem Wort.
- Einzelnes Wort hinzufügen (Unit, Fremdwort, Deutsch, optional Hinweis) ins gefilterte Set.

### Importformate

Das Feld für die Fremdsprache heißt in jedem Set `en`. Code-Fences (```` ```json ````) um das JSON werden toleriert. Einträge ohne `en` oder `de` werden still übersprungen. Fehlt die Unit sowohl im Eintrag als auch im Unit-Feld, bricht die Vorschau mit Meldung ab.

**a) Einfache Liste** (Unit kommt aus dem Feld „Unit“):
```json
[
  {"en": "kitchen", "de": "Küche"},
  {"en": "grandad / grandfather", "de": "Opa, Großvater"}
]
```

**b) Liste mit Unit pro Wort:**
```json
[
  {"unit": "7", "en": "kitchen", "de": "Küche"},
  {"unit": "8", "en": "garden", "de": "Garten"}
]
```

**c) Objekt mit gemeinsamer Unit** (Format der Foto-Funktion und des Chat-Workflows):
```json
{"unit": "7", "words": [
  {"en": "kitchen", "de": "Küche"},
  {"en": "bathroom", "de": "Badezimmer"}
]}
```

**d) Mit fester id** (um ein bestimmtes Wort zu korrigieren):
```json
[{"id": "u3-my-family", "unit": "3", "en": "my family", "de": "meine Familie"}]
```

**e) Mit Hinweis** (bei mehrdeutigem Deutsch, seit Phase 1):
```json
[
  {"unit": "7", "en": "bench", "de": "Bank", "hint": "zum Sitzen"},
  {"unit": "7", "en": "bank", "de": "Bank", "hint": "für Geld"}
]
```
Fehlt `hint`, bleibt ein vorhandener Hinweis erhalten; `"hint": ""` löscht ihn. Die Vorschau zeigt den Hinweis in einer eigenen Spalte.

Vorrang der Unit: Unit im Eintrag > Unit-Feld der Seite > `unit` im Objekt. Gehört eine angegebene id schon einem Wort in einem **anderen** Set, wird still eine neue id erzeugt.

**Foto-Funktion (Edge Function `vokabeln-foto`)**
- Anfrage: `{image: <Base64-JPEG>, media_type: "image/jpeg", lang_name: "<Sprache des Sets>"}`, max. ca. 6 MB.
- Prüft per `is_admin()`, dass ein Admin angemeldet ist, sonst 403.
- Claude bekommt Regeln: jedes Paar einmal in Seitenreihenfolge, Fremdwort wie gedruckt (mit Artikel), mehrere deutsche Bedeutungen mit „, “, gleichwertige Fremdwörter mit „ / “, keine Lautschrift/Beispielsätze/Überschriften, nichts erfinden, Unit nur als Nummer.
- Antwort: `{"unit": "7", "words": [{"en": "...", "de": "..."}]}` (Unit leer, wenn nicht erkennbar). Hinweise füllt die Foto-Funktion noch nicht aus (geplant für Phase 3). Die Seite schreibt das Ergebnis aller Fotos als Liste ins Textfeld und startet die Vorschau.
- Verständliche Fehlermeldungen für fehlenden/abgelaufenen Schlüssel, leeres Guthaben, Überlastung, zu viele Wörter.

### Was pro Set eingerichtet werden muss

1. Set anlegen: Name, Sprache (Beschriftung) und Sprachcode (Stimme, z. B. `fr-FR`).
2. Den Kindern per Checkbox zuweisen. Admins sehen ohne Häkchen alle Sets; wer als Admin nur bestimmte Sets üben will, hakt sie bei sich unter „Erwachsene“ an.
3. Wörter importieren, jedes Wort mit Unit.

Mehr gibt es pro Set nicht einzustellen: Intervalle, Punkte, Tageslimit, Sterne-Schwellen und die beiden Richtungen sind für alle Sets gleich. Bei mehrdeutigem Deutsch lohnt sich ein Hinweis pro Wort. „Neue pro Tag“ stellt man pro Kind und Set bei den Kindern ein.

---

## 7. Offline und Synchronisation

### Lokal gespeichert (localStorage, Präfix `vh.`)

In der Testumgebung (F40) ist das Präfix `vh.test.` statt `vh.` (`CFG.storagePrefix`, in `store.js` als `LSP` für `LS` und die Supabase-Sitzung). So mischen sich Anmeldung und Lernstand von Test und echter Datenbank im selben Browser nicht. Nur `vh.env` (gewählte Umgebung) gilt für beide.


| Schlüssel | Inhalt |
|---|---|
| `vh.auth` | Supabase-Sitzung der Kinder-App (`index.html`) |
| `vh.auth.eltern` | Supabase-Sitzung der Eltern- und Betreiberseiten, `konto.html`, `registrieren.html` (F12) |
| `vh.u.<uid>.profile` | eigenes Profil |
| `vh.u.<uid>.decks` | sichtbare Sets |
| `vh.u.<uid>.vocab` | alle sichtbaren Vokabeln (alle Sets) |
| `vh.u.<uid>.deck` | zuletzt gewähltes Set |
| `vh.u.<uid>.unitsoff.<setId>` | **abgewählte** Units pro Set (seit Phase 1) |
| `vh.u.<uid>.listclosed.<deckId>` | Zugeklappte Units in der Wörterliste (Liste der Unit-Namen, Standard alles offen, seit F73); wie alle `u.<uid>.*`-Schlüssel beim Abmelden gelöscht |
| `vh.u.<uid>.unitsopen` | Bereich „Welche Units übst du?“ auf- (`true`) oder zugeklappt (`false`), nur gespeichert, wenn das Kind selbst klappt (seit F37) |
| `vh.u.<uid>.units.<setId>` | alt: gewählte Units; wird beim ersten Start einmalig in `unitsoff` umgerechnet und gelöscht |
| `vh.u.<uid>.mode` | alt (Schreiben/Karteikarten), wird beim Start gelöscht |
| `vh.u.<uid>.duedir` | zuletzt gewählte Variante bei „Heute fällig“: `recall`, `recognize` oder `mixed` (Standard). Nur lokal, nicht auf dem Server. |
| `vh.u.<uid>.progress` | Lernstand, Schlüssel `"<word_id>|<richtung>"` |
| `vh.u.<uid>.queue` | noch nicht hochgeladene Lernstand-Zeilen, gleicher Schlüssel |
| `vh.u.<uid>.days` / `dayqueue` | Übungstage (gewertete Antworten, Tagesbonus, Tagesaufgabe) und deren Warteschlange → `practice_days` |
| `vh.u.<uid>.deckdays` / `deckdayqueue` | Punkte pro Set und Tag, Schlüssel `"<datum>|<set>"`, und Warteschlange → `deck_days` |
| `vh.u.<uid>.badges` / `badgequeue` | Abzeichen und noch nicht hochgeladene → `badges` |
| `vh.u.<uid>.access` | eigene Set-Zuweisungen mit „Neue pro Tag“. Bestimmt seit F29 auch offline, welche Sets ein Admin sieht. |
| `vh.u.<uid>.rewardsv` | `2` = lokale Tageswerte sind ins Phase-2-Format umgerechnet |
| `vh.u.<uid>.newday` | heute eingeführte neue Wörter (nur lokal, nie auf dem Server) |
| `vh.u.<uid>.freeday` | `{day, n}`: heute beim freien Üben beantwortete Karten, für Weg (c) der Tagesaufgabe (nur lokal, nie auf dem Server) |
| `vh.u.<uid>.helpseen` | `true`, sobald „So funktioniert's“ einmal automatisch gezeigt wurde (seit F38, nur lokal, pro Person und Gerät) |
| `vh.u.<uid>.look` / `lookdirty` | seit F31: gewählter Avatar, Farbe, Titel (`{avatar, theme, title}`, ids) und ob die Auswahl noch hochgeladen werden muss. Solange `lookdirty`, gewinnt die lokale Auswahl beim Laden. Zählt nicht als „wartet auf Internet“ |
| `vh.u.<uid>.migrated` | Übernahme aus Altversion erledigt |
| `vh.profiles`, `vh.p.<id>` | Lernstand der alten Offline-Version (nur gelesen) |
| `vh.vocab` | alter geräteweiter Cache, wird beim Login gelöscht |

Zusätzlich hält der Service Worker die App-Dateien vor (erst Netz, bei Fehler Cache). Die App bittet den Browser um dauerhaften Speicher (`navigator.storage.persist`).

### Laden

1. Gecachte Daten sofort anzeigen.
2. Parallel vom Server holen: Profil, Sets, Vokabeln (seitenweise je 1000), eigener Lernstand (seitenweise), eigene Set-Zuweisungen; danach Übungstage, Set-Tage und Abzeichen (seitenweise). Fehlt eine der drei Belohnungstabellen, läuft der Rest trotzdem. Danach werden Abzeichen geprüft.
3. Serverdaten ersetzen den Cache, **außer** Einträge, die noch in einer Warteschlange liegen: die lokalen gewinnen. Sets und Vokabeln werden vor dem Speichern auf die sichtbaren Sets gefiltert (F29); der Cache eines Admins mit Häkchen enthält also nur diese Sets. Beim Start aus dem Gerätespeicher wird dieselbe Filterung angewendet, damit auch ein Offline-Start (und ein älterer Cache mit allen Sets) die gespeicherte Zuweisung beachtet.
4. Neu geladen wird auch, wenn die App wieder in den Vordergrund kommt (nicht während einer laufenden Runde oder auf der Ergebnisseite).

Erster Start braucht Internet (Login, Vokabeln). Danach funktioniert Üben komplett offline.

**Umstieg auf Phase 2:** Lokal gespeicherte Übungstage im alten Format (Punkte inkl. Bonus) werden beim ersten Start einmalig umgerechnet (`upgradeRewards`, wie die SQL-Migration): Bonus bleibt beim Tag, der Rest geht als Set-Punkte an `englisch` (oder das erste Set). Das gilt auch für noch nicht hochgeladene Tage. Eine alte App-Version kann nach der SQL-Migration keine Tageswerte mehr hochladen (Constraint `points in (0, 50)`), Lernstand aber schon; ihre Tageswerte warten und werden von der neuen Version umgerechnet.

**Umstieg auf Phase 1:** Liegt im Gerät noch Lernstand oder eine Warteschlange im alten Format (Schlüssel = word_id), rechnet die App sie beim Start um (`upgradeMap`): Abrufen übernimmt die Zeile, Erkennen bekommt dieselbe Stufe mit Zählern 0, genau wie die SQL-Migration. Eine noch nicht aktualisierte App-Version kann nach der SQL-Migration nicht mehr hochladen (ihr Upsert-Schlüssel passt nicht mehr); ihre Ergebnisse bleiben in der Warteschlange und werden von der neuen Version umgerechnet und hochgeladen.

### Warteschlange

- Jede gewertete Antwort schreibt die neue Lernstand-Zeile in `progress` und `queue` und aktualisiert den heutigen Tag (`days`/`dayQueue`) und den heutigen Set-Tag (`deckDays`/`deckDayQueue`). Neue Abzeichen gehen in `badgeQueue`. Alles wird sofort in localStorage gesichert.
- `flush()` lädt 1,5 s nach der letzten Antwort hoch, außerdem beim Verlassen/Verstecken der App, beim Ereignis „online“, am Rundenende, beim Abbrechen und vor dem Abmelden.
- Upload als Upsert, nacheinander: `progress` (`user_id, word_id, direction`), `practice_days` (`profile_id, datum`), `deck_days` (`profile_id, datum, deck_id`), `badges` (`profile_id, badge_key`, mit „ignore duplicates“: ein vorhandenes Abzeichen behält sein Datum).
- Nach Erfolg werden nur die Einträge aus der Warteschlange entfernt, die sich während des Uploads nicht geändert haben (Vergleich der Objekt-Identität).
- Statusanzeige („N wartet auf Internet“), Profiltext und Abmelde-Warnung zählen **alle vier** Warteschlangen (Fix 16). Abmelden mit Wartendem: erst Warnung, beim zweiten Tippen werden die Ergebnisse verworfen.

### Konflikte

- Es gibt keine echte Konfliktauflösung, sondern **„der letzte Upload gewinnt“** pro Zeile (Wort + Richtung, Tag, Set-Tag). Ausnahme Abzeichen: Dort gewinnt das zuerst gespeicherte, und beim Laden gilt das Datum vom Server. `updated_at` wird gesetzt, aber nie verglichen.
- Beim Laden gewinnen lokale, noch nicht hochgeladene Zeilen gegen den Server.
- Übt ein Kind auf zwei Geräten, überschreibt das zuletzt hochladende Gerät die Zähler (`right_count`, `wrong_count`, Tageswörter, Schreib-Antworten, Tagespunkte) mit seinem Stand; Zuwächse des anderen Geräts können verloren gehen.
- **Joker-Tage** werden nur geschrieben, nachdem die Tage in derselben Sitzung frisch vom Server geladen wurden; damit wird ein auf einem anderen Gerät geschaffter Tag nicht überschrieben (siehe Abschnitt 5).

---

## 8. Mehrsprachigkeit

- **Vorhanden:** nur das Set „Englisch“ (`en-GB`) mit 131 Wörtern. Technisch ist jede Sprache möglich, die der Browser vorlesen kann.
- **Gesteuert pro Set**, nicht pro Wort: `lang` (Stimme, Sonderregeln) und `lang_name` (Beschriftung). Ein Wort hat keine eigene Sprache.
- **Richtungen:** Erkennen (Fremdsprache → Deutsch) und Abrufen (Deutsch → Fremdsprache) gibt es in jedem Set gleich. Multiple-Choice-Ablenker kommen immer aus demselben Set, also aus derselben Sprache.
- **Ausgangssprache** ist immer Deutsch. Oberfläche immer Deutsch.
- **Sprachspezifische Prüfung** gibt es nur für Englisch (Sprachcode beginnt mit `en`): Kurzformen und US/UK-Schreibweisen. Für andere Sprachen nur die allgemeine Normalisierung (keine Akzent-Toleranz, außer über „fast richtig“).
- Spaltenname `en` und Platzhalter im Admin-Formular sind historisch englisch, werden aber im UI mit `lang_name` beschriftet.
- Die Foto-Funktion bekommt `lang_name` des Ziel-Sets und liest entsprechend.

---

## 9. Bekannte Schwächen, Inkonsistenzen, technische Schulden

Im Code gibt es **keine** TODO/FIXME-Kommentare. Folgendes ist beim Lesen aufgefallen. Die Nummern bleiben stabil, weil `KONZEPT.md` sich darauf bezieht; erledigte Punkte sind durchgestrichen und mit **✓ Phase 1** markiert.

### Lernlogik

1. ~~**Neues Wort falsch = neues Wort richtig.** „Fast richtig“ ließ neue Wörter auf Stufe 0.~~ **✓ Phase 1:** Neue Wörter starten mit Erkennen, das kein „fast richtig“ kennt. Richtig und falsch führen weiterhin beide auf Erkennen 1 (gewollt, siehe `KONZEPT.md`).
2. **„Fast richtig“ zählt als `wrong_count`** (gilt weiter, nur noch beim Abrufen).
3. ~~**Keine Wiederholung innerhalb der Runde.**~~ **✓ Phase 1:** Falsche und fast richtige Karten kommen am Rundenende noch einmal (max. 2-mal, ohne Wirkung auf Stufen und Punkte).
4. ~~**Stufe 6 ist endgültig.** Gelernte Wörter kamen nie wieder.~~ **✓ F05:** Langzeit-Check beim Schreiben nach 90 Tagen, danach alle 180 Tage; falsch → Stufe 4.
5. ~~**Karteikarten-Modus** mit Selbsteinschätzung wirkte wie der Schreib-Modus, keine getrennten Stufen pro Richtung.~~ **✓ Phase 1:** Zwei Richtungen mit eigenen Stufen; Erkennen per Multiple Choice statt Selbsteinschätzung.
6. ~~**„Fast richtig“-Schwelle** nutzte die Länge des ganzen `en`-Texts.~~ **✓ Phase 1:** Die Länge der verglichenen Alternative zählt. Weiterhin gilt: Wörter unter 4 Zeichen kennen kein „fast richtig“.
7. Fremdsprachen außer Englisch: Akzente müssen exakt stimmen; Bindestrich vs. Leerzeichen ist nur „fast richtig“.
8. ~~**Unit-Auswahl veraltet bei neuen Units.**~~ **✓ Phase 1:** Gespeichert werden die abgewählten Units, neue Units sind automatisch ausgewählt. Eine alte Auswahl wird einmalig umgerechnet.
9. ~~Unit-Auswahl stand unter „Frei üben“, steuerte aber auch „Neue Wörter“.~~ **✓ F21:** Eigener Bereich „Welche Units übst du?“ unter den Set-Karten; gilt für alle Übungen.
10. **Neu-Limit nur pro Gerät.** Gezählt wird in localStorage; auf einem zweiten Gerät beginnt das Kind wieder bei 0. Das Limit gilt über alle Sets zusammen, nicht pro Set.

### Belohnungen

11. ~~**Tagesaufgabe über freies Üben**~~ **✓ Phase 2:** Freies Üben zählt nicht mehr für die Tagesaufgabe.
12. ~~Ohne Fälliges war Weg (b) unmöglich.~~ **✓ Phase 2 (teilweise):** (b) gilt jetzt für jede gewertete Runde; ohne Fälliges reicht also eine Runde „Neue Wörter“. Gibt es weder Fälliges noch neue Wörter (oder ist das Neu-Limit erreicht), bleibt nur (a), und das ist dann unmöglich → siehe Nr. 49.
13. ~~Sternsumme oben galt nur für das gewählte Set.~~ **✓ Phase 2:** Sterne, Punkte und Fortschritt stehen auf einer Karte pro Set; oben nur noch Gesamtwerte (Serie, Level).
14. **Manipulierbar:** RLS prüft nur Eigentum, nicht Werte. Ein Kind mit technischem Wissen kann eigene Stufen und Punkte setzen. Relevant, sobald die Rangliste an ist.
15. ~~**Zeitzonen** in der Rangliste.~~ **✓ Phase 2:** `ranking(p_today)` bekommt das lokale Datum vom Gerät.
16. ~~Abmelde-Warnung und Statusanzeige zählten nur Lernstand.~~ **✓ Phase 2:** Alle vier Warteschlangen zählen.

### Synchronisation

17. „Letzter gewinnt“ pro Zeile, keine Zusammenführung von Zählern (siehe Abschnitt 7). Mehrere Geräte pro Kind können Punkte/Zähler verlieren; seit Phase 2 betrifft das auch `deck_days`.
18. Läuft gerade ein Upload, wird ein weiterer `flush()` übersprungen; Ergebnisse bleiben dann bis zum nächsten Anlass (nächste Antwort, App verlassen, online) in der Warteschlange.
19. ~~Kinder-App und Verwaltung teilen sich die Sitzung (`vh.auth`).~~ **✓ F12:** Getrennte Sitzungen: Kinder-App `vh.auth`, Verwaltung `vh.auth.eltern`. Eltern, die selbst in der App üben, melden sich dort extra an; Abmelden in einem Bereich lässt den anderen angemeldet.
20. (F24, erledigt) Beim Abmelden (Kinder-App und Verwaltung) löscht `LS.purgeUsers(null)` alle `u.<uid>.*`-Schlüssel (außer dem Merkzeichen `migrated`); beim Start löscht `startFor` zusätzlich Reste anderer Personen. Folge: Der nächste Login braucht Internet; lokale Einstellungen (abgewählte Units, Übungsart, `helpseen`, `newday`, `freeday`) beginnen neu. Auswahl der Schlüssel: `userKeysToPurge` in `rules.js`. Reste der alten Lokalversion (`profiles`, `p.<id>`) bleiben.

### Datenmodell und Admin

21. ~~`progress.box` hat Default 1, obwohl 0 „neu“ bedeutet.~~ **✓ Phase 1:** Default 0.
22. ~~`progress_overview.words_mastered` zählte Stufe ≥ 4.~~ **✓ Phase 1:** zählt jetzt Wörter mit Abrufen = 6 (weiterhin über alle Sets und von der Verwaltung nicht verwendet; die View ist seit F14 gelöscht).
23. `practice_days`, `deck_days` und `badges` verweisen auf `profiles`, `progress` und `deck_access` auf `auth.users`.
24. Units sind nur Text: kein Name, keine Reihenfolge, keine Umbenennung in einem Schritt (jedes Wort einzeln), Tippfehler erzeugen eine neue Unit.
25. `vocab.sort` ist global über alle Sets fortlaufend; die Wort-id enthält das Set nicht (gleiches Wort in gleicher Unit in zwei Sets → `-2`).
26. Sprachcode beim Set wird nicht geprüft. Set-id bleibt nach Umbenennen der alte Slug.
27. Löschen eines Wortes löscht unwiderruflich den Lernstand aller Kinder; es gibt kein „archivieren“.
28. Import: Vergleich „gleich“ ist groß/klein-sensitiv, Abgleich „ändern“ nicht; eine id aus einem anderen Set wird still durch eine neue ersetzt. Das Unit-Feld hat eine Zifferntastatur, obwohl Units Text sind.
29. `loadKids()` wird beim Start der Verwaltung mehrfach parallel ausgelöst (doppelte Abfragen, kurzzeitig evtl. falsche Wortzahlen).
30. `schema.sql` enthält den Inhalt von `migration-belohnungen.sql`, `migration-richtungen.sql` und `migration-ebenen.sql` doppelt; Änderungen müssen an zwei Stellen gepflegt werden.
31. ~~Admin-Konto sieht in der Kinder-App alle Sets und taucht nicht in der Verwaltung auf.~~ **✓ F29:** Admins stehen in der Verwaltung unter „Erwachsene“ und können ihre Lern-Sets wählen. In der Rangliste fehlen sie weiterhin (geplant mit F30).

### Sicherheit und Datenschutz

32. PINs sind kurz (seit F25 6 bis 8 Ziffern, zu leichte werden abgelehnt); Schutz gegen Durchprobieren kommt nur aus dem Standard-Rate-Limit von Supabase Auth. Offen: Der Server nimmt bei Eltern auch 6 statt 8 Zeichen an (vor F46 neu bewerten).
33. ~~Die Edge Function erlaubt CORS von jedem Ursprung.~~ **✓ F13:** Die vier Browser-Functions antworten nur auf Anfragen der eigenen Adresse (`_shared/cors.ts`). CORS schützt nur vor fremden Webseiten im Browser; der eigentliche Schutz bleibt Anmeldung, Rollenprüfung, Kontingent und Notbremse.

### Veraltete Texte und Altlasten

34. ~~`manifest.webmanifest`: Beschreibung „Englisch-Vokabeln üben, offline und ohne Anmeldung.“ stimmt nicht mehr.~~ **✓ F14:** „Vokabeln üben mit Karteikasten, für Englisch und andere Sprachen.“
35. ~~README-Titel „Englisch-Vokabeltrainer“ ist durch die Sets überholt.~~ **✓ F14:** „Vokabeltrainer für Kinder, für Englisch und andere Sprachen (Vokabelsets).“
36. ~~`vocab.json` und `ANLEITUNG.md` (Netlify-Version) liegen noch im Repository.~~ **✓ F14:** gelöscht.
37. Zwei Datumsformate im Code (`todayKey` ohne führende Nullen für das Neu-Limit, `isoDay` mit Nullen für Übungstage).

### Neu seit Phase 1

38. **Wiederholung beim Erkennen ist leicht:** Die richtige Antwort wurde gerade grün markiert, die Wiederholung am Rundenende (mit neu gemischten Optionen) ist daher eher Bestätigung als Übung.
39. **Abrufen pausiert, wenn Erkennen unter 2 fällt.** Eine hohe Abrufen-Stufe wartet dann, bis Erkennen wieder Stufe 2 hat. Das ist so gewollt, kann aber Abrufen-Wiederholungen verzögern.
40. ~~**Ablenker-Erkennung ist rein textuell:** Synonyme mit anderem Wortlaut („groß“ / „riesig“) werden nicht als Überschneidung erkannt.~~ **✓ F22:** Synonymgruppen in `js/app/synonyms.js` (siehe Abschnitt 3, Multiple Choice). Was nicht in der Liste steht, wird weiter nur textuell verglichen.
41. Die Tagesaufgabe zählt bei (a) beantwortete Karten, nicht Wörter. (Seit der Ergänzung zählen die Anzeigen „heute fällig“ und „Gemischt“ Wörter; nur „Schreiben“/„Erkennen“ zählen Karten ihrer Richtung.)
42. ~~Punkte in beiden Richtungen gleich.~~ **✓ Phase 2:** Erkennen 10, Schreiben 15 / 7.
43. ~~Freies Üben fragte auch Wörter ab, die das Kind noch nie gesehen hat.~~ **✓ F04:** Freies Üben nimmt nur eingeführte Wörter (Erkennen ≥ 1); ohne solche ist der Knopf aus („Lerne erst neue Wörter.“).
44. Nach der SQL-Migration können iPads mit der alten App-Version nicht mehr hochladen, bis sie die neue Version geladen haben (Ergebnisse gehen nicht verloren, siehe Abschnitt 7). Reihenfolge beim Deploy: erst SQL, dann App.
45. Die Foto-Funktion füllt `hint` noch nicht (Phase 3).

### Neu seit der Ergänzung „Richtung wählbar“

46. ~~**Ausweichen möglich:** Weg (a) ging auch nur mit Erkennen.~~ **✓ F02:** Weg (a) verlangt 5 Schreib-Antworten, solange etwas zum Schreiben fällig ist.
47. Die gewählte Variante wird nur im Gerät gespeichert (`duedir`), nicht pro Kind auf dem Server; auf einem zweiten Gerät gilt wieder „Gemischt“.
48. Die Abdeckungsregel ändert `last_seen` beim Erkennen, aber nicht die Zähler. In den Zählern ist dadurch nicht sichtbar, wie oft Erkennen über Schreiben mit erledigt wurde.

### Neu seit Phase 2

49. ~~**Tage ohne Aufgabe brechen die Serie.**~~ **✓ F01:** Weg (c): Ist nichts zu tun, zählen 10 Antworten beim freien Üben. Dazu überbrücken Serien-Joker (F32) verpasste Tage.
50. ~~Weg (b) über ein einziges neues Wort.~~ **✓ F03:** (b) verlangt zusätzlich, dass in keinem sichtbaren Set noch neue Wörter verfügbar sind.
51. Abzeichen werden nur nach erfolgreichem Laden vom Server und am Ende gewerteter Runden geprüft. Startet die App offline, gibt es bis zur nächsten Runde keine nachträgliche Vergabe.
52. Ein Set löschen löscht (per Cascade) auch seine `deck_days` und Set-Abzeichen; die Gesamtpunkte und das Level des Kindes sinken dann.
53. ~~`profiles.new_per_day` ist eine tote Spalte.~~ **✓ F14:** gelöscht (`migration-aufraeumen.sql`).
54. Der Constraint `practice_days.points in (0, 50)` koppelt die Datenbank an `DAY_BONUS = 50`. Wer den Bonus ändert, muss den Constraint mit ändern.
55. ~~Level-, Serien- und Sterne-Formeln standen doppelt.~~ **✓ Aufteilung Dezember 2026:** Sie stehen nur noch in `js/shared/rules.js`, App und Verwaltung nutzen dieselben Funktionen (`levelOf`, `starsOf`, `streakFrom`). Auch Supabase-Client, `esc` und seitenweises Laden gibt es nur noch einmal (`js/shared/store.js`).
56. ~~Das Admin-Konto übte immer mit „Neue pro Tag“ = 10.~~ **✓ F29:** Kommt auch für Admins aus `deck_access`; ohne Zuweisung gilt seit 11.12.2026 kein Limit.
57. Das nachgetragene Datum der Serien-Abzeichen ist eine Annäherung (12 Uhr des Tages, an dem die Marke erreicht wurde).
58. Abzeichen und Level sind ebenso manipulierbar wie Punkte (Nr. 14): Ein Kind kann über die API eigene Abzeichen anlegen.
59. In der Rangliste zählen alle Sets zusammen; ein Kind mit zwei Sets kann mehr Punkte pro Woche sammeln als eins mit einem.

### Neu seit F29

60. Die Set-Auswahl der Admins ist nur eine Anzeige-Filterung im Browser. Über die API sieht ein Admin weiterhin alle Sets (gewollt, die Verwaltung braucht das).
61. Das gesamtweite Abzeichen „500 Wörter sicher“ und „Zwei Sprachen“ zählen nur die gerade sichtbaren Sets. Bei Admins mit Häkchen können ausgeblendete Sets also nicht dazu beitragen (einmal verdiente Abzeichen bleiben).
62. Die Tagesaufgabe (b) „nichts mehr fällig“ prüft nur sichtbare Sets; Fälliges in ausgeblendeten Sets eines Admins zählt nicht.
63. ~~Die View `progress_overview` wird nicht mehr benutzt.~~ **✓ F14:** gelöscht (`migration-aufraeumen.sql`).
64. ~~Die Überschrift des Abschnitts in der Verwaltung heißt weiter „Kinder“, obwohl dort jetzt auch Erwachsene stehen.~~ **✓ F14:** heißt jetzt „Lernende“, darin die Untergruppen „Kinder“ und „Erwachsene“.

### Neu seit F01/F02/F03/F32

65. **`JOKER_START_DATE` steht fest auf `2026-12-06`** (Tag der Umsetzung). Wird später ausgerollt, sollte der Wert vorher auf das echte Deploy-Datum gesetzt werden; sonst kann der Start-Joker eine Lücke zwischen diesem Datum und dem Deploy überbrücken.
66. Antworten beim freien Üben (Weg c) zählen nur im Gerät. Auf einem zweiten Gerät beginnt der Zähler bei 0, und nach Neuinstallation ist er weg.
67. Weg (b) kann man durch Abwählen von Units teilweise erreichen: Neue Wörter zählen nur in den gewählten Units. Wer alle Units mit neuen Wörtern abwählt, hat „nichts Neues verfügbar“. (Seit F21 gilt das nur noch für neue Wörter; Fälliges zählt in allen Units, das lässt sich nicht wegklicken.)
68. Weg (c) ist billig, wenn ein Set vollständig gelernt ist: 10 freie Antworten, auch falsche, reichen für +50 Bonus und den Serientag.
69. Die Joker-Prüfung läuft beim Aufbau der Startseite. Bleibt die App über Mitternacht offen, ohne dass die Startseite neu gezeichnet wird, wird der Joker erst beim nächsten Anzeigen der Startseite verbraucht.
70. Der Joker-Bestand hängt an den Punkten pro Tag. Gehen Punkte verloren (Nr. 17, zwei Geräte) oder wird ein Set gelöscht (Nr. 52), kann der berechnete Bestand nachträglich sinken, auch unter die Zahl der schon verbrauchten Joker (dann 0).
71. „Schreiben fällig“ für Weg (a) wird im Moment der Antwort geprüft. Wer erst alle Schreiben-Karten richtig beantwortet und danach 10 Antworten erreicht, braucht keine 5 Schreib-Antworten mehr. Das ist gewollt, kann aber überraschen.
72. ~~Auf der Ergebnisseite war der Tagesbonus in „+N Punkte“ mitgezählt und stand zusätzlich als eigene Plakette.~~ **✓ F35:** „+N Punkte“ zeigt nur die Wortpunkte der Runde (`roundSummary()` in `rules.js`, mit Node-Tests), der Bonus steht nur in seiner eigenen Plakette. Gespeicherte Werte, Level und Animationen sind unverändert.

### Neu seit F35 (gefunden beim Prüfen der anderen Punkte-Anzeigen, nicht geändert)

Doppelt oder falsch gezählt wird sonst nirgends (Level-Balken, Set-Karten, Verwaltung, Rangliste, Joker-Bestand zählen Wortpunkte und Boni jeweils genau einmal). Es gibt aber zwei Beschriftungs-Ungenauigkeiten:

73. Set-Karten schreiben „M diese Woche“, gemeint sind die letzten 7 Tage (heute und 6 davor), keine Kalenderwoche. Die Verwaltung schreibt richtig „in 7 Tagen“, die Rangliste „letzte 7 Tage“.
74. *(Seit F38 erklärt „So funktioniert's“ das in einem Satz.)* Der Level-Balken zeigt „N Punkte“; das ist die Summe aus Wortpunkten aller Sets (auch bei Admins ausgeblendeter) **und** allen Tagesboni. Die Punkte auf den Set-Karten enthalten keine Boni. Addiert ein Kind die Set-Karten, kommt es deshalb auf weniger als am Level-Balken, ohne dass das irgendwo erklärt ist.

### Neu seit F21

75. ~~Zwei „fällig“-Zahlen ohne Unterscheidung.~~ **✓ F37:** Set-Karte „N fällig im Set“, Zahlenzeile mit „In deiner Auswahl:“ (entfällt, wenn alle Units gewählt sind).
76. ~~Weg (a) verlangte 5 Schreib-Antworten auch bei fälligem Schreiben nur in abgewählten Units.~~ **✓ F37:** Die Schreib-Bedingung hängt an den gewählten Units (je Set). Siehe aber Nr. 80.
77. Wer Units abwählt, weil sie noch nicht im Unterricht dran waren, deren Wörter aber schon im Karteikasten sind, kann (b) erst schaffen, wenn er sie wieder anwählt. Der Hinweis sagt das, ein Ausweg bleibt nur (a).
78. „+ N fällig in anderen Units“ zählt nur im gerade gewählten Set; Fälliges in abgewählten Units anderer Sets sieht man nur an deren Set-Karte (die Tagesaufgabe berücksichtigt es trotzdem).
79. ~~Auf-/Zugeklappt wurde nicht gespeichert.~~ **✓ F37:** pro Person im Gerät (`unitsopen`).

### Neu seit F37 / F04

80. **Schreiben lässt sich wegklicken:** Wer die Units abwählt, in denen Schreiben fällig ist, schafft Weg (a) mit 10 Erkennen-Antworten. Das ist die Kehrseite von Nr. 76 und lässt Nr. 46 in kleinerem Umfang wieder zu. Weg (b) bleibt geschützt (Fälliges zählt in allen Units).
81. Ein neues Kind sieht „Frei üben“ zunächst ausgegraut; erst nach der ersten Runde „Neue Wörter“ geht es. Das ist gewollt, aber für Kinder, die einfach losschreiben wollen, ein zusätzlicher Schritt.
82. Der Klapp-Zustand ist pro Person, aber nicht pro Set gespeichert, und nur im Gerät.
83. Das Präfix „In deiner Auswahl:“ hängt nur daran, ob alle Units gewählt sind. Sind Units abgewählt, in denen nichts fällig und nichts im Kasten ist, steht das Präfix trotzdem da, obwohl die Zahlen dann mit der Set-Karte übereinstimmen können.

### Neu seit F38

84. Die Zahlen in „So funktioniert's“ folgen den Konstanten, die **Formulierungen** nicht: Ändert sich eine Regel (z. B. die Sterne-Bedingungen in `starsOf` oder die Wege der Tagesaufgabe), muss der Text in `helpHtml()` von Hand angepasst werden.
85. `helpseen` liegt nur im Gerät: Wer auf zwei Geräten lernt, sieht die Erklärung auf jedem einmal automatisch; nach dem Leeren der Website-Daten erneut.
86. Die Sterne-Erklärung vereinfacht: „Du erkennst alle Wörter“ heißt technisch Erkennen überall ≥ Stufe 2, „ein paar Mal richtig geschrieben“ heißt Schreiben überall ≥ Stufe 3.

### Neu seit F08

89. „Schwierig“ misst die Fehler seit Beginn (`wrong_count`), nicht die jüngsten. Ein Wort, das früher oft falsch war und jetzt sicher sitzt (aber noch nicht Stufe 6 hat), bleibt weit oben, bis es gelernt ist.
90. Weil die Runde nichts am Lernstand ändert, bleibt die Auswahl gleich, bis gewertete Runden Fehler hinzufügen oder Wörter gelernt werden. „Noch eine Runde“ bringt dieselben (höchstens 10) Wörter in neuer Reihenfolge.

### Neu seit F14

87. Ältere Migrationen holen Gelöschtes zurück: Wird `migration-karteikasten.sql` oder `migration-richtungen.sql` nach `migration-aufraeumen.sql` noch einmal ausgeführt, entstehen Spalte bzw. View wieder (ungenutzt, harmlos). `schema.sql` räumt am Ende selbst auf; sonst `migration-aufraeumen.sql` erneut ausführen.
88. Die Rangliste-Texte in der Verwaltung sprechen weiter von „Kindern“. Das stimmt, solange Admins nicht in der Rangliste stehen (kommt mit F30).

### Neu seit F22

91. Die Synonymliste ist fest im Code und deutsch-allgemein: Fachwörter oder Synonyme, die nur in einem Schulbuch vorkommen, fehlen, bis jemand sie in `js/app/synonyms.js` ergänzt. Eine pflegbare Liste in der Verwaltung (z. B. eigenes Feld pro Wort) gibt es nicht.
92. Synonymgruppen sind bewusst großzügig (z. B. „schauen“ / „sehen“, „leicht“ / „einfach“, „rennen“ / „laufen“). Ein zu viel ausgeschlossener Ablenker kostet nur eine Option, bei sehr kleinen Sets kann es dann weniger als vier Antworten geben.
93. Die Endungs-Regel ist einfach: Umlaut-Plurale („Räume“) oder unregelmäßige Formen werden nicht erkannt, und gleich geschriebene Wörter mit anderer Bedeutung („Laden“ / „laden“) zählen als dieselbe Gruppe.

### Neu seit F31

94. Ob das Level für die Auswahl reicht, prüft nur die App; per Hand könnte man über `set_look()` jede gültige id speichern (harmlos, vgl. F28).
95. Wird `migration-ebenen.sql` nach `migration-freischaltungen.sql` noch einmal ausgeführt, verliert die Rangliste Avatar und Titel, bis `migration-freischaltungen.sql` erneut läuft.
96. Die Farbthemen gelten nur in der Kinder-App; die Verwaltung bleibt im Standard.

### Neu seit F40

97. `?env=test` funktioniert auch auf GitHub Pages und wird dort im Gerät gemerkt. Wer es versehentlich setzt, sieht unten links „Testumgebung“ und kommt mit `?env=live` zurück. Kinder sehen den Hinweis im Normalfall nie.
98. Das Test-Projekt muss von Hand mit `schema.sql` und `seed.sql` eingerichtet und bei jeder Migration mitgezogen werden. Es gibt keinen automatischen Abgleich; driften die beiden Datenbanken auseinander, testet man gegen ein anderes Schema als live.
99. Die Foto-Funktion braucht im Test-Projekt eine eigene Bereitstellung und ein eigenes `ANTHROPIC_API_KEY`-Secret; ohne beides meldet „Foto auslesen“ dort einen Fehler.

### Neu seit F50

100. Bei gleichen Wochenpunkten zeigt die App denselben Platz, die Reihenfolge innerhalb des Gleichstands kommt aber vom Server (Gesamtpunkte, dann Name). Der Abstand „Noch N Punkte bis Platz X“ rechnet bis zum Überholen (ein Punkt mehr als der nächstbessere Platz).

### Neu seit F57 (Beispielsätze)

101. `vocab.example` (Text, optional, höchstens 200 Zeichen, `migration-beispielsatz.sql`): ein Beispielsatz in der Fremdsprache, keine deutsche Übersetzung. Ohne die Migration läuft alles wie vorher (Fallback bei Fehler 42703 in `sync.js` und Verwaltung).
102. Anzeige: auf der Erkennen-Karte in Runden „Neue Wörter“ sofort; nach jeder Antwort (Erkennen und Schreiben, richtig/fast/falsch) in allen Runden; in der Wortliste unter der deutschen Bedeutung. Auf der Schreiben-Karte vor der Antwort nie. Regel: `exampleVisible()` in `rules.js`. Knopf „▶ Satz anhören“ liest den ganzen Satz in der Sprache des Sets. Stufen, Punkte, Tagesaufgabe und Abzeichen bleiben unberührt.
103. Verwaltung: Spalte „Beispielsatz“ in der Tabelle und im Neu-Formular, Import-Feld `example` (fehlt = bleibt, `""` = löschen, `importText()`), Vorschau mit Spalte „Beispielsatz“. Die Foto-Funktion liefert pro Wort einen Satz. Der Knopf „Beispielsätze ergänzen“ ruft die Funktion `vokabeln-saetze` in Paketen zu 40 Wörtern auf (nur Wörter ohne Satz) und schreibt das Ergebnis in die Import-Vorschau. Die Funktion braucht dasselbe Secret `ANTHROPIC_API_KEY` und muss einmal deployt werden (auch `vokabeln-foto` neu).

---

## 10. Kennzahlen

| Kennzahl | Wert | Quelle |
|---|---|---|
| Tabellen (public) | **9**: `decks`, `deck_access`, `vocab`, `profiles`, `progress`, `practice_days`, `app_settings`, `deck_days`, `badges` | `schema.sql` |
| Views | 0 (`progress_overview` seit F14 gelöscht) | `schema.sql` |
| Funktionen | 5 (`is_admin`, `can_see_deck`, `handle_new_user`, `ranking(date)`, `set_look`) | `schema.sql` |
| Abzeichen | 11 Arten: 5 gesamt, 6 pro Set | `js/shared/rules.js` |
| Trigger | 1 (`on_auth_user_created`) | `schema.sql` |
| RLS-Policies | 26 (18 + je 4 für `deck_days` und `badges`) | `schema.sql` |
| Edge Functions | 2 (`vokabeln-foto`, `vokabeln-saetze`) | `supabase/functions` |
| Profile | nicht aus Dateien ersichtlich (werden im Dashboard angelegt) | – |
| Sets | 1 fest angelegt (`englisch`, en-GB) | `schema.sql` |
| Units | 6 (Unit 1–6) | `seed.sql` |
| Vokabeln | **131**: Unit 1: 26, Unit 2: 27, Unit 3: 17, Unit 4: 29, Unit 5: 21, Unit 6: 11 | `seed.sql` (Stand 26.10.2026) |
| Karteikasten-Stufen | 7 (0–6) **pro Richtung**, 2 Richtungen, 5 Intervalle | `js/shared/rules.js` |
| Lernstand-Zeilen nach Migration | doppelt so viele wie vorher (jede alte Zeile → `recall` + `recognize`) | `migration-richtungen.sql` |
| Code-Umfang | `index.html` ca. 205 Zeilen (Markup), `admin.html` ca. 140, `js/` zusammen ca. 1.700 (größte Datei `js/admin/main.js` ca. 490, in `js/app/` 40–210 je Datei), `schema.sql` ca. 400, `migration-ebenen.sql` ca. 150, `migration-richtungen.sql` ca. 70, Edge Function 118, `style.css` ca. 270 | Repository |
| Commits auf `main` | 33 (F01/F02/F03/F32 noch nicht committet) | git |
| Tests | `tests/rules.test.js`: 68 Node-Tests für Tagesaufgabe, Serie, Joker, Rundenpunkte, Unit-Auswahl, schwierige Wörter, Level-Abzeichen und Freischaltungen sowie `tests/check.test.js`: 12 Tests für Antwortprüfung und Ablenker und `tests/config.test.js`: 8 Tests für die Wahl der Umgebung (`node --test "tests/*.test.js"`, zusammen 88) | Repository |

Was die Live-Datenbank tatsächlich enthält (weitere Sets, über die Verwaltung importierte Wörter, Anzahl Kinder), lässt sich aus dem Repository nicht ablesen.


### Neu seit F42 (Sets mit Eigentümer und Freigabe)

- Migration `supabase/migration-sets-eigentuemer.sql` (auch in `schema.sql`): `decks.owner_account/visibility/share_status/share_decided_at/source/publisher`, `accounts.share_code`, Tabellen `deck_shares`, `account_decks`, `share_attempts`, Funktionen `deck_visible`, `can_see_deck`, `can_review_deck`, `can_edit_deck`, `share_deck_with_code`, `deck_shares_of`, Trigger `decks_guard`. Test: `supabase/tests/sets.sql`.
- Eltern legen eigene (private) Sets an und pflegen Wörter und Import; Betreiber-Funktionen bleiben Foto-Import, Beispielsätze, Rangliste, Anträge, Premium und Freischaltungen.
- Teilen: mit benannten Familien per Konto-Code (sofort, nur lesen, Empfänger kann ausblenden, 10 Fehlversuche pro Stunde) oder für alle nach Freigabe durch den Betreiber. Eigentümer bleibt anonym. Premium nie teilbar.
- Neue Set-Ids mit Kontopräfix, Vokabel-Ids erben es. Grenze für benannte Konten: Konstante `SHARE_NAMED_MAX` (null), Tarife kommen mit F46.
- Offen: Kopieren eines geteilten Sets (eigenes Feature); Foto-Import für Eltern (F63).

### Neu seit F70 (Set-Werkstatt, nur Betreiber)
- Migration `supabase/migration-set-werkstatt.sql` (auch in `schema.sql`): `decks.starter` (nur Betreiber, nur bei für alle freigegebenen Sets, fällt beim Zurückziehen weg), `level` (A1–B2), `topic`, `audience` (`kinder`/`erwachsene`), `reviewed_at`; `app_settings.publisher_name` (Standard „Vokabelheft“, nur Betreiber ändert). `decks_guard()` ersetzt. Test: `supabase/tests/werkstatt.sql`.
- Edge Function `vokabeln-set` (Betreiber, `claude-sonnet-5-6 (einstellbar)`, JSON-Schema): Aufträge `entwurf` (Brief → Set), `aendern` (Entwurf + Anweisung → neuer Entwurf) und `pruefen` (Gegenprüfung, Befunde pro Wort). Speichert nichts. Grenzen: 60 Wörter, 8 Units. Test: `supabase/tests/vokabeln-set.test.ts` (deno, Ersatz-Clients).
- `betreiber.html`: Abschnitt „Set-Werkstatt“ (Brief, editierbare Tabelle, Chat mit höchstens 10 Runden, „Prüfen“, „Als Entwurf speichern“ als privates Set des Betreiberkontos) und „Eigene Sets und Starter-Sets“ (freigeben, Starter-Set, zurückziehen mit Rückfrage, Anbietername).
- Regeln in `rules.js` (getestet in `tests/werkstatt.test.js`): `WS_*`, `wsBrief`, `wsCheck` (Fehler: leer, Dubletten, zu lang, zu viele Wörter; Hinweise: kein/langer Beispielsatz, Wort fehlt im Satz, kleine Unit, steht schon in anderem Set), `wsRows` (stabile Ids mit Set-Präfix); `deckBadge` zeigt „Starter-Set von <Anbieter>“.
- Festlegungen (Stefan): Sprachen Englisch/Spanisch/Französisch/Italienisch, Zielgruppe Kinder oder Erwachsene; keine automatische Zuweisung an Kinder, Starter-Sets legt der Betreiber fest; Starter-Sets kann jeder nutzen (zum Ausprobieren). Nach dem Veröffentlichen sollen Wörter nur ergänzt oder korrigiert werden (Ids stabil); Löschen löscht den Lernstand.
- Offen: Eltern-Zugang (F63, bezahlt); Kosten pro Set sind nur geschätzt, ein Probeaufruf liefert die echten Zahlen.

### Neu seit F85 (Leere Familien werden gelöscht)
- Migration `supabase/migration-leere-konten.sql` (auch in `schema.sql`): Trigger `profiles_drop_empty_account` löscht ein Konto, sobald seine letzte Person gelöscht oder per `move_person()` verschoben wurde. Das Konto bleibt, solange ihm noch Sets oder Ranglisten gehören (dort hängen Lernstand und Mitglieder anderer Familien). Der erste Lauf räumt auch schon vorhandene leere Konten auf.
- Gilt für alle Wege: Kind entfernen, Konto löschen (F83), Verschieben (F72) und Löschen im Dashboard. Keine Änderung an App oder Edge Function.
- Beim Verschieben fallen Zuweisungen zu Sets weg, die die Zielfamilie nicht sehen darf (privat, nicht geteilt). Das ist gewollt; Set vorher mit der Zielfamilie teilen (Konto-Code).

### Neu seit F84 (Familienname beim Teilen)
- Migration `supabase/migration-familienname.sql` (auch in `schema.sql` und `migration-sets-eigentuemer.sql`): `deck_shares_of()` liefert zusätzlich `name` (Familienname der Empfänger), neue Funktion `rename_account(p_name)` (nur Eltern, nur eigenes Konto, 1–60 Zeichen).
- Admin: Feld „Name deiner Familie" über dem Konto-Code; im Fenster „Geteilt mit" steht „Name · Code …". Eigentümer bleiben für Empfänger anonym. Ohne Migration zeigt die Liste nur den Code.

### Neu seit F79 (Teilen-Übersicht in eigenem Fenster)

- Verwaltung, Vokabelsets: Der Status eines eigenen Sets („mit 1 Familie geteilt“, „privat“, „Antrag läuft“, „für alle“) ist ein Knopf (`deck-shares-<id>`) und öffnet das Fenster „Geteilt mit“ (`shareListDialog`): Empfängerliste (Code, seit Datum) mit zweistufigem „Entfernen“ und der Abschnitt „Für alle“ mit den Knöpfen „Für alle freigeben“ / „Antrag zurückziehen“ / „Nicht mehr für alle“ (aus der Tabellenzeile hierher gezogen). Die Zeile hat nur noch „Teilen“ und „Löschen“.
- „Teilen“ (`shareDialog`) enthält nur noch die Code-Eingabe und meldet „Geteilt mit der Familie mit Code …“; das Fenster bleibt offen. Nur Oberfläche, keine Migration. Premium-Sets und fremde Sets haben keinen Statusknopf.

### Neu seit F43 (Registrierung mit Einladungscode)

- Migration `supabase/migration-registrierung.sql` (auch in `schema.sql`): Tabelle `invites(code, kind, account_id, plan, max_uses, uses, expires_at, note, created_by, revoked)` (Format `VOKA-XXXX-XXXX`, nur lesbar für Betreiber bzw. das eigene Konto, Schreiben nur über `create_invite`/`revoke_invite`), `accounts.invite_code`, `profiles.consent_at`, `check_invite(code)` (auch `anon`, gibt nur `family`/`single`/`parent`/null), `usernames_taken(names[])` (nur Eltern), `handle_new_user()` neu: Weg a) `app_metadata.account_id`+`role` (Edge Function), Weg b) `user_metadata.invite_code`+`consent` (Rolle immer `parent`, nie Betreiber, Code atomar eingelöst, Eltern-Code tritt dem Konto bei, sonst neues Konto, interner Benutzername mit Zahl bei Kollision), sonst Abbruch. Der alte Weg „ältestes Konto“ ist weg. Tests `supabase/tests/konten.sql` und `sets.sql` legen ihre Testpersonen jetzt über `raw_app_meta_data` an.
- Edge Function `personen` (`kind_anlegen`, `pin_setzen`, `kind_entfernen`), `MAX_KINDER = 6` in `rules.js`. Neue Regeln in `rules.js` mit Tests: `usernameOk`, `pinOk`, `passwordOk`, `emailOk`, `kidAllowed`, `normalizeInviteCode`, `inviteCodeFormat`, `usernameBase`, `usernameCandidates`, `suggestUsernames`, `inviteStatus`.
- `registrieren.html`: Code (auch per `?code=`), Name, E-Mail, Passwort (mind. 8), Haken mit Platzhaltertext (Rechtstexte F44), danach „Bitte bestätige deine E-Mail“. `admin.html`: Anmeldung mit Benutzername oder E-Mail, „Passwort vergessen?“ (verlinkt seit F78 auf `konto.html`), Lernende: „Kind anlegen“ (mit Namensvorschlägen wie `clara2`), „PIN ändern“, „Entfernen“ (zweistufig), „Elternteil einladen“ (Code für eine Person, 14 Tage, widerrufbar). `betreiber.html`: Abschnitt „Einladungscodes“ (Art, Nutzungen, Gültigkeit, Notiz, Status, eingelöst von, widerrufen, Link kopieren). `index.html`: Anmeldung auch mit E-Mail und Passwort (Einzelpersonen).
- Einzelkonten (`accounts.type = 'single'`) haben keine Kinder: die Edge Function lehnt `kind_anlegen` ab, `handle_new_user()` lehnt Kinder in Einzelkonten ab, die Verwaltung blendet „Kind anlegen“ aus.
- Datenschutz: echte E-Mail nur bei Eltern; Einwilligungs-Zeitstempel. **Vor F44 niemanden außerhalb der Familie einladen.**
- Mindestlänge in Supabase bleibt 6: Supabase prüft sie auch bei `auth.admin.createUser` (supabase/auth `adminUserCreate`), 8 würde die 6-stelligen Kinder-PINs ablehnen. Die 8 Zeichen für Eltern erzwingen nur `registrieren.html` und „Neues Passwort“ (`passwordOk`); wer `signUp` direkt aufruft, kann mit gültigem Code ein 6-stelliges Passwort setzen.
- Offen: Rechtstexte, Konto löschen, Datenexport (F44); Tarife (F46); Kinder mit eigener Registrierung (F64). Lokal und live Mailversand und „Confirm email“ noch gegen echtes Supabase zu prüfen (hier nur mit Ersatz-Client getestet).

### Neu seit F72 (Kind in andere Familie verschieben)

- Migration `supabase/migration-person-verschieben.sql` (auch in `schema.sql`): Funktion `move_person(p_person, p_target)` (security definer, nur Betreiber). Gibt `{removed: [Setnamen], kept: n}` zurück. Test: `supabase/tests/verschieben.sql`.
- Regeln: nur Personen mit Rolle `kid` können verschoben werden, Ziel nur Konten vom Typ `family` (Einzelkonten dürfen keine Kinder haben), nicht das eigene Konto. Es ändert sich nur `profiles.account_id`; Fortschritt, Tage, Abzeichen und Aussehen hängen an der Person und bleiben. Rangliste und Verwaltung folgen automatisch dem Konto.
- `deck_access`-Zeilen zu Sets, die das Zielkonto nicht sehen darf (gleiche Sichtbarkeitsregeln wie `deck_visible()`, aber für das Zielkonto), werden gelöscht; übrige bleiben.
- Oberfläche: Abschnitt „Kind in andere Familie verschieben“ auf `betreiber.html`, Bestätigung durch zweimaliges Drücken. Das Kind sieht die Änderung nach dem nächsten Laden vom Server.

### Neu seit F30 (Ranglisten-Gruppen)

- **Rangliste nur in Gruppen.** Der globale Schalter `app_settings.ranking_enabled` und der Abschnitt dazu in `admin.html` entfallen (Spalte bleibt, wird nicht ausgewertet). Eine Person kann in mehreren Gruppen sein; ohne Gruppe fehlt der Block „Rangliste“.
- **Migration** `supabase/migration-ranglisten-gruppen.sql` (auch in `schema.sql`): Tabellen `rank_groups` und `rank_group_members`, Funktionen `create_rank_group`, `update_rank_group`, `delete_rank_group`, `regenerate_group_code`, `set_group_member`, `rank_group_preview`, `join_group_by_code`, `rank_groups_of_account`, `rank_group_members_of`, `my_rank_groups`, `ranking(p_group, p_today)` (ersetzt `ranking(date)`), Hilfsfunktionen `group_owner`, `group_involved`, `gen_group_code`. Alle security definer; keine direkten Schreibrechte. Beim ersten Lauf: war `ranking_enabled` an, bekommt jedes Konto mit Kindern eine Gruppe „Familie …“ mit den Kindern (Eltern nicht). Ersetzt außerdem `move_person()`: das Kind verlässt alle Gruppen, im Ergebnis steht `groups`.
- **Beitritt per Gruppen-Code (8 Zeichen).** Eltern geben den Code ein, sehen Gruppenname (und Set, Mitgliederzahl), wählen ihre Personen und bestätigen mit einem Haken, dass die Mitglieder Anzeigename, Avatar, Titel und Wochenpunkte sehen. Das ist die Zustimmung der Eltern; es gibt keinen Freigabe-Zustand. Falsche Codes zählen in `share_attempts` (10 pro Stunde und Konto, wie bei F42). Neuer Code macht den alten ungültig, bestehende Mitglieder bleiben.
- **Wer sieht was.** `ranking()` liefert nur Mitgliedern einer eingeschalteten Gruppe etwas: `display_name, points, week_points, is_me, avatar, title`. Das Eigentümerkonto sieht in der Verwaltung alle Mitglieder (und kann fremde entfernen), andere Konten nur ihre eigenen Personen. Eltern können eigene Personen jederzeit aus jeder Gruppe nehmen; Hinzufügen geht nur in Gruppen, die das Konto kennt (eigene oder per Code beigetreten).
- **Set pro Gruppe.** Mit `deck_id` zählen nur `deck_days` dieses Sets (kein Tagesbonus, sonst hätten Lernende mit mehreren Sprachen einen Vorteil), ohne Set wie bisher `deck_days` + Tagesbonus. Das schließt Schwäche 59 für Set-Gruppen.
- **Grenzen der Beta** (rules.js und SQL): 30 Mitglieder pro Gruppe, 5 eigene Gruppen pro Konto, Name 1–30 Zeichen. Später pro Tarif (F46).
- **Kinder-App:** `loadRanking()` holt `my_rank_groups()`; bei mehr als einer Gruppe erscheinen Reiter über der Rangliste, die zuletzt gewählte Gruppe steht in `u.<uid>.rankgroup`. Unter der Überschrift der Gruppenname, bei Set-Gruppen „· nur <Set>“. Fehlt die Migration (Fehler 42883), zeigt die App die alte `ranking(p_today)`.
- **Verwaltung (alle Eltern):** Abschnitt „Ranglisten“ unter „Lernende“: eigene und fremde Gruppen, Name, Set, Ein/Aus, Gruppen-Code mit Kopieren und „Neuer Code“, Haken für eigene Personen (auch Eltern), „Entfernen“ bei fremden Mitgliedern (nur Eigentümer), zweistufiges Löschen, „Familien-Rangliste anlegen“ als Schnellstart, „Einer Rangliste beitreten“. In der Lernenden-Tabelle steht pro Person „In Ranglisten: …“. Betreiber-Moderation in der Oberfläche kommt mit F47 (heute nur per RLS-Lesezugriff).
- **Tests:** `supabase/tests/ranglisten.sql` (Mitglied/Nichtmitglied, Beitritt per Code, Fehlversuch-Limit, neuer Code, Eigentümer entfernt, Ausschalten, Set-Filter ohne Tagesbonus, Grenzen, F72, Löschen von Personen), `konten.sql` angepasst, Node-Tests für die Grenzen und Code-Hilfen in `tests/rules.test.js`.
- **Offen:** Spitzname pro Gruppe, Betreiber-Moderation in der Oberfläche (F47), Zeiträume außer 7 Tagen, Gruppen auf Tarife (F46). Ein Elternteil, das die Gruppe verlässt, nimmt nur die eigenen Personen mit; ist der Eigentümer weg, bleibt die Gruppe bestehen, bis das Konto sie löscht.

## F76: Kind anlegen, Fehler sichtbar machen

- Edge Function `personen` (`kind_anlegen`): Schlägt `createUser` fehl, schreibt die Function Status, Code und Meldung (nie die PIN) per `console.error` ins Log (Dashboard → Edge Functions → `personen` → Logs). Die Antwort enthält verständliche Texte mit `code`: `vergeben` (409), `pin_abgelehnt`, `name_abgelehnt` (422), `db_abgelehnt`, `unbekannt` (500). `admin.html` zeigt den Text unverändert an.
- `handle_new_user()`: Benutzername wird auf 20 statt 18 Zeichen gekürzt (passt zu `usernameOk`). Dazu `migration-registrierung.sql` erneut ausführen (idempotent); ebenso in `schema.sql`.
- Test: `supabase/tests/personen.test.ts` (neuer Fall mit eingespieltem Auth-Fehler, PIN nicht im Log).

## F74: Bestätigungs-Mails im lokalen Test

- Lokale Supabase fängt Mails im Test-Postfach (Inbucket, http://127.0.0.1:54324) ab; Beschreibung im README „Mails lokal testen (F74)“.
- `supabase/config.jsonc`: `rate_limit.email_sent` 100 (statt 2), Redirect-URLs zusätzlich für Port 8000. Nach der Änderung `supabase stop` und `supabase start`.
- Oberfläche: `store.js` hat `localMailUrl()` und füllt alle Elemente mit `class="localMail"` (in `registrieren.html` nach dem Absenden, in `admin.html` bei „Passwort vergessen?“) mit einem Hinweis und dem Postfach-Link. Nur sichtbar, wenn die Seite lokal läuft und die Datenbank auf `localhost`/`127.0.0.1` zeigt; live und auf GitHub Pages bleibt es versteckt.
- Keine Migration. SW-Cache v39.

## F78: Passwort zurücksetzen, Anmelde-Link, Passwort ändern

- Neue Seite `konto.html` mit `js/konto/main.js` (lädt store, dates, rules). Ohne Anmeldung: „Passwort vergessen?“ (`resetPasswordForEmail`, Redirect auf `konto.html`) und „Ohne Passwort anmelden“ (`signInWithOtp`, `shouldCreateUser:false`, Redirect `konto.html`). Immer dieselbe Antwort, egal ob es die Adresse gibt; 30 s Sperre am Knopf; Supabase-Limit wird freundlich gemeldet.
- Link aus der Mail: Recovery → „Neues Passwort“ (mind. 8, `passwordOk`); Anmelde-Link → „Passwort ändern“ mit Hinweis; abgelaufener oder benutzter Link (`#error=…otp_expired`) → „Der Link geht nicht mehr“ mit Knopf für einen neuen. Angemeldet: „Passwort ändern“, Knöpfe „Zur App“ / „Zur Verwaltung“, Abmelden.
- Kinder (`@vokabelheft.local`, `isKidAddress`): keine Mail, Hinweis „Frag deine Eltern“; ein Kind, das `konto.html` angemeldet öffnet, sieht nur diesen Hinweis. PIN setzen weiter die Eltern (F43).
- `rules.js`: `KID_MAIL_DOMAIN`, `isKidAddress`, `authLinkState(hash)` (rein, getestet). `admin.html`/`admin/main.js`: Formulare „vergessen“ und „Neues Passwort“ entfernt, Link auf `konto.html`; alte Recovery-Links (`type=recovery` oder `error_code=` auf `admin.html`) werden nach `konto.html` weitergereicht. `index.html`: Hinweis „PIN vergessen? Frag deine Eltern“, Link zu `konto.html`; Reiter „Ich“: Knopf „Passwort ändern“ nur für Eltern.
- Mailvorlagen deutsch: `supabase/templates/recovery.html`, `magic_link.html` (lokal in `config.jsonc`, live im Dashboard einfügen). Lokal: Redirect `konto.html` (Ports 8000 und 8001), Postfach-Hinweis (F74, `localMail`) auch auf `konto.html`. Keine Migration. SW-Cache v40.
- Nicht gebaut: eigene Vorlage „Bestätigung“ (gehört zu F77), Passwort ändern mit Abfrage des alten Passworts.

### F76, Nachtrag: Ursache gefunden (Kind anlegen)

- Ursache laut Postgres-Log: `Registrierung nur mit Einladungscode.` Der Auth-Dienst legt `app_metadata` beim Anlegen erst nach dem Insert in `auth.users` an, der Trigger `handle_new_user()` sah `account_id`/`role` also nicht (der Weg a) funktionierte nur im Test mit direktem Insert).
- Neuer Weg: Tabelle `kid_pending(email, nonce, account_id, created_at)` (RLS an, kein Zugriff für Browser, nur Service-Schlüssel). Die Function trägt das Kind dort ein und gibt `user_metadata.kid_nonce` mit; der Trigger verbraucht die Zeile (E-Mail und Kennzeichen müssen passen, 5 Minuten gültig) und legt das Kind im Konto an. Der Weg über `app_metadata` bleibt zusätzlich bestehen. Fehlt die Tabelle, meldet die Function `kid_pending`.
- Deploy-Reihenfolge: `migration-registrierung.sql` im SQL Editor, dann `supabase functions deploy personen`. Test: `supabase/tests/registrierung.sql` (Fall 7b) und `personen.test.ts`.

## F83: Konto löschen

- `konto.html` (angemeldet, nicht für Kinder): Abschnitt „Konto löschen“ → eigene Ansicht mit Warntext (`deleteWarning()` in rules.js, nennt die Zahl der Kinder), Passwortfeld, Haken „endgültig löschen“ und rotem Knopf; danach Abmeldung und Abschlussseite.
- Edge Function `personen`, neue Aktionen `konto_info` (Kinder, Eltern, `letzter`, `betreiber`) und `konto_loeschen` (`password`). Das Passwort wird mit `signInWithPassword` auf einem frischen Client geprüft. Gibt es weitere Eltern im Konto, wird nur die eigene Person gelöscht. Der letzte Elternteil löscht zuerst alle Kinder, dann die Sets des Kontos, dann sich selbst und zuletzt die Konto-Zeile (alles weitere per `on delete cascade`: Lernstand, Punkte, Abzeichen, Ranglisten, Einladungen). Betreiber-Konten werden abgewiesen.
- Sets: private Sets ohne Mitnutzer werden gelöscht. Für alle freigegebene, Premium- oder an benannte Familien weitergegebene Sets (und solche, die der Datenbank-Wächter `decks_guard` wegen fremder Zuweisungen nicht löschen lässt) gehen an das Betreiber-Konto, damit der Lernstand anderer Familien bleibt.
- Keine Migration. Nur Function-Deploy: `supabase functions deploy personen`. Test: `personen.test.ts` (4 neue Fälle), `rules.test.js` (`deleteWarning`). SW-Cache v44.

## F82: Passwort ändern mit Kontrolle

- `konto.html` / `js/konto/main.js`: „Passwort ändern“ (angemeldet) verlangt das alte Passwort (geprüft per `signInWithPassword` mit der eigenen E-Mail) und das neue zweimal. Nach Mail-Link (Passwort vergessen, Anmelde-Link) entfällt das alte Passwort, das neue wird weiterhin zweimal eingegeben. Regel `passwordChangeCheck` in `rules.js` (getestet). Keine Migration. SW-Cache v44.
- Claude-Modell je Edge Function: Reihenfolge `app_settings.model_foto/model_saetze/model_set` (Betreiber, betreiber.html, Abschnitt „Claude-Modell der KI-Funktionen“) > Secrets `CLAUDE_MODEL_FOTO/_SAETZE/_SET` > `CLAUDE_MODEL` > `claude-sonnet-5-6`. Migration `migration-modell-einstellung.sql`; fehlt die Spalte, fallen die Functions auf Secret/Standard zurück. Bei Haiku wird `effort` nicht gesendet.

## F25: PIN-Länge (0.54.0)

- Kinder-PIN: 6 bis 8 Ziffern (`PIN_MIN`/`PIN_MAX`, `pinOk`), `pinWeak` lehnt eine Ziffer (111111), Folgen (123456, 654321), Wiederholung von 2 oder 3 Ziffern (121212, 123123) und eine kleine Liste ab; `pinProblem` liefert den Hinweistext. Gleiche Regel in der Edge Function `personen` (400 bei falscher Länge, 422 `pin_abgelehnt` bei zu leichter PIN) und im Formular „Kind anlegen“ / „PIN ändern“. Bestehende 6-stellige PINs gehen weiter. Keine Migration, nur `supabase functions deploy personen`.
- Test: `tests/rules.test.js`, `supabase/tests/personen.test.ts` (Aufruf mit `--import-map=supabase/tests/personen-importmap.json`).

## F44: Rechtliches und Datenrechte

- Neue statische Seiten `impressum.html` und `datenschutz.html` (Entwurfstexte, **gelbe Platzhalter** für Anschrift, E-Mail, Bundesland; Texte vor der offenen Beta prüfen lassen). `version.js` hängt „Impressum · Datenschutz · Version X“ als Footer an jede Seite; beide Seiten stehen im Service-Worker-Cache. Checkliste für Verträge und Platzhalter: `docs/RECHTLICHES.md`.
- Einwilligung: `PRIVACY_VERSION` (rules.js, Format JJJJ-MM-TT) muss der Angabe in `datenschutz.html` entsprechen (Test). Die Registrierung sendet `consent_version`; `profiles.consent_version` bleibt bei bestehenden Personen leer. Der Haken verlinkt die Erklärung, bei „Kind anlegen“ steht ein kurzer Hinweis (kein eigener Haken, kein Zeitstempel für Kinder).
- Datenexport: `konto.html` → „Meine Daten“ → Function `personen`, Aktion `daten_export`: Konto, Personen des Kontos mit Lernstand, Übungstagen, Punkten je Set, Abzeichen, Set-Zuweisungen, Ranglisten, eigene Sets mit Vokabeln (Kinder-E-Mail-Adressen, Passwörter und PINs nie; weitere Eltern nur mit Namen; Betreiber-Konten ausgenommen). Seitenweise Abfrage wegen der 1000-Zeilen-Grenze, die Datei baut der Browser.
- Migration `migration-datenschutz.sql` (Spalte + `handle_new_user()`), danach `supabase functions deploy personen`. Tests: `rules.test.js`, `personen.test.ts` (2 neue Fälle), `registrierung.sql`. Version 0.55.0.
- Nicht gebaut: automatisches Löschen inaktiver Konten nach 24 Monaten mit Erinnerungs-E-Mail (Stefans Wunsch, braucht Mailversand und Zeitplan, eigener PR); erneute Zustimmung bei geänderter Erklärung.

## F44b: Inaktive Konten erinnern und löschen

- Regeln in `supabase/functions/_shared/inaktiv.ts` (rein, getestet): 24 Monate ohne Aktivität → Erinnerungs-Mail an alle Eltern (`accounts.inactive_notice_at` wird gesetzt), 30 Tage danach Löschung; Aktivität nach der Mail (oder wieder unter 24 Monaten) setzt den Vermerk zurück. Aktivität = späteste Anmeldung einer Person (`auth.users.last_sign_in_at`), späteste Übung (`practice_days`, `progress.last_seen`), mindestens das Anlegedatum. Betreiber-Konten kommen nie vor.
- Datenbankfunktion `inactive_accounts()` (security definer, nur `service_role`), Migration `migration-inaktive-konten.sql`, Test `supabase/tests/inaktive-konten.sql`.
- Edge Function `konten-aufraeumen` (Header `x-cron-secret`, `--no-verify-jwt`, `dry_run`, höchstens 50 Mails und 20 Löschungen je Lauf, Mail per SMTP über `npm:nodemailer`, Adressen von Kindern werden übersprungen; ohne gesendete Mail kein Vermerk, ohne Vermerk nie Löschung). Aufgerufen täglich von `.github/workflows/konten-aufraeumen.yml`; der Zeitplan bleibt Trockenlauf, bis die Repository-Variable `KONTEN_LIVE` = `true` gesetzt ist.
- Löschen ist jetzt gemeinsamer Code: `supabase/functions/_shared/konto.ts` (`kontoGanzLoeschen`), von `personen` (F83) und der Aufräum-Function genutzt. `personen` muss nach dieser Änderung neu veröffentlicht werden.
- Einrichtung (Secrets, GitHub-Secrets, Trockenlauf): README, Abschnitt „Inaktive Konten“. Version 0.56.0.

### F44c: Probe-Mail und Fehlermeldung für die Aufräum-Function

- `konten-aufraeumen` kennt zusätzlich `{ "test_mail": "adresse" }`: schickt nur eine Probe-Mail (zur Prüfung der SMTP-Secrets), fasst keine Konten an, meldet SMTP-Fehler mit Status 500. Im Workflow über das Feld „Probe-Mail an diese Adresse“ beim manuellen Start.
- Der Workflow wird rot, wenn die Function einen Fehler meldet oder `fehler` > 0 in der Antwort steht (GitHub schickt dann eine Mail). Keine App-Dateien geändert, deshalb keine neue Version. Nach der Änderung `supabase functions deploy konten-aufraeumen --no-verify-jwt`.

## F69a: Verwaltung auf eigene Seiten, Navigation, Personenkarten (0.57.0)

- Die Verwaltung ist auf Seiten aufgeteilt, mit einer gemeinsamen Navigation (`js/shared/parent.js`, Einträge `PARENT_NAV` in rules.js): **Lernende** (`admin.html`, bleibt wegen alter Links), **Sets** (`sets.html`), **Vokabeln** (`vokabeln.html`, Reiter Liste und Import), **Ranglisten** (`ranglisten.html`), **Konto** (`konto.html`). Am Handy (bis 720 px) ist die Navigation eine feste Leiste unten, am Rechner eine Reihe unter dem Kopf. `betreiber.html` zeigt dieselbe Navigation; der Betreiber-Knopf steht im Kopf der Eltern-Seiten.
- Der Code von `js/admin/main.js` ist auf `common.js` (gemeinsame Daten und Lader, leere Haken), `lernende.js`, `sets.js`, `vokabeln.js` und `ranglisten.js` verteilt. Jede Seite lädt nur, was sie braucht (Lernende: Sets, Wörter, Lernstand; Sets: Sets und Wörter für die Zähler; Vokabeln: Sets und Wörter; Ranglisten: Sets und Gruppen).
- Lernende: Personen als Karten statt Tabellenzeilen (Name, Benutzername, Knöpfe, Serie/Level/Punkte/Abzeichen/Joker, Stufenbalken, Sets aufklappbar; am Handy zu, am Rechner offen, Zustand bleibt beim Neuladen der Karten). Konto: neuer Abschnitt **Familie** (Familienname, Konto-Code, Elternteil einladen, offene Einladungen); Konto-Code und Familienname stehen weiter auch auf der Seite Sets.
- Keine Migration, keine Änderung an Rechten. Tests: `tests/pages.test.js` (Skripte vorhanden, in sw.js, keine doppelten Namen), `tests/rules.test.js` (`navItemsFor`). Browserprüfung bei 390 px und 1100 px: kein seitliches Scrollen auf Lernende, Sets, Vokabeln, Ranglisten, Konto.
- Noch offen in F69b/F69c: Tabellen als Karten am Handy (Sets, Wortliste mit Suche und Seiten, Import-Vorschau), Betreiber-Seite auf vier Seiten aufteilen (sie ist am Handy noch zu breit).

## F69b: Tabellen am Handy als Karten, Wortliste mit Suche und Seiten (0.58.0)

- Tabellen mit `class="rt"` (Sets, von anderen geteilte Sets, Wortliste, Import-Vorschau) werden unter 720 px zu Karten: jede Zelle zeigt ihre Spaltenüberschrift als Beschriftung. Die Beschriftung (`data-label`) setzt `labelCells()` in `js/admin/common.js` automatisch bei jeder Änderung des `tbody`; neue Tabellen brauchen nur die Klasse `rt` und ein `thead`.
- Wortliste (`vokabeln.html`): Suchfeld (Fremdwort, Deutsch, Hinweis, Satz), 50 Wörter pro Seite mit Zurück/Weiter (`VOCAB_PAGE`), Filter Set und Unit bleiben und springen auf Seite 1.
- Keine Migration. Browserprüfung bei 390 und 1100 px mit 130 Wörtern: kein seitliches Scrollen, Seitenwechsel und Suche funktionieren. Noch offen: F69c (Betreiber-Seiten).

## F69c: Betreiber-Bereich auf vier Seiten (0.59.0)

- `betreiber.html` ist aufgeteilt, mit einer zweiten Navigationszeile (`OPERATOR_NAV`, nur für `is_operator`): **Konten** (`betreiber.html`: Kind verschieben, Freischaltungen), **Einladungen** (`betreiber-einladungen.html`), **Sets** (`betreiber-sets.html`: Set-Werkstatt, eigene Sets und Starter-Sets mit Anbietername, Anträge, Premium-Sets), **System** (`betreiber-system.html`: Claude-Modell je Funktion). Anmeldung und Zugriffsprüfung laufen über `parentBoot` mit `operatorOnly`.
- Der Code von `js/operator/main.js` ist auf `common.js` (Daten, `load()`, Haken) und je Seite verteilt. Die Tabellen sind am Handy Karten (`class="rt"`), `labelCells()` liegt jetzt in `parent.js`.
- Keine Migration. Die Meldung zu Premium-Sets hat ein eigenes Feld (`premiumMsg`). Browserprüfung bei 390 und 1100 px: alle neun Seiten ohne seitliches Scrollen.
- Danach: F47 setzt auf diese Seiten (Konten-Liste, Tarif, Funktionsfreigaben, Nutzung, Moderation).

## F47: Betreiber-Ansicht (0.60.1)

- **Konten** (`betreiber.html`): Liste aus `accounts_overview()` (security definer, nur Betreiber): Name, Typ, angelegt am, Tarif, Eltern/Kinder, Sets/Wörter, zuletzt aktiv (späteste Anmeldung oder Übung), KI-Aufrufe der letzten 30 Tage, Freigaben. Suche und Sortierung (zuletzt aktiv, Name, neueste) laufen im Browser (`accountMatches`, `sortAccounts`, `agoText` in rules.js, getestet). Keine Lerndaten, nur Zählwerte.
- **Tarif von Hand:** Auswahl je Konto (`set_account_plan`, Werte aus `PLANS`), ohne Wirkung bis F46.
- **Funktionsfreigaben:** Tabelle `account_features`, Schlüssel `FEATURES` (`photo_import`, `example_sentences`; Set-Werkstatt bleibt Betreiber, bis sie für Eltern gebaut wird). `has_feature()` prüft: Betreiber immer, Eltern mit gültiger Freigabe ihres Kontos (`until` ist in der Datenbank schon vorgesehen, die Oberfläche setzt nur unbefristet). Auf der Seite Vokabeln erscheinen Foto- und Beispielsatz-Knöpfe über `data-feature` und `paintFeatures()` (parent.js) für Konten mit Freigabe. Die Functions `vokabeln-foto` und `vokabeln-saetze` prüfen `has_feature` statt `is_admin`.
- **Nutzungsprotokoll:** `ai_usage` (Konto, Person, Funktion, Modell, Zeit; keine Inhalte), geschrieben von den Functions über `log_ai_usage()`, gelesen nur als Zähler in der Konten-Liste. Limits und Abrechnung kommen mit F45/F63.
- **System** (`betreiber-system.html`): Schalter Foto-Funktion (`app_settings.photo_enabled`, Notbremse, Function antwortet 503) und Ranglisten-Moderation (`rank_groups_all()`, `moderate_rank_group()`, Löschen über das bestehende `delete_rank_group`, das den Betreiber schon zulässt).
- Migration `migration-betreiber.sql` vor dem Deploy von `vokabeln-foto`/`vokabeln-saetze`. Tests: `rules.test.js`, `supabase/tests/betreiber.sql` (lokal gegen Postgres 16 bestanden); Browserprüfung bei 390 und 1100 px (Konten, System, Eltern mit und ohne Freigabe). Nicht geprüft: echter Claude-Lauf, Edge-Function-Deploy.
- Datenschutz: `datenschutz.html` nennt Anthropic jetzt auch für Konten mit Freigabe und erklärt das KI-Protokoll (Abschnitt 3 und 5); `PRIVACY_VERSION` und die Angabe in der Seite auf 2026-12-23 angehoben, Bestandseltern müssen nicht neu zustimmen (Version wird nur bei der Registrierung gespeichert). Prüfung durch Fachperson bleibt empfohlen.
- Offen: Laufzeit je Freigabe in der Oberfläche, Gruppen von Konten („Beta-Tester“).

## F69d: Navigation und Darstellung nachgebessert (0.61.0)

- **Abmelden in der Kinder-App:** Die Anzeige „gespeichert“ oben (mit kleinem ▾) ist jetzt antippbar und öffnet einen Dialog „Abmelden?“. Der Dialog meldet nie sofort ab: erst Abbrechen oder Abmelden. Sind noch Ergebnisse nicht hochgeladen, versucht er zuerst `flush()`, zeigt sonst die Anzahl und der Knopf heißt „Trotzdem abmelden“ (verschlechtert sich der Stand zwischen Öffnen und Tippen, kommt erst die Warnung). Die Knöpfe „Abmelden“ im Reiter Ich und „Neue Vokabeln laden“ sind entfernt; die Abmelde-Knöpfe auf der leeren Startseite und beim Laden öffnen denselben Dialog.
- **Neue Vokabeln:** kommen beim Start, bei der Anmeldung, jedes Mal wenn die App wieder sichtbar wird (nicht mitten in einer Runde) und neu: wenn wieder Internet da ist (`online`, nach dem Hochladen).
- **Konto** gehört zur Verwaltung: gleiche breite Seite und gleicher Kopf (Betreiber, Zur App, Abmelden), die Navigation bleibt auch in „Konto löschen“ sichtbar.
- **Betreiber-Seiten:** nur noch das Betreiber-Menü (gleiche Leiste wie die Verwaltung, mit Symbolen), nicht mehr zusätzlich das Verwaltungsmenü; im Kopf Verwaltung, Zur App, Abmelden.
- **Lernende:** Die Zeile „Kind anlegen“ steht jetzt direkt unter der Überschrift „Kinder“, über den Karten (bei Einzelkonten ohne Kinder-Überschrift).
- **Sets:** Starter-Sets (`decks.starter`) haben in der Verwaltung weder „Teilen“ noch „Löschen“ noch den Teilen-Dialog, nur den Hinweis „Starter-Set, vom Betreiber verwaltet“. Das ist nur die Oberfläche: Die Datenbank hindert Eltern aus der Familie des Betreibers noch nicht am Löschen oder Zurückziehen eines Starter-Sets (andere Familien sind Nicht-Eigentümer und können es nicht). Ein Ausblenden mit Katalog ist als Feature-Wunsch offen.

## F90: Starter-Sets nur durch den Betreiber (0.61.1)

- Datenbank: `decks_guard()` lehnt für Nicht-Betreiber bei Sets mit `starter = true` Löschen und jedes Ändern ab (auch Zurückziehen, Umbenennen); `share_deck_with_code()` lehnt das Teilen ab. Gilt auch für Eltern in der Familie des Betreibers, denen das Set mit gehört. Migration `migration-starter-schutz.sql`, Test `supabase/tests/starter-schutz.sql` (schlägt mit der alten Fassung fehl, mit der neuen besteht er).
- Oberfläche: Betreiber → Sets hat bei Starter-Sets jetzt „Löschen“ (nur leere Sets, zwei Klicks; andere Familien, die das Set nutzen, blockieren das Löschen wie bisher). In der Verwaltung hatten Starter-Sets schon kein „Teilen“ und „Löschen“ (F69d).
- Nicht geschützt: Wörter in Starter-Sets bearbeiten (Seite Vokabeln) können Eltern in der Familie des Betreibers noch.

## F70-Nachbesserung: Set-Werkstatt speichert nicht (0.61.2)
- Ursache (wahrscheinlich): Vokabel-Ids tragen das Kontopräfix und sind über alle Sets eines Kontos eindeutig. `wsRows` bekam beim Speichern eine leere Liste bestehender Ids, ein neues Set mit gleicher Unit und gleichem Wort wie ein altes Set des Kontos (z. B. „Italienisch Papa“) lief deshalb in einen Primärschlüssel-Konflikt; das Set wurde wieder entfernt. Jetzt werden die vorhandenen Ids mit dem Präfix geladen und bei Kollision mit `-2`, `-3` … versehen.
- Die Fehlermeldung stand nur oben beim Formular und ging unter den Hinweisen unter. Sie steht jetzt auch bei den Knöpfen („Das Set wurde nicht gespeichert. …“).
- Hinweise gleicher Art werden zusammengefasst (`wsGroup`): „12 Wörter: Steht schon im Set „X“ (a, b, c, …)“. Hinweise blockieren das Speichern nie, nur Fehler.
- Tests: `tests/werkstatt.test.js` (`wsGroup`, Id-Kollision).

## F73: Units in der Wörterliste ein- und ausklappen (0.62.0)

Reiter „Wörter“: Die Kopfzeile jeder Unit ist ein Knopf (`aria-expanded`), eingeklappt bleiben Name, Sterne, Wortzahl und „· N gelernt“ (Schreiben-Stufe 6) sichtbar. „Alle einklappen“ / „Alle ausklappen“ neben dem Unit-Filter wirken auf die angezeigten Units. Standard: alles offen. Gemerkt werden die zugeklappten Units pro Person und Set (`u.<uid>.listclosed.<deckId>`), nach dem Abmelden ist alles wieder offen (F24). Regeln `closedUnits`, `toggleClosed`, `setAllClosed`, `learnedCount` in `rules.js` (Tests in `tests/rules.test.js`). Keine Migration. Der Unit-Filter und die Unit-Auswahl auf der Startseite sind unverändert.

## F46a: Tarife mit Grenzen und Kontingenten (0.63.0)

- **Zahlen** nur in der Tabelle `plan_limits` (Tarife `beta`, `free`, `family`, `single`). `beta` bildet das bisherige Verhalten ab (6 Kinder, 5 Ranglisten, Sets und geteilte Sets unbegrenzt, KI nur per Freigabe). `accounts.plan_until`: danach gilt `free` (`effective_plan`).
- **Gratis:** 1 Kind, 3 eigene Sets, 3 genutzte geteilte Sets, 1 Rangliste, 3 Foto-Scans einmalig, keine Beispielsätze.
- **Durchsetzung in der Datenbank:** Sets per Trigger `decks_plan_limit`, Ranglisten in `create_rank_group`, geteilte Sets in `deck_visible`/`share_has_room` (älteste zuerst, der Rest steht in `waiting_shares()`), Kinder in der Function `personen`, KI in `use_feature` (prüft und zählt in einem Schritt in `ai_usage`, fehlgeschlagene Aufrufe erstattet `refund_ai_usage`, nur service_role).
- **Oberfläche:** „Mein Tarif“ auf konto.html (nicht für den Betreiber), Hinweise bei gesperrten Funktionen (in der Beta bleiben sie verborgen wie bisher), „wartet auf Platz“ auf sets.html, Tarif, „gültig bis“ und Ablaufwarnung auf betreiber.html. Keine Preise.
- **Offen:** Set-Werkstatt und Buchseite für Eltern bekommen ihre Grenzen, wenn sie gebaut werden.

## F46b: Offene Registrierung mit Schutz (0.64.0)

- **Schalter** `app_settings.open_signup` (Standard aus), auf betreiber-system.html. Eingeschaltet wird der Code im Formular freiwillig, ohne Code wählt man Familie oder Einzelperson. Der Code-Weg bleibt unverändert.
- **Trigger** `handle_new_user()`: dritter Weg ohne Code (Rolle parent, Tarif free, `accounts.self_signup`). Prüft Schalter, Einwilligung, Adresse, `blocked_domains` und die Tagesgrenze (`daily_counter`, `open_signup_daily_max` 30). `signup_mode()`/`signup_check()` liefern der Seite nur freundliche Meldungen.
- **KI-Budget:** Trigger `ai_usage_free_budget`, höchstens `free_ai_daily_max` (50) Versuche aller Gratis-Konten pro Tag.
- **Aufräumen:** `unconfirmed_signups()`, die Function `konten-aufraeumen` löscht nie bestätigte offene Konten nach 7 Tagen.
- **Vor dem Einschalten offen:** Impressum-Anschrift (F88), Datenschutztext prüfen, F45, Rate Limits in Supabase.

## F28: Plausibilitätsgrenzen für Ranglisten-Punkte (0.66.0)

- Ausgangslage: Kinder schreiben `deck_days` und `practice_days` selbst (RLS „eigene Zeilen“); `ranking()` summiert. Per Browser-Konsole ließen sich beliebige Punkte eintragen. Ohne Technik schummeln (nachschlagen, andere antworten lassen, Uhr verstellen) verhindert keine Datenbankgrenze.
- `migration-ranglisten-grenzen.sql`: Trigger `deck_days_plausibel_trg` kappt `words` auf 2000 je Tag und Set und `points` auf `words × 15`; Tage vor `current_date − 60` oder nach `current_date + 1` werden still übersprungen (`return null`, kein Fehler, auch im Upsert). `practice_days_plausibel_trg` prüft nur das Datumsfenster (`points` ist schon per Constraint 0 oder 50, `words` zählt über alle Sets und beeinflusst die Rangliste nicht).
- **Nie ablehnen:** Ein Fehler würde den Upload der ganzen Warteschlange eines ehrlichen Kindes blockieren. Vorhandene Werte werden nie verkleinert (`greatest` mit dem alten Wert). Ohne angemeldete Person (SQL Editor, Migrationen, service_role) wird nichts geprüft.
- Zahlen in `rules.js` (`POINTS_MAX_PER_ANSWER`, `DAY_ANSWERS_MAX`, `DAY_WINDOW_PAST`) und in der Migration; `tests/rules.test.js` prüft, dass sie übereinstimmen und dass kein Punktwert in `POINTS` die Grenze übersteigt. Test der Datenbank: `supabase/tests/ranglisten-grenzen.sql`.
- Grenze der Maßnahme: Wer schummelt, kommt auf bis zu 30 000 Punkte je Tag und Set. Eine echte Serverberechnung (Stufe 2) wäre ein Umbau der Offline-Logik und ist nicht geplant.
## F12: Kinder-App und Verwaltung getrennt anmelden (0.65.0)

- `store.js` wählt den Schlüssel der Supabase-Sitzung nach `data-bereich` am `<html>`-Element: `index.html` trägt `data-bereich="kinder"` und nutzt `vh.auth`, alle anderen Seiten nutzen `vh.auth.eltern` (in der Testumgebung `vh.test.auth` bzw. `vh.test.auth.eltern`).
- Folge: Wer sich auf einem gemeinsamen Gerät in der Verwaltung anmeldet, ist nicht in der Kinder-App angemeldet und umgekehrt. Eltern, die selbst üben (F29), melden sich in der App extra an. Abmelden gilt nur für den eigenen Bereich. Bestehende Sitzungen: Die Kinder-App behält ihre, Eltern melden sich in der Verwaltung einmal neu an.
- Keine Migration. Test: `tests/pages.test.js` (Schlüsselwahl je Seite).

## F13: Functions nur von der eigenen Domain

- `supabase/functions/_shared/cors.ts`: `withCors(handler)` beantwortet OPTIONS und setzt auf jede Antwort die CORS-Header. `Access-Control-Allow-Origin` bekommt nur ein Origin aus der Liste: `https://vokabeltrainer.stefanberge.com`, `http://localhost:8001`, `http://127.0.0.1:8001`, dazu das optionale Secret `ALLOWED_ORIGINS` (kommagetrennt). `github.io` steht nicht drin, weil es nur weiterleitet.
- Genutzt von `personen`, `vokabeln-foto`, `vokabeln-saetze`, `vokabeln-set`. `konten-aufraeumen` (Cron) braucht kein CORS.
- Keine Migration, keine Änderung an App-Dateien. Test: `supabase/tests/cors.test.ts`.

## F48: Startseite für Besucher (0.67.0)

- Neue Seite `start.html` mit `start.css`, `js/start/main.js` und `js/shared/brand.js` (`BRAND`, `PRICES`). Root, Manifest (`start_url "./"`) und Service-Worker-Start bleiben unverändert, die App ist weiter die Hauptadresse. Auf der Anmeldung der App steht „Neu hier? Mehr erfahren“ (nicht im Startbildschirm-Modus).
- Zwei Zustände über `signup_mode()` und `startState(open)` (rules.js): Beta nur mit Einladung (Knopf „Ich habe einen Einladungscode“, `mailto:` für Anfragen, keine Warteliste) oder offen („Kostenlos starten“). Fehler/offline = nur Einladung.
- Keine Preise: Abschnitt `#preise` bleibt versteckt, solange `PRICES` `null` ist. FAQ: „In der Beta kostet die App nichts, und in die Beta kommst du nur mit Einladung. Bevor etwas Geld kostet, sagen wir es hier und per Mail an alle Konten.“
- `noindex`. Foto-Import steht ohne Mengenangabe und mit „in der Beta schalten wir das auf Anfrage frei“, weil Konten mit Tarif `beta` ihn nur per Freigabe nutzen können (`plan_limits`: beta photo_import 0).
- Keine Migration, keine Function. Tests: `startState`, Abgleich `start.html`/`brand.js`, Root und Manifest unverändert.

## F46c: Foto-Import für alle Beta-Konten (0.68.0)

- Migration `migration-foto-beta.sql` (letzte Zeile in `supabase/deploy/manifest.txt`, Block auch in `schema.sql`): `plan_limits` für `beta` / `photo_import` von 0 auf 10 je Monat, nur wenn noch 0. Ändern ohne Deploy per `update`. Einzelfreigaben (`account_features`) gelten weiter, ohne Kontingent. Die Notbremse `photo_enabled` gilt für alle. Das Tagesbudget `free_ai_daily_max` gilt nur für `free`, nicht für `beta`.
- Datenschutzerklärung: KI-Absatz nennt jetzt den Tarif (Beta: Foto auslesen) statt nur die Freigabe. `PRIVACY_VERSION` blieb 2026-12-23 (gleicher Tag).
- Startseite: Zusatz „auf Anfrage frei“ entfällt.

## F49a: KI-Kosten messen, Jahres- und Monatskontingente (0.69.0)

- Migration `migration-ki-kosten.sql` (letzte Zeile in `supabase/deploy/manifest.txt`, Block auch in `schema.sql`, Stichprobe in `probes.sql`), danach `supabase functions deploy vokabeln-foto vokabeln-saetze`. Ohne Deploy der Functions bleiben die neuen Spalten leer, sonst ändert sich nichts.
- `ai_usage` bekommt `input_tokens`, `output_tokens` und `refunded`. Die Functions tragen die Tokens der Claude-Antwort (`usage`, Zwischenspeicher zählt zur Eingabe, benutztes Modell aus der Antwort) über `record_ai_tokens` (nur service_role) ein, **bevor** sie die Antwort prüfen: Auch abgelehnte oder abgeschnittene Antworten kosten Geld. Eine Erstattung (`refund_ai_usage`) löscht die Zeile nur, wenn keine Tokens bekannt sind; sonst wird sie `refunded` (zählt nicht aufs Kontingent, bleibt in den Kosten). Gespeichert werden nur Zahlen, keine Inhalte.
- `ai_model_prices(model, input_cents_per_mtok, output_cents_per_mtok)`: Preise in Cent je Million Tokens, Annahme 1 US-$ = 0,90 € (Opus 5.5/5.6 360/1800, Sonnet 5/5.5/5.6 180/900, Haiku 5.5 9/45, Fable 5.2 720/3600; Preisseite von Anthropic, 23.12.2026). Nur der Betreiber liest, Ändern per SQL. Ein Modellname mit Datumsanhang (`-20261201`) gilt wie ohne; `claude-sonnet-5` ist ausdrücklich nicht `claude-sonnet-5-6`.
- `ai_costs_by_feature(p_days)` und `ai_costs_by_account(p_days)` (nur Betreiber): Aufrufe, davon gemessen, ohne Preis, Tokens, Kosten. Anzeige: neue Karte „KI-Kosten“ auf betreiber-system.html (Zeitraum 30 Tage / 90 Tage / 12 Monate, Ø Tokens und Ø Kosten je Aufruf), in betreiber.html steht unter den KI-Aufrufen je Konto die Summe in Euro. `centsText`/`avgCents` in rules.js.
- Kontingentzeitraum `year` (neben `month` und `total`): die letzten 365 Tage, gleitend (Festlegung von Claude: keine Abhängigkeit von einem Pass-Beginn; ein Jahresvorrat füllt sich nach einem Jahr wieder). Startwerte: Familie 120 Scans und 24 Beispielsatz-Läufe pro Jahr, Einzel 60 und 12, nur ersetzt solange noch 30/10 bzw. 20/10 je Monat. Neue Tarife `family_month` (10 Scans, 2 Läufe je Monat) und `single_month` (5, 1), sonst wie `family`/`single`; in `PLANS` (rules.js) für den Betreiber wählbar. Beta bleibt 10 je Monat, Gratis 3 einmalig, nichts davon geändert.
- Datenschutzerklärung: KI-Absatz nennt die Tokenzahl. `PRIVACY_VERSION` blieb 2026-12-23 (nur eine Zahl zur Menge, keine neue Datenart; bei Bedarf anheben).
- Wird `migration-tarife.sql` erneut ausgeführt, danach `migration-ki-kosten.sql` nochmal (sie ersetzt `ai_used` und `refund_ai_usage`).
- Tests: `supabase/tests/ki-kosten.sql` (psql: Jahr gleitend, Monat, Erstattung mit und ohne Tokens, Rechte, Kostenrechnung inkl. Datumsmodell und Präfixfall), `supabase/tests/tarife.test.ts` (Tokens eintragen, Reihenfolge bei Ablehnung, Fehler der Messung blockiert nichts, Jahrestext), `tests/rules.test.js` (Texte, `centsText`).

## F49b: Bezahlen mit Stripe, Testmodus (0.70.0)

- Migration `migration-zahlung.sql` (letzte Zeile im Manifest, Block in `schema.sql`, Stichprobe in `probes.sql`), danach `supabase functions deploy bezahlen stripe-webhook portal` (`stripe-webhook` mit `--no-verify-jwt`; der Knopf „Live deployen“ setzt das Flag selbst). Secrets `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, optional `SITE_URL`, `STRIPE_ALLOW_LIVE`. Klick-Anleitung in der README („Bezahlen mit Stripe“).
- **Gesperrt per Schalter:** `app_settings.payments_enabled` (Standard aus). `my_billing()` meldet `enabled` nur bei Schalter an oder Betreiber (dann `test_only`); die Function `bezahlen` prüft dasselbe auf dem Server (403). Schalter auf betreiber-system.html. `portal` (Abo verwalten) ist davon unabhängig. Kinder: kein Zugriff (`my_billing` und alle Functions nur für Eltern).
- Tabellen: `price_list` (plan, interval year/month, amount_cents, currency, label; Startwerte Familie 39 €/Jahr und 4 €/Monat, Einzel 19 €/Jahr und 2 €/Monat; nur Betreiber ändert), `subscriptions` (ein Abo je Konto, Spiegel von Stripe), `payments` (je bezahlter Rechnung eine Zeile, `provider_event_id` eindeutig), `accounts.billing_customer_id`. Schreiben nur über service_role. Eltern lesen nur das eigene Konto.
- `grant_paid_plan(account, plan, until)` und `revoke_paid_plan(account)` (nur service_role): `plan_until` wird nie verkürzt; nach Ende gilt `free`, nichts wird gelöscht. `revoke_paid_plan` fasst nur bezahlte Tarife aus `price_list` an, nie Beta.
- Checkout: Stripe Checkout (gehostete Seite, Weiterleitung, kein Stripe-Skript in unseren Seiten; Ausnahme von „keine Drittanbieter im Browser“, nur als Link-Weiterleitung nach Klick, und nur bei eingeschaltetem Schalter). Preis kommt per `price_data` aus `price_list`, im Stripe-Dashboard sind keine Produkte nötig. Ein Konto mit Gratiszeit (`plan_until` 49 Stunden bis 730 Tage voraus) bekommt `trial_end` = Ende der Gratiszeit. Zweites Abo wird mit 409 abgelehnt.
- Webhook: Signatur (HMAC-SHA256, 5 Minuten Toleranz, Rohtext), Ereignisse `checkout.session.completed`, `customer.subscription.created/updated/deleted`, `invoice.paid`, `invoice.payment_failed`. Wiederholungen sind harmlos; 0-€-Rechnungen (Probezeit) schalten nichts frei; fehlt noch das Abo, antwortet er 503 und Stripe wiederholt. Felder, die je nach Stripe-API-Version woanders stehen, werden an beiden Stellen gelesen.
- Live-Schlüssel (`sk_live_`) lehnt `keyProblem()` ab, solange `STRIPE_ALLOW_LIVE=1` fehlt.
- Oberfläche: Karte „Abo“ in konto.html (`loadBilling`, `paintBilling`, `afterCheckout` in js/konto/main.js; Jahresplan vorausgewählt mit „du sparst …“), Regeln `priceText`, `purchaseOptions`, `billingStatusText` in rules.js.
- Nicht enthalten (F49c bis F49e, nicht freigegeben): AGB, Widerruf, Datenschutz-Absatz zu Stripe, Kündigungsseite, Erinnerungs-Mails, Beta-Stichtag, Preise auf der Startseite.
- Tests: `supabase/tests/zahlung.sql`, `supabase/tests/zahlung.test.ts`, `tests/rules.test.js`.

- 0.70.1: `konto.html` entscheidet über die Kinder-Ansicht nach der Rolle im Profil (`kidView` in rules.js), nicht mehr nach der Mail-Endung `@vokabelheft.local`; Betreiber-Konten mit technischer Adresse sehen so die Elternansicht samt Abo. `bezahlen` gibt solche Adressen nicht als `customer_email` an Stripe (`stripeMail`), Stripe fragt dann selbst.
- 0.70.2: Kündigung im Kundenportal kam nicht an, weil neuere Stripe-Versionen `cancel_at` (Datum) statt `cancel_at_period_end` melden (letzteres ist veraltet). Eine Kündigung gilt jetzt bei beiden (`kuendigung()` in `_shared/zahlung.ts`), `subscriptions.cancel_at` neu (in `migration-zahlung.sql` ergänzt, wiederholbar), Anzeige nennt das Enddatum. Spätes `checkout.session.completed` oder `invoice.paid` setzt die Kündigung nicht zurück, ein beendetes Abo wird nicht wieder aktiv. Die Stripe-API-Version wird nicht festgeschrieben: der Webhook liest beide Feldorte, `bezahlen` und `portal` nutzen nur stabile Felder (`url`).

## F51: Hör-Diktat (0.71.0)

Neue freiwillige Übungsrunde auf dem Reiter „Üben“: Das Gerät spricht ein Fremdwort (Sprachausgabe, auch „Langsam anhören“), das Kind tippt es. Das Deutsche erscheint erst nach der Antwort. Bewertung mit `judge()` (richtig / fast / falsch), falsche Karten kommen am Rundenende bis zu zweimal wieder.

| Thema | Festlegung |
|---|---|
| Wörter | `DICT_ROUND` = 10 pro Runde aus den schon eingeführten Wörtern der gewählten Units (wie „Frei üben“, niedrige Schreib-Stufe öfter). Start ab `DICT_MIN_WORDS` = 5 Wörtern und nur mit Sprachausgabe |
| Punkte | 8 richtig, 4 fast, 0 falsch (`POINTS.dictate`), nur für die ersten `DICT_POINTS_DAY` = 10 Antworten je Tag und Set. Wiederholungen geben nichts |
| Stufen | keine Wirkung auf den Karteikasten, kein Weg (a) oder (b); die Antworten zählen für Weg (c) |
| Speicherung | Punkte und Wörter in `deck_days`; `practice_days` bleibt unberührt. Keine Migration, keine Function |
| Tagesdeckel | nur lokal je Gerät gezählt (`u.<uid>.dictday`). Auf mehreren Geräten greift der Deckel je Gerät; die F28-Grenzen (höchstens 15 Punkte je Antwort, 2000 Antworten je Tag und Set) bleiben die Obergrenze, 8 Punkte je Antwort liegen darunter |
| Tests | `tests/rules.test.js`: Punkte und Deckel, Übungsrunde und Rundenpunkte, Kartenauswahl (178 Tests insgesamt) |

## F56: Fehler im getippten Wort markieren (0.72.0)

- Bei „Fast!“ (Abrufen und Hör-Diktat) zeigt die Rückmeldung zusätzlich „Du hast geschrieben: …“ mit markierten Abweichungen (falscher oder überzähliger Buchstabe rot unterlegt, fehlender Buchstabe als roter Strich) und darunter die Lösung mit den betroffenen Buchstaben markiert.
- `diffMark(input, en, english)` in `js/app/check.js` (kein DOM, getestet in `tests/check.test.js`): wählt die ähnlichste Alternative, vergleicht zeichenweise (Groß-/Kleinschreibung egal), liefert Stücke `{t, bad, gap}`.
- Bewertung, Stufen und Punkte unverändert. Bei „Nicht ganz“ keine Markierung (zu weit weg). Keine Migration.

## F91a: Deutsche Übersetzung der Beispielsätze (0.73.0)

Vorarbeit für das Satz-Puzzle (F91b): Das Kind soll den deutschen Satz sehen und den Satz der Fremdsprache bauen. Dafür hat jedes Wort neben `example` jetzt `example_de`.

- **Datenbank:** `vocab.example_de text null`, Check höchstens 200 Zeichen (`migration-satz-uebersetzung.sql`, wiederholbar, am Ende von `supabase/deploy/manifest.txt`, Probe in `probes.sql`, gleicher Block in `schema.sql`). Keine RLS-Änderung.
- **Ohne Migration** läuft alles weiter: Kinder-App (`fetchVocab`, `hasExampleDe`) und Verwaltung (`loadVocab`, `hasExampleDe`) laden dann ohne die Spalte, die Spalte „Satz auf Deutsch“ und der Knopf „Sätze übersetzen“ fehlen bzw. melden die fehlende Migration, die Set-Werkstatt schickt `example_de` nur mit, wenn es eine Übersetzung gibt.
- **Verwaltung (vokabeln.html):** Spalte und Feld „Satz auf Deutsch“, Import-Feld `example_de` (fehlt das Feld, bleibt die vorhandene Übersetzung nur, solange der Satz derselbe ist; `""` löscht sie), Vorschau zeigt sie. Wird der Satz in der Tabelle geleert, verschwindet auch die Übersetzung.
- **Neue Sätze kommen mit Übersetzung:** Foto-Import (`vokabeln-foto`), „Beispielsätze ergänzen“ (`vokabeln-saetze`) und Set-Werkstatt (`vokabeln-set`, Spalte in betreiber-sets.html, Warnung „Beispielsatz ohne deutsche Übersetzung“, Fehler ab 200 Zeichen).
- **Vorhandene Sätze nachübersetzen:** Knopf „Sätze übersetzen“ (vokabeln.html) für Wörter mit Satz, aber ohne Übersetzung, pro Set und Unit. Ruft `vokabeln-saetze` mit `mode: "uebersetzen"` (Pakete zu 40). Das Ergebnis geht durch die Import-Vorschau: gespeichert wird nur, was angehakt bleibt. Zählt wie „Beispielsätze ergänzen“ zum Kontingent `example_sentences` und in die Kostenmessung (F49a). Nur eigene, nicht geteilte oder Premium-Sets (RLS und `isEditable`).
- **Kinder-App:** lädt `example_de`; die Wörterliste zeigt die Übersetzung unter dem Satz. Sonst keine Änderung (das Puzzle folgt mit F91b).
- **Tests:** `tests/werkstatt.test.js` (Übersetzung in `wsCheck`/`wsRows`), `supabase/tests/tarife.test.ts` (Modus „uebersetzen“; Deno ist hier nicht gelaufen).

## F91b: Satz-Puzzle (0.74.0)

Neue freiwillige Übungsrunde auf dem Reiter „Üben“, aufbauend auf F91a (deutsche Übersetzung der Beispielsätze): Das Kind liest den deutschen Satz (`example_de`) und legt den Satz der Fremdsprache (`example`) aus gemischten Wortkarten zusammen.

| Thema | Festlegung |
|---|---|
| Sätze | Wörter der gewählten Units, die das Kind schon kennt (`freePool()`), mit Satz **und** Übersetzung, Satz mit 3 bis 9 Wörtern (`puzzleOk`, `puzzleTokens`). Der Knopf erscheint erst ab `PUZZLE_MIN_SENTENCES` = 5 solchen Sätzen, sonst bleibt der Block ganz weg (auch ohne Migration F91a) |
| Runde | `PUZZLE_ROUND` = 6 Sätze, gewichteter Zufall wie beim Diktat (niedrige Schreib-Stufe öfter) |
| Karten | Antippen legt die Karte in die Zeile, Antippen einer gelegten Karte nimmt sie zurück, „Zurücklegen“ leert die Zeile, „Prüfen“ erst wenn alle liegen, „Weiß ich nicht“. Satzzeichen am Ende steht fest (`end`), Kommas bleiben am Wort. Kein Ziehen (iPad). Gemischt, nie schon richtig (`puzzleOrder`) |
| Bewertung | `puzzleJudge`: richtig = genau der Satz (gleiche Wörter sind austauschbar); „fast“ = eine einzige Karte am falschen Platz (LCS = n−1, z. B. zwei Nachbarn vertauscht); sonst falsch. Richtige Karten grün, falsche rot, darunter der Satz. Hinweis bei „fast“ neutral: „Fast! So steht der Satz hier:“ (keine Aussage, ob die eigene Reihenfolge auch möglich wäre). Nach der Antwort „Satz anhören“ |
| Punkte | 8 / 4 / 0 (`POINTS.puzzle`), nur für die ersten `PUZZLE_POINTS_DAY` = 6 Sätze je Tag und Set (lokal, `u.<uid>.puzzleday`), Wiederholungen am Rundenende (falsch oder fast, wie beim Diktat) geben nichts |
| Stufen | keine Wirkung auf den Karteikasten, kein Weg (a) oder (b); die Antworten zählen für Weg (c). Punkte und Wörter nur in `deck_days` (`addDeckPoints`), Grenzen von F28 passen |
| Keine Migration | nutzt nur `example` und `example_de` (F91a) |
| Tests | `tests/rules.test.js` (6 neue Fälle: Zerlegen, Eignung, Mischen, Bewertung, Punkte/Übung, Kartenauswahl). Durchgeklickt mit Playwright und Fake-Supabase: richtig, fast, falsch, „Weiß ich nicht“, Karte zurücknehmen, Punkte 28 für 3×richtig + 1×fast, Block fehlt ohne Spalte |


## F10: Elternübersicht mit Problemwörtern und Übungskalender (0.75.0)

Auf der Seite „Lernende“ (admin.html) hat jede Kinderkarte einen aufklappbaren Bereich „Problemwörter und Übungstage“ (standardmäßig zu).

- **Problemwörter:** die `PROBLEM_WORDS` = 5 Wörter mit den meisten Fehlern (`wrong_count` beider Richtungen summiert, nur ab 1 Fehler), nur aus Sets, die dem Kind zugewiesen sind. Reihenfolge: meiste Fehler, höhere Fehlerquote, dann alphabetisch (`problemWordsOf` in rules.js). Angezeigt: Wort, Übersetzung, Fehler und richtige Antworten.
- **Übungskalender:** `CAL_WEEKS` = 5 Wochen, Mo–So (`calendarOf`). Dunkelgrün = Tagesaufgabe geschafft, hellgrün = geübt (Punkte vorhanden), gelb = Joker, grau = nichts, blasse Zellen = Zukunft. Quelle sind `practice_days` und `deck_days`, die die Seite ohnehin lädt.
- **Keine Migration, keine Function.** `loadAllProgress` lädt zusätzlich `wrong_count`, `right_count`. Für Erwachsene wird der Bereich nicht gezeigt.
- Tests: `tests/rules.test.js` (`problemWordsOf`, `calendarOf`).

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

## F149: Sätze und Geschichten per JSON-Datei (0.129.0)
Betreiber-Weg ohne API auf vokabeln.html (Block „Satz-Vorrat“): „Wörter als JSON laden“ speichert die Wörter des gewählten Sets oder der Unit (nur id, unit, en, de, hint, vorhandene Sätze, dazu eine Anweisung für Claude und ein Antwortbeispiel; keine Konten- oder Lerndaten). Die Antwortdatei von Claude liest „Antwortdatei einlesen“ ein. `satzpaketImport` (rules.js, Test `tests/satzpaket.test.js`) prüft: Format/Version, Set-Id, Wort-Ids müssen im Set existieren (Zuordnung nur über die Id, doppelte Wörter bleiben getrennt), Längen wie in der Datenbank, Steuerzeichen raus, Dateigröße und Anzahl begrenzt; bereits vorhandene Sätze und Geschichten (Text bzw. Unit + Titel) werden übersprungen, ein zweiter Upload legt nichts doppelt an. Danach dieselbe Vorschau wie beim API-Weg, Geschichten werden als Entwurf gespeichert. Keine Migration, keine Function; der API-Weg bleibt.

## F68b: Challenges mit drei Stufen (0.130.0)
Wochen-Challenge und Monatsziel haben je drei Stufen. Gemessen wird die Menge: Schreib-Woche 50/100/150 richtige Schreib-Antworten, Tage-Woche 5/6/7 Tage, Viel-Antworten-Woche 150/250/400 Antworten, Monatsziel 20/25/jeder Tag des Monats. Jede erreichte Stufe ist ein eigenes Abzeichen; Bronze behält den alten Schlüssel (schon verdiente Abzeichen bleiben), Silber und Gold hängen `:s` / `:g` an. Die Karte „Diese Woche“ zeigt die Stufe und den Balken zur nächsten. Neue Spalte `practice_days.recall_right` (Migration `migration-challenge-stufen.sql`); ohne Wert zählt die App alle Schreib-Antworten, die laufende Woche fällt also nicht zurück. Die Tagesaufgabe zählt weiter alle Antworten. Hör-Diktat und Satz-Puzzle zählen für die Challenges nicht mit. Alte Wochen mit „Sechs-Tage-Woche“ heißen jetzt „Tage-Woche · Bronze“.

**Betreiber in der Hauptnavigation (Version 0.133.0, F152).** „Betreiber“ steht jetzt auf der Ebene von Üben, Wörter, Ich, Verwaltung (Kinder-App `#tab-operator`, obere Leiste der Elternseiten `APP_NAV_OPERATOR` in parent.js), nur bei `profiles.is_operator`. Der Punkt in der zweiten Leiste der Verwaltung entfällt. Auf den Betreiber-Seiten ist „Betreiber“ der aktive Punkt. Bei 375 px kleinere Schrift (style.css). Keine Migration, keine Function.

**Ein Knopf „Sätze erzeugen“ (Version 0.134.1, F153).** Auf vokabeln.html ersetzt „Sätze erzeugen“ die Knöpfe „Beispielsätze ergänzen“, „Sätze übersetzen“ und „Satz-Vorrat erzeugen“. Unter dem Knopf steht, was fehlt und erzeugt wird („Wird erzeugt: 12 Hauptsätze, 3 Übersetzungen, Vorrat für 20 Wörter (je 3 Sätze)“; `satzPlan`/`satzPlanText` in rules.js). Fehlt nichts, gibt es keinen Aufruf. Alles Erzeugte kommt in eine gemeinsame Vorschau unter dem Knopf (Reiter Liste, `genProp`/`genPaint`): gruppiert in Hauptsätze, Übersetzungen und Vorrat (nur Betreiber; Eltern bekommen keinen Vorrat), Häkchen je Satz, „Ausgewählte speichern“. Hauptsatz/Übersetzung schreibt per `update` nur `example`/`example_de` des Worts (nichts sonst, mit Prüfung, dass das Wort nicht inzwischen einen anderen Satz hat), der Vorrat über `saveBankRow`. Klappt etwas nicht, steht es mit Fehlertext in der Vorschau und bleibt dort; Gespeichertes verschwindet. JSON-Import und der JSON-Weg für Sätze (Block Satz-Vorrat) sind unverändert. Ein Wort gilt ab `SATZ_VORRAT_MIN`=3 Vorratssätzen als versorgt. Kontingent und Freigabe `example_sentences` unverändert, Function `vokabeln-saetze` unverändert. Außerdem: Set löschen sagt „1 Wort“ im Singular.

**Konto ohne Zusatzknöpfe (Version 0.134.3).** Auf konto.html sind „Zur App“ und „Zur Verwaltung“ unter „Passwort ändern“ entfernt; den Weg zurück bieten die Hauptnavigation und die App-Leiste (alle Eltern, Einzelkonten und Betreiber haben die Rolle parent). Kinder-Hinweis und Link-Seiten behalten ihre Links. Reihenfolge der Bereiche: Familie (mit Konto-Code), Mein Tarif und Abo, Passwort ändern, Meine Daten, Konto löschen.

**Lernende: Kacheln anfangs zu (Version 0.136.0).** Auf admin.html sind alle Details jeder Personenkarte beim Laden eingeklappt (Sets, Lernpfad, Problemwörter und Übungstage), bei Kindern und Erwachsenen. Wer etwas aufklappt, behält es auch nach dem Neuzeichnen (`openPersons`). Der Lernpfad ist nur dann offen, wenn eine Entscheidung wartet (Rückmeldung „zu leicht/zu schwer“ oder Einstufungsvorschlag). „Problemwörter und Übungstage“ gibt es jetzt auch bei Erwachsenen; die Daten stammen aus `progress`, das die Seite für alle Personen des eigenen Kontos ohnehin lädt (RLS `can_manage`), es wird nichts Neues sichtbar. Die Datenschutz-Bestätigung steht außerhalb der Karten und bleibt sichtbar.

**Einheitliche Höhen (Version 0.137.0, F157).** Drei Stufen als Variablen in `style.css`: `--h-s` 40 px (Knöpfe, Felder, Chips in Tabellen, Kacheln und Kopfzeilen; auf Touch-Geräten 44 px), `--h-m` 48 px (Standard für Eingabefelder, Auswahlfelder und Knöpfe, nebeneinander immer gleich hoch), `--h-l` 60 px (Hauptaktion beim Üben: „Prüfen“, „Heute lernen“, Tippfeld in der Übung, „Noch eine Runde“). Die Höhen sind `min-height`, mehrzeilige Knöpfe wachsen weiter mit. Nur Höhen und Innenabstände geändert, keine Farben.

**Höhen auf Elementebene (Version 0.137.1, F157).** Die Standardhöhe gilt jetzt für die Elemente selbst (`:where(select, input…)` = M 48 px, in Tabellenzellen, Kacheln und Chips S 40 px, `button` mindestens S), damit auch von JavaScript erzeugte Felder (Pfad-Editor, Kacheln) ohne eigene Klasse passen; Klassenregeln überschreiben sie. Checkboxen, Radioknöpfe, Schieber, Dateifelder und Farbwähler sind ausgenommen. „Nicht mehr anzeigen“ (`.btn.small`) bricht nicht mehr um, die Aufklapp-Zeile „Welche fehlen noch?“ hat 44 px Tippfläche.

## F158a: Verben nach Mustern, Sätze, Vorlesen (0.138.0)
Die Startliste `docs/unregelmaessige-verben-entwurf.json` ist neu geordnet: Unit 1 Alltag (be, have, do, go …), danach nach Mustern: 2 alle Formen gleich, 3 -ought/-aught, 4 bis 6 zwei Formen gleich, 7 Vokalwechsel i–a–u, 8 und 9 Endung -n/-en (63 Verben). Jedes Verb hat einen Satz im Simple Past (`example`/`example_de`); der Satz im Present Perfect steht in `docs/unregelmaessige-verben-uebersicht.md` (zum Gegenlesen) und in `js/shared/verben.js` (Daten, wird erst mit dem Abgleich geladen). Die Liste ist von Claude geschrieben und von Stefan noch gegenzulesen; wer die alte Liste schon importiert hat, importiert sie nicht noch einmal (die Units haben sich geändert, die Wort-Ids hängen an der Unit). Neu in `rules.js`: `VERB_PATTERNS`, `verbPattern(en, past, participle)` (leitet die Familie aus den Formen ab, nichts wird gespeichert), `verbPatternHint`, `verbSpeech`. Nach der Antwort auf eine Verbkarte liest die App alle drei Formen vor („begin, began, begun“, bei „was / were“ beide), nicht während der Hörpause „Kann gerade nicht hören“; der Knopf „Anhören“ liest dann ebenfalls alle Formen. Keine Migration. Tests: `tests/verben.test.js`.

## F158b: Verbformen als eigene Übung (0.139.0)
Die Formen eines Verbs („went – gone“) sind jetzt eine eigene Übung mit eigenem Lernstand (`progress.direction = 'forms'`, `migration-verben-formen.sql`). Vorher ersetzte die Formen-Karte die Wort-Karte; „go = gehen“ wurde dann nicht mehr abgefragt. Jetzt: Erkennen und Schreiben fragen immer die Grundform ab (wie bei jeder Vokabel); sobald Erkennen Stufe `FORMS_FROM`=3 erreicht, kommen die Formen dran (`formsDue`, `formsCardDir`, `cardDirFor` in model.js). Bis Stufe `FORMS_TYPE_FROM`-1 wählt man aus vier Paaren („wie sing – sang – sung“), ab Stufe 3 tippt man beide Formen. Dieselben Stufen, Abstände und Langzeit-Checks wie beim Schreiben (`stepOf`, `rowDue`, `isCheck` gelten auch für „forms“); Punkte 12/6/0 (`POINTS.forms`), getippte Formen zählen für die Tagesaufgabe wie Schreib-Antworten (`countAnswer(dir, res, asRecall)`). Formen-Karten stehen in „Heute fällig“, Pfad-Runden und Tagesaufgabe (fällige Formen zählen als fällig); ist die Grundform-Karte desselben Worts fällig, kommt sie zuerst. Sterne, „gelernt“ und Lernpfad bleiben bei der Grundform. Die Wörterliste zeigt für Verben eine dritte Punktereihe „Formen“.
**Muster zeigen:** Neue Formen-Karten (Stufe ≤ 1) zeigen oben den Hinweis „Muster: i – a – u, wie sing – sang – sung“ (Familie aus `verbPattern`, Beispiel ein anderes Verb der Familie aus dem Set; bei Ausnahmen „Eine Ausnahme: Diese Formen lernt man einzeln.“). Nach jeder Antwort steht derselbe Hinweis unter der Lösung.
**Übergang:** Der einmalige Datenschritt in der Migration macht aus dem bisherigen Lernstand der Verben mit Formen den Lernstand der Formen (Schreiben, sonst Erkennen; alle Zähler); Grundform behält ihre Stufe. Ohne die Migration läuft die App weiter: Formen-Lernstand bleibt auf dem Gerät (Fehler 23514 beim Hochladen, `noFormsDir` in sync.js, zählt nicht als wartend) und wird beim nächsten Start erneut versucht. Der Antwortverlauf (F146) protokolliert Formen-Karten noch nicht (`ANSWER_LOG_DIRS`). Das Duell nimmt Verben wieder mit (nur Grundform). Tests: `tests/verben.test.js`, `supabase/tests/verben-formen.sql`.

## F158c: Abgleich mit der Verbenliste und Muster-Runde (0.140.0)
**Abgleich (Verwaltung > Vokabeln > Liste, Knopf „Unregelmäßige Verben erkennen“, für eigene Sets, braucht migration-verben.sql):** `verbMatches(words, IRREGULAR_VERBS)` (rules.js, Daten in `js/shared/verben.js`, 63 Verben mit Formen und je einem Satz im Simple Past und im Present Perfect) findet Wörter ohne Formen, deren Fremdwort (erste Alternative, ohne „to“) einer Grundform der Liste entspricht; Lückensätze und Wörter mit Formen zählen nicht (Wörter mit Formen werden nur gezählt). Gewählt ist die Unit des Filters oder das ganze Set. Die Treffer stehen mit Häkchen in einer Vorschau; „Ausgewählte übernehmen“ schreibt `past`/`participle` und, wo das Wort noch keinen Satz hat, den Satz im Simple Past mit Übersetzung. Die Sätze im Present Perfect liegen als Daten in `verben.js`, gehen aber noch nicht in den Satz-Vorrat (offen, eigener Schritt).
**Muster-Runde (Üben-Seite, „Muster-Runde“):** Übungsrunde (`PRACTICE_KINDS`, keine Stufen, keine Punkte, zählt wie die anderen Übungsrunden für Weg (c)) mit bis zu `PATTERN_ROUND`=10 Verben des gewählten Sets, deren Formen schon geübt werden (Stufe ≥ 1, gewählte Units), ab `PATTERN_MIN`=5 Verben. `patternCardsOf` nimmt die Verben abwechselnd aus den Familien (niedrige Stufen eher), so stehen keine zwei Verben derselben Familie nebeneinander und alle Muster kommen vor; Karten sind Formen-Karten (Paar wählen oder tippen je nach Stufe), nach der Antwort steht das Muster. Fehler kommen am Rundenende noch einmal. Hilfetext „Unregelmäßige Verben“ in `helpHtml` ergänzt. Tests: `tests/verben.test.js`.

**F158c, Nachtrag (0.140.0):** „Ausgewählte übernehmen“ schreibt zusätzlich beide Sätze: der Satz im Simple Past wird `example`/`example_de` (nur wo das Wort noch keinen Satz hat), der Satz im Present Perfect kommt in den Satz-Vorrat (`vocab_sentences` + `sentence_words`, `saveBankRow`); vorhandene Sätze (Feld oder Vorrat, nach Text verglichen) werden nicht angefasst und nicht doppelt angelegt, ohne Satz-Vorrat-Migration (42P01) bleiben nur die Formen. Das dürfen Eltern in eigenen Sets (RLS `can_edit_deck`), kein neues Recht. Nach einer Formen-Karte erscheint bevorzugt ein Satz, in dem eine der Formen steht (`verbSentencesFor`, rotiert mit `rowCount`, das jetzt auch die Formen zählt). Der Antwortverlauf (F146) protokolliert Formen-Karten wie Erkennen/Schreiben (Stufe vorher/nachher, Abstand, Dauer; weiterhin kein getippter Text): `migration-verben-formen.sql` erlaubt dafür `forms` in `answer_log.dir` (nur eine Prüfregel, keine neue Spalte, Datenschutztext unverändert); ohne diese Migration verwirft die App die Formen-Zeilen beim Hochladen und sendet den Rest weiter.

**F158c, Korrektur (0.140.1):** Die Migration senkt die Stufe der Grundform nicht mehr (auch gelernte Verben bleiben gelernt, Formen = Kopie); wer die erste Fassung schon eingespielt hatte, hat bei Verben mit Formen Schreiben höchstens auf Stufe 2 (nur lokaler Test, live nicht eingespielt). Muster-Runde: Gibt es in den Sets Verben mit Formen, aber noch keine `PATTERN_MIN`=5 geübten, steht der Eintrag mit Hinweis („startet, sobald du 5 Verben mit ihren Formen übst, schon n“) und ist gesperrt; ohne Verben mit Formen bleibt er ausgeblendet. `supabase/tests/verben-formen.sql` läuft auch auf einer schon migrierten Datenbank.

## F159: Vokabelliste mit aufklappbaren Details (0.141.1)
Auf vokabeln.html (Reiter Liste) hat jede Zeile nur noch Häkchen, Unit, Fremdsprache, Deutsch, Marken („Hinweis“, „Satz“, „Satz · DE fehlt“, „Verb“, „Lücke“) und die Knöpfe „Details ▾“ und „Archivieren“; dadurch ist kein seitliches Scrollen mehr nötig. Unter der Zeile klappen Hinweis, Beispielsatz, Satz auf Deutsch, Verb-Formen und Lückensatz auf (`wordInput`, `marksHtml`, `openDetails` in vokabeln.js; Speichern wie bisher beim Verlassen des Feldes, am Handy stehen die Felder untereinander). Neu: Filter „Was fehlt?“ (`missOk`: ohne Satz, Satz ohne Übersetzung, ohne Hinweis), „Alle Details öffnen/schließen“, Kopf-Häkchen „alle dieser Seite“, „Archivieren“ für die Auswahl (Leiste unter der Liste) sowie im Archiv Auswahl mit „Zurückholen“ und „Endgültig löschen“ (zwei Klicks, die Rückfrage nennt die Anzahl und die betroffenen Personen). Nebenbei: leeres Unit-, Fremdwort- oder Deutsch-Feld wird wieder zurückgesetzt (eine Prüfung war versehentlich auskommentiert). Keine Migration, keine Function.

## F163: Abwechslung in „Gemischt“ (0.143.0)
In der gemischten Wiederholung (Variante „Gemischt“, nicht im Lernpfad) kommen zwischendurch Einlagen: Hör-Diktat, Satz-Puzzle oder Paare finden, immer mit Wörtern dieser Runde (`extrasInsert` in rules.js, Test `tests/einlagen.test.js`). Eine Einlage je 5 Karten, höchstens 3, Runden unter 5 Karten bekommen keine; es kommt nur, was geht (kein Diktat ohne Sprachausgabe oder in der Hörpause, kein Puzzle ohne übersetzten Satz, Paare ab 4 verschiedenen Bedeutungen). Einlagekarten haben `extra: true`: keine Stufen, keine Wiederholung am Rundenende, nicht im Rundenergebnis und nicht im Tageszähler; Punkte über `countDictation`/`countPuzzle` mit denselben Tageszählern und Grenzen wie die Einzelübungen (`recordExtra` in session.js, Punkte in der Ergebnis-Pille). „Kann gerade nicht hören“ in einer Einlage pausiert die Hörübungen und streicht die übrigen Diktat-Einlagen. Schalter „Abwechslung in Gemischt“ im Profil, lokal je Person (`u.<uid>.extras`, Standard an), keine Migration. Antwortverlauf: Einlagen werden mit ihrer Art (`dictate`/`puzzle`) protokolliert.

**F163, Korrektur (0.143.1):** Der Inhalt einer Einlage wird erst gewählt, wenn sie dran ist (`extraResolve`), und nimmt nur Wörter, die in dieser Runde schon richtig beantwortet wurden (nie ein Wort, das noch als Karte oder Wiederholung kommt); passt nichts, entfällt die Einlage. Einlagen lassen „in Folge“ unverändert.
## F161: Unregelmäßige Verben und Konjugationstabellen für Spanisch, Französisch, Italienisch (0.144.0)
**Listen (F161a):** `js/shared/verben-sprachen.js` hat je Sprache 50 häufige unregelmäßige Verben im Aufbau der englischen Liste, plus deutsche Bedeutung als achtes Feld (`IRREGULAR_VERBS_BY_LANG`). Die zwei Formen sind hier die **Ich-Form im Präsens ohne Pronomen** und das **Partizip** (tengo – tenido, vais – allé, vado – andato); sie liegen wie beim Englischen in `vocab.past`/`vocab.participle`. `VERB_FORMS_INFO` (rules.js) hat die Beschriftungen je Sprache (Karte, Platzhalter, KI-Anweisung, Beispiel), `verbListFor` liefert die Liste. Die Formen-Karte, die Auswahlkarte und der Abgleich arbeiten sprachabhängig: Muster (sing – sang – sung) und die „regelmäßig gebildete“ Falschform gibt es nur im Englischen, die Muster-Runde nur für Englisch. `verbMatches` findet auch reflexive Verben („irse“, „se mettre“, „mettersi“) und setzt „me“/„mi“ vor die Ich-Form (Sätze der Liste bleiben dann leer); `verbSentencesFor` erkennt Formen mit Akzent und Apostroph. Übersichten zum Gegenlesen: `docs/unregelmaessige-verben-es.md`, `-fr.md`, `-it.md` (erzeugt mit `tools/konjugation/uebersicht.py`).
**Tabellen (F161b):** `js/data/konj-es.js`, `konj-fr.js`, `konj-it.js` setzen `window.CONJ_DATA.<sprache> = { infinitiv: { pres, perf, impf, fut, indef }, … }`; jede Zeit hat genau 6 Formen (ich, du, er/sie, wir, ihr, sie) ohne Pronomen, das Perfekt mit Hilfsverb und Alternativen für Geschlecht („est allé / est allée“, „sono andato / sono andata“), Indefinido nur Spanisch. `CONJ_TENSES`, `CONJ_PERSONS`, `conjFor(lang, en)`, `conjShow(lang, i, form, refl)` stehen in rules.js (rein, getestet), `loadConj`/`conjAttach` in `js/shared/konj.js` (lädt die Datei erst bei Bedarf, sw.js hält sie offline bereit). Anzeige als aufklappbare Tabelle mit Reitern je Zeit: Kinder-App nach der Antwort bei Verben mit Formen und in der Wörterliste, Eltern in den Details der Vokabelliste. Neue Zeit oder Sprache: Eintrag in `CONJ_TENSES` und in `tools/konjugation/erzeugen.py`, Datei neu erzeugen, abgleichen.
**Erzeugen und prüfen:** `python3 tools/konjugation/erzeugen.py` schreibt die drei Dateien aus den Regeln und Ausnahmen im Skript (nichts von Hand ändern). `tools/konjugation/pruefen.py` gleicht alle Formen mit dem Python-Paket verbecc (LGPL-3.0, nur Prüfwerkzeug, nichts davon im Repo) ab: `python3 -m venv /tmp/v && /tmp/v/bin/pip install verbecc && /tmp/v/bin/python tools/konjugation/pruefen.py`. Stand: 3900 Formen, 0 Abweichungen; bewusste Ausnahmen (z. B. „elegido“ statt „electo“, Italienisch „sono salito“ mit essere) stehen mit Grund in `AKZEPTIERT`. Keine Migration, keine Function. Tests: `tests/verben-sprachen.test.js`.
## F162: Konjugieren üben (0.145.0)
Neue Übung „Konjugieren“ (Üben-Seite, Liste „Mehr“): Karte „andare – wir (noi)“, gefragt wird die Form einer Person im Präsens. Bis Stufe 2 der Zeit wählt man aus vier Formen derselben Tabelle, ab Stufe 3 tippt man (Akzente nachsichtig wie beim Schreiben, `judge`). Nach einem Fehler steht die ganze Tabelle da, die gefragte Person fett; die richtige Form wird vorgelesen. Eine Runde mischt Verben und Personen (höchstens 10 Karten, schwächere Stufen öfter, bei wenigen Verben dieselben Verben mit anderen Personen); falsche Karten kommen am Rundenende noch einmal.
**Lernstand:** eigene Zeile je Verb und Zeit (`progress.direction = 'conj_pres'`, `migration-konjugation.sql`, Prüfregel `conj_<Zeit>`), Stufen und Termine wie beim Schreiben, Stufe 6 kommt als Langzeit-Check. Sterne, „gelernt“ und Lernpfad bleiben bei der Grundform. Ein Verb ist dran, sobald die Grundform beim Erkennen mindestens Stufe 3 hat (wie bei den Verbformen). Punkte 10/5/0, getippte Antworten zählen als Schreib-Antworten für die Tagesaufgabe. Nicht im Antwortverlauf (F146). Ohne die Migration bleibt der Stand auf dem Gerät (wie bei den Formen).
**Weitere Zeiten:** in `CONJ_PRACTICE` (rules.js) die Zeit auf `open: true` setzen, sonst nichts (keine Migration, kein neuer Code); die Daten liefert F161b (alle Zeiten sind dort schon vorhanden).
**Daten:** die Tabellen kommen aus F161b (`conjFor(lang, en)`, `conjShow`, `loadConj`, Dateien `js/data/konj-<sprache>.js`, nachgeladen); der Knopf erscheint, sobald die Daten der Sprache da sind und ein Verb eine Tabelle hat. Beim Tippen darf das Pronomen davorstehen („yo voy“, „j'ai“). Spanisch kennt zusätzlich das Indefinido.

**F162, Korrektur (0.146.1):** Ein Verb steigt pro Runde höchstens eine Stufe, und nur, wenn alle seine Karten (Personen) im ersten Versuch richtig waren (`conjVerbStep` in rules.js, `conjAnswer` in session.js). Bei einem Fehler gilt die übliche Rückstufung einmal (nur „fast richtig“: Stufe bleibt). Die Stufe wird erst gespeichert, wenn alle Karten des Verbs beantwortet sind; Punkte und Tageszähler gibt es für jede Antwort. Der Termin ergibt sich aus der neuen Stufe, eine zweite Runde am selben Tag nimmt das Verb nicht noch einmal. Der Hinweis am Knopf zeigt ein Beispiel der Sprache des Sets („aller – wir → allons“, `conjExampleText`).

## F165: Wort antippen und die deutsche Bedeutung sehen (0.147.0)
Tippt man in einem Beispielsatz, in einer Geschichte oder in der Wörterliste auf ein Wort, wird es wie bisher vorgelesen und zusätzlich zeigt eine kleine Blase direkt darüber die Bedeutung („cats = Katze · Form von „cat““). Bei Übungskarten erscheint die Blase erst nach der Antwort (davor wird nur vorgelesen), damit sie nichts verrät. Die Blase passt sich dem Bildschirmrand an, ist für Screenreader ein `role="status"` und schließt sich mit Esc, Tipp woanders oder Scrollen. Ohne Sprachausgabe bleiben Wörter mit Bedeutung antippbar.
**Quellen, in dieser Reihenfolge:** (1) Wörter aus den Sets der Person (auch alle Alternativen, Verbformen `past`/`participle`), (2) Formen aus den Konjugationstabellen (ES/FR/IT), (3) das Wörterbuch je Sprache. Dazu: Mehrzahl und -s-Form finden das Grundwort (Hinweis „Form von …“), im Französischen/Italienischen wird der Artikel-Apostroph abgetrennt (l’amico), mehrteilige Einträge („next to“, „he ido“) gewinnen vor Einzelwörtern. Gibt es nichts, wird nur vorgelesen, keine leere Blase. Lückensätze zählen nicht als Quelle. Regeln: `glossBuild/glossConj/glossLookup/glossMissing/glossClean` in rules.js.
**Wörterbuch (`migration-woerterbuch.sql`, Tabelle `word_gloss(lang, form, de)`):** eine Zeile je Sprache (zwei Buchstaben) und Wortform in Kleinbuchstaben, höchstens 80 Zeichen Bedeutung, keine Personendaten. Lesen dürfen alle Angemeldeten, schreiben nur der Betreiber. Die Kinder-App lädt es je Sprache der sichtbaren Sets (`refreshGloss`, `js/app/gloss.js`) und legt es für offline auf dem Gerät ab. Ohne die Migration funktioniert alles wie vorher (nur Wörter der Sets).
**Füllen (nur Betreiber):** In „Daten ergänzen“ (vokabeln.html) steht, wie viele Wörter der Texte des Sets (Beispielsätze, Vorrat, Geschichten) noch keine Bedeutung haben. Nur die fehlenden gehen an Claude (`vokabeln-saetze`, Modus `woerterbuch`, mit dem Satz als Zusammenhang, höchstens 120 je Aufruf, 600 je Lauf, die häufigsten zuerst; Namen und Unsicheres bleiben leer), das Ergebnis steht mit Häkchen in der gemeinsamen Vorschau und wird nach „Übernehmen“ ohne Überschreiben gespeichert. JSON-Weg: die Exportdatei enthält `woerterbuch_fehlt` und eine Anweisung, die Antwortdatei darf `woerterbuch: [{form, de}]` enthalten (Feld optional, ältere Antwortdateien lesen weiter). Tests: `tests/woerterbuch.test.js`.
**Deploy:** Migration `migration-woerterbuch.sql`, Function `vokabeln-saetze`. Offen (eigene Entscheidung): ob später auch die Wörter der Konjugationstabellen im Wörterbuch stehen sollen (heute werden sie aus den Tabellen berechnet, nur für Verben im eigenen Set).
