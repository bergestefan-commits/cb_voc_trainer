# Vokabelheft – aktueller Stand

Stand: 5. Dezember 2026, nach **Phase 1** aus `KONZEPT.md` (Lernstand pro Richtung, Multiple Choice, Wiederholung am Rundenende, Hinweisfeld, Fixes 8 und 21) und der **Ergänzung „Richtung bei Heute fällig wählbar“**.
Vorher: Branch `main`, letzter Merge „bypass of 1.000 rows“ (PR #8).
Grundlage ist der tatsächliche Code (`index.html`, `admin.html`, `sw.js`, Edge Function) und alle SQL-Dateien, nicht nur README und Kommentare.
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
 iPad / Browser (PWA)                      Supabase (Region Frankfurt)                 Anthropic
 ┌───────────────────────────┐   HTTPS    ┌──────────────────────────────┐   HTTPS   ┌─────────────┐
 │ index.html  (Kinder-App)  │──────────▶│ Auth (E-Mail + Passwort/PIN)  │           │ Claude-API  │
 │ admin.html  (Verwaltung)  │           │ PostgREST: Tabellen, View, RPC│           │             │
 │ sw.js       (Offline)     │           │ Postgres mit RLS              │           │             │
 │ localStorage (Cache+Queue)│──────────▶│ Edge Function „vokabeln-foto“ │─────────▶│             │
 └───────────────────────────┘           └──────────────────────────────┘           └─────────────┘
          ▲
          │ statische Dateien
   GitHub Pages (eigene Domain über CNAME)
```

- **Hosting:** GitHub Pages, Branch `main`, Root-Verzeichnis. Eigene Domain über die Datei `CNAME`. Kein Build-Schritt, kein Paketmanager, kein Framework. Deploy = Push.
- **Backend:** Supabase (Postgres + Auth + Edge Functions). Der Browser spricht nur mit Supabase. Es gibt keine weiteren Drittanbieter-Anfragen aus dem Browser (keine CDNs, Fonts, Analytics).
- **KI:** Nur die Edge Function `vokabeln-foto` ruft serverseitig die Claude-API auf (Modell `claude-opus-5-5`). Der API-Schlüssel liegt als Supabase-Secret, nie im Repository.

### Dateien

| Datei | Aufgabe |
|---|---|
| `index.html` | Kinder-App: Login, Üben (Erkennen per Multiple Choice, Abrufen per Tippen), Wortliste, Profil mit Rangliste. Ein Inline-Skript (IIFE), ca. 700 Zeilen JS. |
| `admin.html` | Verwaltung: Sets anlegen/umbenennen/löschen, Kinder-Übersicht mit Set-Zuweisung und Stufenbalken pro Richtung, „Neue pro Tag“, Ranglisten-Schalter, Import (JSON und Foto), Wörtertabelle mit Hinweisfeld. |
| `config.js` | Setzt `window.VOKABELHEFT_CONFIG` mit Supabase-Adresse, öffentlichem (publishable/anon) Schlüssel und `emailDomain`. Der Schlüssel ist absichtlich öffentlich; Schutz kommt aus RLS. |
| `style.css` | Gemeinsames Aussehen beider Seiten. |
| `sw.js` | Service Worker: erst Netz, sonst Cache, nur für eigene Dateien (gleicher Origin, GET). Supabase-Anfragen werden nicht angefasst. Cache-Name `vokabelheft-db-v11`. |
| `manifest.webmanifest`, `icon-*.png` | PWA-Installation („Zum Home-Bildschirm“). |
| `lib/supabase.js` | Supabase-JS-Client v2.117.3, lokal abgelegt (minifiziert). |
| `supabase/schema.sql` | Komplettes Schema inkl. RLS, Trigger, View, Belohnungstabellen. Idempotent. |
| `supabase/seed.sql` | 131 Englisch-Vokabeln Unit 1–6. Wiederholbar (Upsert). |
| `supabase/migration-karteikasten.sql` | Einmalig: Stufen 0–6 erlauben, Spalte `profiles.new_per_day`. |
| `supabase/migration-belohnungen.sql` | Einmalig: `practice_days`, `app_settings`, `ranking()`. Inhalt identisch mit dem Ende von `schema.sql`. |
| `supabase/migration-richtungen.sql` | Einmalig (Phase 1): Spalte `progress.direction`, neuer Primärschlüssel, Verdopplung des bisherigen Lernstands, `box` Default 0, `vocab.hint`, angepasste View. Derselbe Block steht auch in `schema.sql`. |
| `supabase/functions/vokabeln-foto/index.ts` | Edge Function (Deno): Foto → Vokabelliste über Claude. |
| `README.md` | Einrichtungsanleitung für die Eltern (Deutsch). |
| `CLAUDE.md` | Hinweise für KI-Assistenten, die am Code arbeiten. |
| `docs/STAND.md`, `docs/KONZEPT.md` | Dieses Dokument und das Konzept für die Phasen 1–3. |
| `vocab.json`, `ANLEITUNG.md` | **Altlasten** aus der früheren Offline-Version (Netlify, ohne Datenbank). Werden nicht mehr geladen. |

### Datenflüsse

| Was | Von → nach | Wann |
|---|---|---|
| Login (Benutzername + `@<emailDomain>`, PIN als Passwort) | Browser → Supabase Auth | beim Anmelden |
| Profil, Sets, Vokabeln, eigener Lernstand, eigene Übungstage | Supabase → Browser → localStorage | beim Start, beim Zurückkehren in die App, per Knopf „Neue Vokabeln laden“ |
| Ergebnis jeder Antwort (Richtung, Stufe, Zähler, Zeitpunkt) | Browser → localStorage-Warteschlange → Supabase `progress` (Upsert) | 1,5 s nach der Antwort, beim Verlassen der App, bei „online“ |
| Tageswerte (Wörter, Punkte, Tagesaufgabe) | Browser → Warteschlange → Supabase `practice_days` | wie oben |
| Rangliste | Supabase `ranking()` → Browser | beim Öffnen von „Ich“ |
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
| | **PK (`user_id`, `deck_id`)** | |

Beim Ausführen von `schema.sql` bekommt jedes Kind ohne Zuweisung einmalig `englisch`.

**`vocab`** – Vokabeln

| Spalte | Typ | Bemerkung |
|---|---|---|
| `id` | text, **PK** | Stabiler Slug: `"u" + slug(unit) + "-" + slug(en)`, bei Kollision `-2`, `-3` … (global über alle Sets eindeutig). Lernstand hängt an dieser id. |
| `deck` | text, not null, Default `'englisch'` → `decks(id)` on update cascade (kein on delete → Set mit Wörtern lässt sich nicht löschen) | |
| `unit` | text, not null | Freitext, meist eine Zahl |
| `en` | text, not null | **Wort in der Fremdsprache des Sets** (heißt aus historischen Gründen `en`, auch bei Französisch). Alternativen mit ` / ` getrennt. |
| `de` | text, not null | Deutsche Bedeutung |
| `hint` | text, null | Optionaler Hinweis bei mehrdeutigem Deutsch (z. B. „zum Sitzen“ bei „Bank“). Nur beim Abrufen unter dem deutschen Wort sichtbar. |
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
| `new_per_day` | smallint, not null, Default 10, check 0–50 | Neue Wörter pro Tag (pro Kind, über alle Sets zusammen) |
| `created_at` | timestamptz | |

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
| `updated_at` | timestamptz | vom Client beim Hochladen gesetzt |
| | **PK (`user_id`, `word_id`, `direction`)** | Keine Zeile = Stufe 0 |

Migration (Phase 1): Jede bisherige Zeile wurde `recall` (Stufe und Zähler bleiben), dazu kam eine `recognize`-Zeile mit derselben Stufe, Zählern 0 und demselben `last_seen`.

**`practice_days`** – eine Zeile pro Kind und lokalem Kalendertag

| Spalte | Typ | Bemerkung |
|---|---|---|
| `profile_id` | uuid → `profiles(id)` on delete cascade | (Achtung: verweist auf `profiles`, nicht wie `progress` auf `auth.users`) |
| `datum` | date | Lokales Datum des Geräts |
| `words` | integer ≥ 0 | geübte Wörter an dem Tag (inkl. freies Üben) |
| `points` | integer ≥ 0 | Punkte inkl. Tagesbonus |
| `qualified` | boolean | Tagesaufgabe geschafft → zählt für die Serie |
| `updated_at` | timestamptz | |
| | **PK (`profile_id`, `datum`)** | |

**`app_settings`** – genau eine Zeile

| Spalte | Typ | Bemerkung |
|---|---|---|
| `id` | boolean, **PK**, Default true, check (`id`) | erzwingt eine einzige Zeile |
| `ranking_enabled` | boolean, Default false | Rangliste an/aus |

**View `progress_overview`** (security_invoker, gilt also mit den Rechten des Aufrufers): pro Kind `user_id, display_name, username, words_mastered (Wörter mit Abrufen auf Stufe 6), words_seen (Wörter mit irgendeinem Lernstand), last_practice (max last_seen)`. Die Verwaltung nutzt davon nur Name, Benutzername und „zuletzt geübt“.

### Beziehungen

```
auth.users 1─1 profiles 1─n practice_days
auth.users 1─n progress n─1 vocab n─1 decks
auth.users 1─n deck_access n─1 decks
```

### Set, Unit, Sprache

- Die **Sprache** ist eine Eigenschaft des **Sets** (`decks.lang`, `decks.lang_name`). Ein Set hat genau eine Fremdsprache; die andere Seite ist immer Deutsch.
- Eine **Unit** ist nur ein Textfeld an der Vokabel. Units existieren implizit dadurch, dass Wörter denselben `unit`-Wert im selben Set haben. Unit „3“ in Set A und Unit „3“ in Set B sind unabhängig voneinander (die App filtert immer zuerst nach Set). Units haben weder Namen noch Reihenfolge noch Einstellungen; sortiert wird numerisch (`parseFloat`), nicht-numerische Units kommen danach alphabetisch.
- Hierarchie also: **Set (Sprache) → Unit (Text) → Vokabel → zwei Richtungen**. Sichtbarkeit wird pro Set und Person gesteuert, nicht pro Unit.

### Zugriffsregeln (RLS) im Klartext

Alle Tabellen haben RLS an. Nicht angemeldete Besucher (`anon`) bekommen auf keine Tabelle, die View oder `ranking()` Rechte.

| Tabelle | Lesen | Schreiben |
|---|---|---|
| `decks` | Angemeldete sehen nur Sets, die ihnen zugewiesen sind; Admin sieht alle (`can_see_deck`) | nur Admin (anlegen, ändern, löschen) |
| `deck_access` | eigene Zuweisungen; Admin alle | nur Admin |
| `vocab` | nur Wörter aus sichtbaren Sets; Admin alle | nur Admin |
| `profiles` | eigenes Profil; Admin alle | Kinder **gar nicht** (auch nicht Rolle oder Namen). Admin darf alle ändern (update). Kein insert/delete per API, Anlage nur über Trigger. |
| `progress` | eigene Zeilen; Admin alle | jedes Kind nur eigene Zeilen (insert/update/delete). Admin schreibt hier nicht. (Phase 1 hat daran nichts geändert; die Regeln prüfen nur `user_id`.) |
| `practice_days` | eigene Zeilen; Admin alle | jedes Kind nur eigene Zeilen (insert/update/delete) |
| `app_settings` | alle Angemeldeten | nur Admin (update) |

Wichtig: Die Datenbank prüft nur, **wem** eine Zeile gehört, nicht ob die Werte plausibel sind. Ein Kind könnte über die API seine eigenen Stufen und Punkte beliebig setzen (siehe Abschnitt 9).

### Funktionen und Trigger

| Name | Art | Was sie tut |
|---|---|---|
| `is_admin()` | SQL, security definer | true, wenn das eigene Profil die Rolle `admin` hat. Security definer, damit die Prüfung nicht an RLS hängt. Wird auch von der Edge Function per RPC aufgerufen. |
| `can_see_deck(d)` | SQL, security definer | true, wenn Admin oder Eintrag in `deck_access` für dieses Set. |
| `handle_new_user()` + Trigger `on_auth_user_created` | nach Insert in `auth.users` | legt das Profil an: `username = lower(Teil vor @)`, `display_name = initcap(username)`, Rolle `kid`. |
| `ranking()` | SQL, security definer, nur für `authenticated` | Liefert für **alle Kinder** `display_name, points (gesamt), week_points (heute und 6 Tage davor, nach Server-Datum), is_me`, sortiert nach Wochenpunkten, dann Gesamtpunkten, dann Name. **Nur wenn `ranking_enabled`**, sonst leere Liste. Gibt keine anderen Daten heraus. |

Benutzerkonten werden von Hand im Supabase-Dashboard angelegt (`<benutzername>@<emailDomain>`, PIN als Passwort, Selbstregistrierung aus, keine E-Mail-Bestätigung). Admin-Rolle per SQL-Update.

---

## 3. Funktionen aus Kindersicht

### Bildschirme

| Bildschirm | Inhalt |
|---|---|
| **Anmelden** | Benutzername + PIN. Ohne Internet: Hinweis „Zum Anmelden brauchst du Internet“. Login bleibt danach gespeichert. |
| **Laden** | „Lade deine Vokabeln …“. Hat das Kind kein Set: „Dir ist noch kein Vokabelset zugewiesen. Frag deine Eltern.“ mit Abmelde-Knopf. |
| **Üben** (Startseite, Reiter „Üben“) | Belohnungsleiste (Flamme mit Serie, Punkte, Sterne x/y, Tagesaufgabe mit Fortschritt). Set-Auswahl (nur bei mehr als einem Set; zeigt „· N fällig“ je Set, gezählt in Wörtern). Zahlen: heute fällig (Wörter mit mindestens einer fälligen Richtung) / im Kasten / gelernt / noch neu. Bereich **„Heute fällig“ mit drei Knöpfen**: „Schreiben: N fällig“ (Deutsch → Fremdsprache), „Erkennen: N fällig“ (Fremdsprache → Deutsch), „Gemischt: N fällig“ (beide Richtungen). Leere Varianten sind ausgegraut („nichts fällig“), die zuletzt gewählte ist grün hervorgehoben (Standard: Gemischt). Darunter „Neue Wörter lernen“. Bereich „Frei üben“ mit Unit-Auswahl (Checkboxen inkl. „Alle Units“, mit Wortzahl und Sternen je Unit). Einmaliger Hinweis zur Übernahme von Lernstand aus der alten Version. Den Umschalter Schreiben/Karteikarten gibt es nicht mehr. |
| **Übungsrunde** | „Beenden“, Zähler („Wiederholen · 3 von 20“, bei Wiederholungen „Nochmal · …“), Fortschrittsbalken, Karte, dann je nach Richtung vier Antwortknöpfe oder ein Eingabefeld. |
| **Ergebnis** | „x / n“ (nur Erstversuche), Lob abhängig von der Quote (100 %, ≥ 70 %, ≥ 40 %, darunter), Belohnungen dieser Runde als Plaketten, Liste der beim ersten Versuch nicht richtigen Wörter, „Noch eine Runde“ / „Weiter wiederholen (N)“ / „Noch mehr neue Wörter“ (nur wenn noch etwas da ist), „Zurück“. |
| **Wörter** (Reiter) | Alle Wörter des aktuellen Sets, gruppiert nach Unit, mit Sternen pro Unit, Hinweis in Klammern hinter dem Deutschen und **zwei Punktreihen** pro Wort: oben Erkennen, unten Schreiben (je 6 Punkte = Stufe; Tooltip „erkennen: Stufe n, heute fällig“ usw.). Filter nach Unit. |
| **Ich** (Reiter) | Anzeigename, Benutzername, Speicherstatus, „Neue Vokabeln laden“, „Verwaltung“ (nur Admin), „Abmelden“. Rangliste der letzten 7 Tage, wenn eingeschaltet. |

Oben rechts steht immer eine Statusanzeige: „gespeichert“ oder „N wartet auf Internet“.

### Rundenarten

Die Richtung der Karte bestimmt die Antwortform. Es gibt keinen Modus-Schalter mehr.

| Art | Welche Karten | Wie viele | Reihenfolge | Wirkung |
|---|---|---|---|---|
| **Heute fällig** | fällige Karten des aktuellen Sets, **unabhängig von der Unit-Auswahl**, je nach gewählter Variante: **Schreiben** = nur Abrufen-Karten, **Erkennen** = nur Erkennen-Karten, **Gemischt** = eine Karte pro Wort; ist ein Wort in beiden Richtungen fällig, kommt **Abrufen** dran. | max. 20 pro Runde (in jeder Variante) | die 20 am längsten überfälligen (bei Gleichstand niedrige Stufe zuerst), dann gemischt | ändert Stufe, gibt Punkte |
| **Neue Wörter lernen** | **Erkennen**-Karten für Wörter mit Erkennen-Stufe 0 aus den gewählten Units, die heute noch nicht dran waren | bis zum Tageslimit (`new_per_day` minus heute schon eingeführte) | Buchreihenfolge (`sort`) | ändert Stufe, gibt Punkte |
| **Frei üben** | **Abrufen**-Karten (Tippen) für alle Wörter der gewählten Units | 10 | gewichteter Zufall, Gewicht `2^(6 − Abrufen-Stufe)` (neu = 64, gelernt = 1) | **ändert nichts** an Stufe/Datum, keine Punkte, keine Wiederholung am Rundenende, zählt aber für die Tagesaufgabe |

### Erkennen: Multiple Choice

- Karte zeigt das Fremdwort („Was heißt das auf Deutsch?“) und sofort „▶ Anhören“.
- Bis zu **4 deutsche Antworten** (Knöpfe, auf dem Handy untereinander, sonst 2 × 2), plus „Weiß ich nicht“ (= falsch). Tastatur: Ziffern 1–4 wählen, Enter = weiter.
- **Ablenker** (`choicesFor`): aus demselben Set, zuerst aus derselben Unit, dann aus anderen Units. Ausgeschlossen werden:
  - das Wort selbst,
  - Wörter, deren deutsche Bedeutungen sich mit denen des Worts oder eines schon gewählten Ablenkers überschneiden. Bedeutungen = deutscher Text getrennt an `,` `;` `/`, ohne Klammerzusätze, Satzzeichen und führenden Artikel (der/die/das/ein/eine …), kleingeschrieben. „die Küche“ und „Küche (Raum)“ gelten also als gleich.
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
4. Am Ende: Ergebnisseite. Bei „Heute fällig“ wird geprüft, ob in **keinem** Set mehr eine Karte fällig ist (→ Tagesaufgabe). Sterne vorher/nachher werden verglichen; neue Sterne oder ein Serien-Meilenstein lösen eine Animation aus.
5. „Beenden“ bricht ab; bereits beantwortete Karten sind gespeichert.

### Antwortprüfung (nur Abrufen)

Normalisierung (`norm`) von Eingabe und Lösung:
- Kleinschreibung; typografische Apostrophe (’ ‘ ` ´) werden zu `'`.
- Satzzeichen `. ! ? ; : " …` werden zu Leerzeichen; Kommas vereinheitlicht („a,b“ = „a, b“), Komma am Ende entfernt; mehrfache Leerzeichen zusammengefasst.
- **Nur bei Sets mit Sprachcode `en…`:** `color→colour`, `favorite→favourite`, `mom→mum`; Kurzformen werden ausgeschrieben (i'm, you're, we're, they're, it's, what's, here's, that's, she's, he's, don't, isn't, aren't, can't→cannot, let's). „I'm“ und „I am“ sind damit gleich.
- **Nicht** normalisiert: Akzente/Umlaute, Bindestriche, Artikel. Groß/Klein ist egal.

Bewertung (`judge`):
- Leere Eingabe → falsch.
- Mögliche Lösungen: der ganze `en`-Text **und** jede durch ` / ` getrennte Alternative.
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
- Gelesen wird nur die **erste** Alternative des Fremdwortes, nie das Deutsche.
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
| 6 | gelernt | nie wieder |

Konstanten im Code: `INTERVAL_DAYS = {1:1, 2:3, 3:7, 4:14, 5:30}`, `LEARNED = 6`, `RECALL_FROM = 2`, `MAX_REPEAT = 2`.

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
- Eine Karte (Wort + Richtung) ist fällig, wenn: Zeile vorhanden **und** Stufe 1–5 **und** `heute ≥ Tag(last_seen) + Intervall(Stufe)`, beim Abrufen zusätzlich **Erkennen ≥ 2**. Fehlt `last_seen`, ist die Karte sofort fällig.
- Stufe 0 und 6 sind nie fällig.
- Die Zahl „heute fällig“ und „Gemischt“ zählen **Wörter** (mindestens eine Richtung fällig), „Schreiben“ und „Erkennen“ die Karten ihrer Richtung. Nach der Migration sind meist beide Richtungen gleichzeitig fällig; „Gemischt“ und „Schreiben“ erledigen dann durch die Abdeckungsregel beide auf einmal.

### Limit für neue Wörter

- `profiles.new_per_day` (Default 10, 0–50), vom Admin pro Kind einstellbar. Gilt **pro Kind über alle Sets zusammen**.
- Gezählt wird lokal im Gerät (`u.<uid>.newday` = `{day, ids[]}`): jedes Wort, das in einer „Neue Wörter“-Runde beim ersten Versuch beantwortet wurde. Am nächsten Kalendertag beginnt die Zählung neu.
- Wörter, die heute schon eingeführt wurden, kommen heute nicht noch einmal in den Neu-Pool.
- Neue Wörter kommen nur aus den **ausgewählten Units**. Gespeichert werden seit Phase 1 die **abgewählten** Units; neu importierte Units sind dadurch automatisch ausgewählt (Fix 8).

### Freies Üben

- 10 Abrufen-Karten aus den gewählten Units, Gewicht `2^(6 − Abrufen-Stufe)`.
- Ändert keine Stufe, keinen Zähler, kein Datum. Keine Punkte, keine Wiederholung am Rundenende. Zählt aber als geübtes Wort für die Tagesaufgabe (10 Wörter).

---

## 5. Belohnungssystem

Alle Werte sind Konstanten oben im Skript von `index.html`.

| Belohnung | Regel | Schwellen | Wo gespeichert / berechnet | Ebene |
|---|---|---|---|---|
| **Punkte** | richtig +10, fast richtig +5, falsch 0, **in beiden Richtungen gleich**. Nur bei „Heute fällig“ und „Neue Wörter“, nur beim ersten Versuch (nicht bei Wiederholungen am Rundenende). | `POINTS = {ok:10, near:5, no:0}` | pro Tag in `practice_days.points` (lokal `days`, dann Upload). Summe = alle Tage. | **gesamt** (alle Sets zusammen) |
| **Tagesbonus** | +50 Punkte, sobald die Tagesaufgabe geschafft ist (einmal pro Tag) | `DAY_BONUS = 50` | in `practice_days.points` eingerechnet, `qualified = true` | gesamt |
| **Tagesaufgabe** | geschafft, wenn **(a)** an dem Tag ≥ 10 Karten beantwortet wurden (jede Rundenart, auch frei; Wiederholungen am Rundenende zählen nicht) **oder (b)** eine „Heute fällig“-Runde mit mindestens einer Antwort endet und danach in **keinem** Set mehr eine Karte (egal welche Richtung) fällig ist | `DAY_MIN_WORDS = 10` | `practice_days.qualified` | gesamt |
| **Serie (Flamme)** | Anzahl aufeinanderfolgender Tage mit Tagesaufgabe, rückwärts ab heute; ist heute noch nicht geschafft, ab gestern (Serie bleibt bis Mitternacht sichtbar). Flamme leuchtet, wenn heute geschafft. | – | wird bei jeder Anzeige aus `days` berechnet, nicht gespeichert | gesamt |
| **Meilenstein-Animation** | wenn die Serie durch die Tagesaufgabe genau 7, 30 oder 100 erreicht | `MILESTONES = [7, 30, 100]` | nur Anzeige | gesamt |
| **Sterne pro Unit** | 0–3 Sterne nach der **niedrigsten Abrufen-Stufe** aller Wörter der Unit: ≥ 2 → 1 Stern, ≥ 4 → 2 Sterne, = 6 → 3 Sterne. Ein einziges Wort ohne Abrufen-Stufe heißt 0 Sterne. (Phase 1: Abrufen statt der früheren einzigen Stufe; durch die Migration ändern sich bestehende Sterne nicht. Die neue Sterne-Regel aus `KONZEPT.md` Teil B kommt in Phase 2.) | `STAR_LEVELS = [2, 4, 6]` | immer live aus `progress` berechnet, nicht gespeichert | **Unit**; die Summe oben („★ x / y“) gilt für das **aktuelle Set** (y = Units × 3) |
| **Stern-Animation** | neue Sterne in einer Runde (Vergleich Rundenbeginn/-ende) | – | nur Anzeige | Unit |
| **Rangliste** | Liste aller Kinder mit Anzeigename und Punkten der letzten 7 Tage (Server-Datum, heute + 6 Tage), eigenes Kind hervorgehoben. Standardmäßig **aus**, Admin schaltet sie ein. | – | `ranking()` aus `practice_days`, Schalter in `app_settings` | gesamt, über alle Kinder |

Animationen sind reines CSS, respektieren „Bewegung reduzieren“, verschwinden nach 2,8 s oder per Tipp. Pro Runde gibt es höchstens eine Animation (Meilenstein hat Vorrang vor Sternen).

Es gibt keine Belohnungen auf Set-Ebene (kein „Set abgeschlossen“) und keine Abzeichen. Der Umbau auf drei Ebenen (Unit / Set / gesamt) ist Phase 2. Die Verwaltung zeigt pro Kind Serie und Gesamtpunkte (gleiche Rechenregel wie in der App).

---

## 6. Admin-Seite (`admin.html`)

Zugang: eigene Anmeldung mit Benutzername **oder** voller E-Mail und Passwort. Ist das Profil nicht `admin`, erscheint „Kein Zugriff“. Die eigentliche Absicherung macht RLS.

### Funktionen

**Vokabelsets**
- Tabelle aller Sets mit editierbarem Namen, Sprache (`lang_name`), Sprachcode (`lang`) und Wortzahl. Speichern beim Verlassen des Felds.
- Neues Set: Name, Sprache, Sprachcode → id = Slug des Namens (eindeutig gemacht), `sort` = bisheriges Maximum + 1.
- Löschen: nur wenn das Set keine Wörter hat, mit Doppelklick-Bestätigung („Wirklich?“). Zuweisungen werden mitgelöscht.

**Kinder**
- Schalter „Rangliste für die Kinder anzeigen“ (`app_settings.ranking_enabled`).
- Pro Kind: Anzeigename (editierbar), Benutzername, **zwei Stufenbalken** „Erkennen“ und „Schreiben“ (Verteilung der Wörter **der zugewiesenen Sets** auf Stufe 0–6 mit Legende), „Serie · Punkte“, „Neue pro Tag“ (0–50), „Zuletzt geübt“, Checkboxen für jedes Set (schreibt `deck_access`).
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
2. Den Kindern per Checkbox zuweisen (für den Admin selbst nicht nötig, er sieht alle Sets).
3. Wörter importieren, jedes Wort mit Unit.

Mehr gibt es pro Set nicht einzustellen: Intervalle, Punkte, Tageslimit, Sterne-Schwellen und die beiden Richtungen sind für alle Sets gleich. Bei mehrdeutigem Deutsch lohnt sich ein Hinweis pro Wort. „Neue pro Tag“ ist pro Kind, nicht pro Set.

---

## 7. Offline und Synchronisation

### Lokal gespeichert (localStorage, Präfix `vh.`)

| Schlüssel | Inhalt |
|---|---|
| `vh.auth` | Supabase-Sitzung (von beiden Seiten gemeinsam genutzt) |
| `vh.u.<uid>.profile` | eigenes Profil |
| `vh.u.<uid>.decks` | sichtbare Sets |
| `vh.u.<uid>.vocab` | alle sichtbaren Vokabeln (alle Sets) |
| `vh.u.<uid>.deck` | zuletzt gewähltes Set |
| `vh.u.<uid>.unitsoff.<setId>` | **abgewählte** Units pro Set (seit Phase 1) |
| `vh.u.<uid>.units.<setId>` | alt: gewählte Units; wird beim ersten Start einmalig in `unitsoff` umgerechnet und gelöscht |
| `vh.u.<uid>.mode` | alt (Schreiben/Karteikarten), wird beim Start gelöscht |
| `vh.u.<uid>.duedir` | zuletzt gewählte Variante bei „Heute fällig“: `recall`, `recognize` oder `mixed` (Standard). Nur lokal, nicht auf dem Server. |
| `vh.u.<uid>.progress` | Lernstand, Schlüssel `"<word_id>|<richtung>"` |
| `vh.u.<uid>.queue` | noch nicht hochgeladene Lernstand-Zeilen, gleicher Schlüssel |
| `vh.u.<uid>.days` | Übungstage (Wörter, Punkte, Tagesaufgabe) |
| `vh.u.<uid>.dayqueue` | noch nicht hochgeladene Übungstage |
| `vh.u.<uid>.newday` | heute eingeführte neue Wörter (nur lokal, nie auf dem Server) |
| `vh.u.<uid>.migrated` | Übernahme aus Altversion erledigt |
| `vh.profiles`, `vh.p.<id>` | Lernstand der alten Offline-Version (nur gelesen) |
| `vh.vocab` | alter geräteweiter Cache, wird beim Login gelöscht |

Zusätzlich hält der Service Worker die App-Dateien vor (erst Netz, bei Fehler Cache). Die App bittet den Browser um dauerhaften Speicher (`navigator.storage.persist`).

### Laden

1. Gecachte Daten sofort anzeigen.
2. Parallel vom Server holen: Profil, Sets, Vokabeln (seitenweise je 1000), eigener Lernstand (seitenweise), danach Übungstage (seitenweise). Fehlt die Tabelle `practice_days`, läuft der Rest trotzdem.
3. Serverdaten ersetzen den Cache, **außer** Einträge, die noch in einer Warteschlange liegen: die lokalen gewinnen.
4. Neu geladen wird auch, wenn die App wieder in den Vordergrund kommt (nicht während einer laufenden Runde oder auf der Ergebnisseite).

Erster Start braucht Internet (Login, Vokabeln). Danach funktioniert Üben komplett offline.

**Umstieg auf Phase 1:** Liegt im Gerät noch Lernstand oder eine Warteschlange im alten Format (Schlüssel = word_id), rechnet die App sie beim Start um (`upgradeMap`): Abrufen übernimmt die Zeile, Erkennen bekommt dieselbe Stufe mit Zählern 0, genau wie die SQL-Migration. Eine noch nicht aktualisierte App-Version kann nach der SQL-Migration nicht mehr hochladen (ihr Upsert-Schlüssel passt nicht mehr); ihre Ergebnisse bleiben in der Warteschlange und werden von der neuen Version umgerechnet und hochgeladen.

### Warteschlange

- Jede gewertete Antwort schreibt die neue Lernstand-Zeile in `progress` und `queue`; jede Antwort aktualisiert den heutigen Tag in `days` und `dayQueue`. Beides wird sofort in localStorage gesichert.
- `flush()` lädt 1,5 s nach der letzten Antwort hoch, außerdem beim Verlassen/Verstecken der App, beim Ereignis „online“, am Rundenende, beim Abbrechen und vor dem Abmelden.
- Upload als Upsert (`progress` auf `user_id, word_id, direction`; `practice_days` auf `profile_id, datum`).
- Nach Erfolg werden nur die Einträge aus der Warteschlange entfernt, die sich während des Uploads nicht geändert haben (Vergleich der Objekt-Identität).
- Abmelden mit nicht hochgeladenem Lernstand: erst Warnung, beim zweiten Tippen werden die Warteschlangen verworfen.

### Konflikte

- Es gibt keine echte Konfliktauflösung, sondern **„der letzte Upload gewinnt“** pro Zeile (Wort + Richtung bzw. Tag). `updated_at` wird gesetzt, aber nie verglichen.
- Beim Laden gewinnen lokale, noch nicht hochgeladene Zeilen gegen den Server.
- Übt ein Kind auf zwei Geräten, überschreibt das zuletzt hochladende Gerät die Zähler (`right_count`, `wrong_count`, Tageswörter, Tagespunkte) mit seinem Stand; Zuwächse des anderen Geräts können verloren gehen.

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
4. **Stufe 6 ist endgültig.** Gelernte Wörter kommen nie wieder (kein Langzeit-Check).
5. ~~**Karteikarten-Modus** mit Selbsteinschätzung wirkte wie der Schreib-Modus, keine getrennten Stufen pro Richtung.~~ **✓ Phase 1:** Zwei Richtungen mit eigenen Stufen; Erkennen per Multiple Choice statt Selbsteinschätzung.
6. ~~**„Fast richtig“-Schwelle** nutzte die Länge des ganzen `en`-Texts.~~ **✓ Phase 1:** Die Länge der verglichenen Alternative zählt. Weiterhin gilt: Wörter unter 4 Zeichen kennen kein „fast richtig“.
7. Fremdsprachen außer Englisch: Akzente müssen exakt stimmen; Bindestrich vs. Leerzeichen ist nur „fast richtig“.
8. ~~**Unit-Auswahl veraltet bei neuen Units.**~~ **✓ Phase 1:** Gespeichert werden die abgewählten Units, neue Units sind automatisch ausgewählt. Eine alte Auswahl wird einmalig umgerechnet.
9. Unit-Auswahl steht optisch unter „Frei üben“, steuert aber auch „Neue Wörter“ (nur der Hinweistext erklärt das).
10. **Neu-Limit nur pro Gerät.** Gezählt wird in localStorage; auf einem zweiten Gerät beginnt das Kind wieder bei 0. Das Limit gilt über alle Sets zusammen, nicht pro Set.

### Belohnungen

11. **Tagesaufgabe über freies Üben**: 10 Wörter frei üben reichen für Serie und +50 Bonus, ohne dass der Lernstand sich bewegt. (Phase 2)
12. Gibt es an einem Tag nichts Fälliges, ist der „Heute fällig“-Knopf gesperrt; der Weg (b) zur Tagesaufgabe ist dann nicht möglich, es braucht 10 Wörter. (Phase 2)
13. Punkte, Serie und Tagesaufgabe sind global; Sterne gelten pro Unit, die Sternsumme oben aber nur für das gerade gewählte Set. Das kann bei mehreren Sets verwirren.
14. **Manipulierbar:** RLS prüft nur Eigentum, nicht Werte. Ein Kind mit technischem Wissen kann eigene Stufen und Punkte setzen. Relevant, sobald die Rangliste an ist.
15. **Zeitzonen:** `practice_days.datum` ist das lokale Gerätedatum, die Wochenpunkte der Rangliste rechnen mit dem Server-Datum (`current_date`, UTC). An Tagesgrenzen kann ein Tag falsch zugeordnet werden.
16. Die Abmelde-Warnung prüft nur die Lernstand-Warteschlange, nicht die Tages-Warteschlange; nicht hochgeladene Punkte können still verworfen werden. Auch die Statusanzeige „N wartet auf Internet“ zählt nur Lernstand.

### Synchronisation

17. „Letzter gewinnt“ pro Zeile, keine Zusammenführung von Zählern (siehe Abschnitt 7). Mehrere Geräte pro Kind können Punkte/Zähler verlieren.
18. Läuft gerade ein Upload, wird ein weiterer `flush()` übersprungen; Ergebnisse bleiben dann bis zum nächsten Anlass (nächste Antwort, App verlassen, online) in der Warteschlange.
19. Kinder-App und Verwaltung teilen sich die Sitzung (`vh.auth`). Meldet sich der Admin auf dem Kinder-iPad in der Verwaltung an, ist er auch in der Kinder-App angemeldet (und umgekehrt beim Abmelden).
20. Nach dem Abmelden bleiben Profil, Vokabeln und Lernstand des Kindes im localStorage des Geräts.

### Datenmodell und Admin

21. ~~`progress.box` hat Default 1, obwohl 0 „neu“ bedeutet.~~ **✓ Phase 1:** Default 0.
22. ~~`progress_overview.words_mastered` zählte Stufe ≥ 4.~~ **✓ Phase 1:** zählt jetzt Wörter mit Abrufen = 6 (weiterhin über alle Sets und von der Verwaltung nicht verwendet).
23. `practice_days` verweist auf `profiles`, `progress` und `deck_access` auf `auth.users`.
24. Units sind nur Text: kein Name, keine Reihenfolge, keine Umbenennung in einem Schritt (jedes Wort einzeln), Tippfehler erzeugen eine neue Unit.
25. `vocab.sort` ist global über alle Sets fortlaufend; die Wort-id enthält das Set nicht (gleiches Wort in gleicher Unit in zwei Sets → `-2`).
26. Sprachcode beim Set wird nicht geprüft. Set-id bleibt nach Umbenennen der alte Slug.
27. Löschen eines Wortes löscht unwiderruflich den Lernstand aller Kinder; es gibt kein „archivieren“.
28. Import: Vergleich „gleich“ ist groß/klein-sensitiv, Abgleich „ändern“ nicht; eine id aus einem anderen Set wird still durch eine neue ersetzt. Das Unit-Feld hat eine Zifferntastatur, obwohl Units Text sind.
29. `loadKids()` wird beim Start der Verwaltung mehrfach parallel ausgelöst (doppelte Abfragen, kurzzeitig evtl. falsche Wortzahlen).
30. `schema.sql` enthält den kompletten Inhalt von `migration-belohnungen.sql` und den Migrationsblock aus `migration-richtungen.sql` doppelt; Änderungen müssen an zwei Stellen gepflegt werden.
31. Admin-Konto sieht in der Kinder-App alle Sets, taucht aber nicht in Verwaltung oder Rangliste auf.

### Sicherheit und Datenschutz

32. 6-stellige PINs sind kurz; Schutz gegen Durchprobieren kommt nur aus dem Standard-Rate-Limit von Supabase Auth. Die App erzwingt die 6 Stellen nicht.
33. Die Edge Function erlaubt CORS von jedem Ursprung (geschützt ist sie über den Admin-Check).

### Veraltete Texte und Altlasten

34. `manifest.webmanifest`: Beschreibung „Englisch-Vokabeln üben, offline und ohne Anmeldung.“ stimmt nicht mehr.
35. README-Titel „Englisch-Vokabeltrainer“ ist durch die Sets überholt.
36. `vocab.json` und `ANLEITUNG.md` (Netlify-Version) liegen noch im Repository.
37. Zwei Datumsformate im Code (`todayKey` ohne führende Nullen für das Neu-Limit, `isoDay` mit Nullen für Übungstage).

### Neu seit Phase 1

38. **Wiederholung beim Erkennen ist leicht:** Die richtige Antwort wurde gerade grün markiert, die Wiederholung am Rundenende (mit neu gemischten Optionen) ist daher eher Bestätigung als Übung.
39. **Abrufen pausiert, wenn Erkennen unter 2 fällt.** Eine hohe Abrufen-Stufe wartet dann, bis Erkennen wieder Stufe 2 hat. Das ist so gewollt, kann aber Abrufen-Wiederholungen verzögern.
40. **Ablenker-Erkennung ist rein textuell:** Synonyme mit anderem Wortlaut („groß“ / „riesig“) werden nicht als Überschneidung erkannt und können beide als Optionen erscheinen. Abhilfe heute: im Deutschen beide Bedeutungen eintragen.
41. Die Tagesaufgabe zählt bei (a) beantwortete Karten, nicht Wörter. (Seit der Ergänzung zählen die Anzeigen „heute fällig“ und „Gemischt“ Wörter; nur „Schreiben“/„Erkennen“ zählen Karten ihrer Richtung.)
42. Punkte sind in beiden Richtungen gleich (10 / 5), obwohl Abrufen schwerer ist. Geplant in Phase 2 (10 / 15 / 7).
43. Freies Üben fragt immer Abrufen ab, auch für Wörter, die das Kind noch nie gesehen hat (Stufe 0 hat das höchste Gewicht). Das war vorher genauso, fällt jetzt aber mehr auf, weil neue Wörter sonst mit Erkennen beginnen.
44. Nach der SQL-Migration können iPads mit der alten App-Version nicht mehr hochladen, bis sie die neue Version geladen haben (Ergebnisse gehen nicht verloren, siehe Abschnitt 7). Reihenfolge beim Deploy: erst SQL, dann App.
45. Die Foto-Funktion füllt `hint` noch nicht (Phase 3).

### Neu seit der Ergänzung „Richtung wählbar“

46. **Ausweichen möglich:** Ein Kind kann dauerhaft nur „Erkennen“ wählen und das schwerere Schreiben meiden. Die Tagesaufgabe (b) verlangt zwar, dass alles fällig Erledigte weg ist, aber Weg (a) (10 Karten) geht auch nur mit Erkennen.
47. Die gewählte Variante wird nur im Gerät gespeichert (`duedir`), nicht pro Kind auf dem Server; auf einem zweiten Gerät gilt wieder „Gemischt“.
48. Die Abdeckungsregel ändert `last_seen` beim Erkennen, aber nicht die Zähler. In den Zählern ist dadurch nicht sichtbar, wie oft Erkennen über Schreiben mit erledigt wurde.

---

## 10. Kennzahlen

| Kennzahl | Wert | Quelle |
|---|---|---|
| Tabellen (public) | **7**: `decks`, `deck_access`, `vocab`, `profiles`, `progress`, `practice_days`, `app_settings` | `schema.sql` |
| Views | 1 (`progress_overview`) | `schema.sql` |
| Funktionen | 4 (`is_admin`, `can_see_deck`, `handle_new_user`, `ranking`) | `schema.sql` |
| Trigger | 1 (`on_auth_user_created`) | `schema.sql` |
| RLS-Policies | 18 (unverändert in Phase 1) | `schema.sql` |
| Edge Functions | 1 (`vokabeln-foto`) | `supabase/functions` |
| Profile | nicht aus Dateien ersichtlich (werden im Dashboard angelegt) | – |
| Sets | 1 fest angelegt (`englisch`, en-GB) | `schema.sql` |
| Units | 6 (Unit 1–6) | `seed.sql` |
| Vokabeln | **131**: Unit 1: 26, Unit 2: 27, Unit 3: 17, Unit 4: 29, Unit 5: 21, Unit 6: 11 | `seed.sql` (Stand 26.10.2026); `vocab.json` enthält dieselben 131 |
| Karteikasten-Stufen | 7 (0–6) **pro Richtung**, 2 Richtungen, 5 Intervalle | `index.html` |
| Lernstand-Zeilen nach Migration | doppelt so viele wie vorher (jede alte Zeile → `recall` + `recognize`) | `migration-richtungen.sql` |
| Code-Umfang | `index.html` ca. 930 Zeilen, `admin.html` ca. 610, `schema.sql` ca. 275, `migration-richtungen.sql` ca. 70, Edge Function 118, `style.css` ca. 195 | Repository |
| Commits auf `main` | 27 (Ergänzung „Richtung wählbar“ noch nicht committet) | git |

Was die Live-Datenbank tatsächlich enthält (weitere Sets, über die Verwaltung importierte Wörter, Anzahl Kinder), lässt sich aus dem Repository nicht ablesen.
