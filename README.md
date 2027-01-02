# Vokabelheft

Vokabeltrainer für Kinder, für Englisch und andere Sprachen (Vokabelsets). Die Web-App liegt auf GitHub Pages, Vokabeln und Lernstand in Supabase (Region Irland).
Die Kinder melden sich mit Benutzername und PIN an. Neue Vokabeln pflegt nur der Betreiber (Stefan).

## Was wo liegt

| Datei | Zweck |
|---|---|
| `index.html` | App für die Kinder (Üben, Wörter, Profil) |
| `admin.html` | Verwaltung, Seite „Lernende“ (Personen als Karten). Weitere Seiten der Verwaltung (Menü unten bzw. oben): `vokabeln.html` (Alle Sets, Liste, Import; `sets.html` leitet dorthin um), `pfade.html` (eigene Lernpfade), `ranglisten.html`, `konto.html` |
| `js/shared/` | Was beide Seiten brauchen: Verbindung zu Supabase, Datum, **Regeln** (Intervalle, Punkte, Level, Sterne, Abzeichen) |
| `js/app/` | Programmteile der Kinder-App (Antwortprüfung, Lernstand, Belohnungen, Speichern, Bildschirme, Übungsrunden, Start) |
| `js/admin/` | Programm der Verwaltung |
| `config.js` | Supabase-Adresse und öffentlicher Schlüssel, **musst du ausfüllen** |
| `style.css`, `sw.js`, `manifest.webmanifest`, `icon-*.png` | Aussehen, Offline-Modus, App-Symbol |
| `lib/supabase.js` | Supabase-Bibliothek (v2.117.3), lokal abgelegt, damit nichts von fremden Servern geladen wird |
| `supabase/schema.sql` | Tabellen und Zugriffsregeln |
| `supabase/seed.sql` | Die 131 Vokabeln aus Unit 1–6 |
| `supabase/migration-karteikasten.sql` | Einmalige Umstellung auf den Karteikasten mit 6 Stufen |
| `supabase/migration-belohnungen.sql` | Einmalig: Tabellen für Serie, Punkte und die frühere (jetzt durch Gruppen ersetzte) Rangliste |
| `supabase/migration-ranglisten-gruppen.sql` | Einmalig (F30): Ranglisten-Gruppen mit Gruppen-Code, neue `ranking()`, Gruppen für bisher eingeschaltete Ranglisten |
| `supabase/migration-richtungen.sql` | Einmalig: Lernstand getrennt nach Erkennen und Schreiben, Hinweisfeld |
| `supabase/migration-ebenen.sql` | Einmalig: Punkte pro Set, Abzeichen, Level, „Neue pro Tag“ pro Set |
| `supabase/migration-tagesaufgabe.sql` | Einmalig: Schreib-Antworten pro Tag und Joker-Tage (neue Tagesaufgabe, Serien-Joker) |
| `supabase/migration-neue-pro-tag.sql` | Einmalig: „Neue pro Tag“ standardmäßig ohne Limit, keine Obergrenze 50 |
| `supabase/migration-freischaltungen.sql` | Einmalig: Avatar, Farbe und Titel pro Profil (Freischaltungen pro Level) |
| `supabase/migration-langzeit-check.sql` | Einmalig (F05): Spalte `progress.checks` für den Langzeit-Check gelernter Wörter |
| `supabase/migration-konten.sql` | Einmalig (F41): Konten, Rollen `kid`/`parent`, Betreiber-Merkmal und neue Zugriffsregeln. Test: `supabase/tests/konten.sql` |
| `supabase/migration-person-verschieben.sql` | Einmalig (F72): Funktion `move_person()`, mit der der Betreiber ein Kind in ein anderes Familienkonto verschiebt. Test: `supabase/tests/verschieben.sql` |
| `supabase/migration-sets-eigentuemer.sql` | Einmalig (F42): Sets gehören einem Konto, Teilen mit benannten Familien (Konto-Code) oder für alle (nach Freigabe), Premium-Sets. Test: `supabase/tests/sets.sql` |
| `supabase/migration-familienname.sql` | Einmalig (F84): Familienname beim Teilen (`deck_shares_of` mit Name, `rename_account`). Zuerst im Test, dann live, vor dem Merge. Test: `supabase/tests/sets.sql` |
| `supabase/migration-leere-konten.sql` | Einmalig (F85): leere Konten (keine Person, keine Sets, keine Ranglisten) werden automatisch gelöscht, wenn die letzte Person geht oder verschoben wird; räumt beim ersten Lauf vorhandene leere Konten auf. Zuerst im Test, dann live. Test: `supabase/tests/leere-konten.sql` |
| `supabase/migration-set-werkstatt.sql` | Einmalig (F70): `decks.starter/level/topic/audience/reviewed_at`, `app_settings.publisher_name`, `decks_guard()` ersetzt (nur der Betreiber setzt starter/reviewed_at). **Nach migration-sets-eigentuemer.sql ausführen**, sonst kommt dessen alter Wächter zurück. Zuerst im Test, dann live. Test: `supabase/tests/werkstatt.sql` |
| `supabase/migration-aufraeumen.sql` | Einmalig: löscht die alte Spalte `profiles.new_per_day` und die ungenutzte View `progress_overview` |
| `tests/` | Tests für die Regeln, laufen ohne Browser: `node --test "tests/*.test.js"` |
| `supabase/functions/vokabeln-foto/` | Liest Vokabeln aus Fotos (Supabase Edge Function, nutzt Claude) |

---

## 1. Supabase einrichten (ca. 15 Minuten)

1. Auf https://supabase.com ein Konto anlegen und **New project** wählen.
   - Region: **Central EU (Frankfurt)**
   - Ein starkes Datenbank-Passwort vergeben und gut aufbewahren.
2. **SQL Editor → New query**: Inhalt von `supabase/schema.sql` einfügen und auf **Run** klicken.
   Danach das Gleiche mit `supabase/seed.sql`.
3. **Authentication → Sign In / Providers → Email**:
   - Die Einstellungen für Registrierung und E-Mail-Bestätigung stehen unter „Registrierung mit Einladungscode (F43)“ weiter unten. Bis dahin: **Allow new users to sign up** aus, **Confirm email** aus.
4. **Dein Betreiber-Konto:** Unter **Authentication → Users → Add user → Create new user**
   - E-Mail: `stefan@vokabelheft.local`, Passwort: ein starkes Passwort, **Auto Confirm User** anhaken.
   - Danach im SQL Editor ausführen:
     ```sql
     update public.profiles set role = 'parent', is_operator = true where username = 'stefan';
     ```
5. **Kinder anlegen** (für jedes Kind):
   - **Add user → Create new user**, E-Mail: `clara@vokabelheft.local`, Passwort: eine **6-stellige PIN**, **Auto Confirm User** anhaken.
   - Der Benutzername ist der Teil vor dem @, der Anzeigename wird automatisch „Clara“. Ändern kannst du ihn in `admin.html`.
6. **Project Settings → API Keys**: Die **Project URL** und den **publishable** bzw. **anon public** Key kopieren
   und in `config.js` eintragen. Den **secret/service_role** Key **niemals** dort eintragen.

### Testumgebung einrichten (einmalig, F40)

Damit neue Funktionen und Datenbank-Änderungen nicht an Claras echten Daten ausprobiert werden,
gibt es ein zweites Supabase-Projekt nur zum Testen. Auf deinem Rechner (`localhost`) spricht die App
automatisch mit diesem Test-Projekt, auf GitHub Pages immer mit der echten Datenbank.

1. Auf https://supabase.com **New project** anlegen, Name z. B. `vokabelheft-test`, Region **Central EU (Frankfurt)**.
2. Im neuen Projekt die Schritte 2 bis 5 von oben wiederholen: `schema.sql` und `seed.sql` ausführen,
   Registrierung und E-Mail-Bestätigung ausschalten, Betreiber-Konto `stefan@vokabelheft.local` und ein Testkind
   (z. B. `testkind@vokabelheft.local`) anlegen. Andere Passwörter als im echten Projekt nehmen.
3. Im Test-Projekt **Project Settings → API Keys**: **Project URL** und **publishable** Key in `config.js`
   unter `test` eintragen (nicht unter `live`) und committen.
4. Optional für „Foto auslesen“: die Foto-Funktion wie unten beschrieben auch im Test-Projekt bereitstellen,
   mit eigenem Secret `ANTHROPIC_API_KEY`.

**Kostenlose Variante: Supabase auf deinem Rechner.** Im Gratis-Tarif sind nur 2 aktive Projekte erlaubt.
Statt eines zweiten Online-Projekts kann die Test-Datenbank auch lokal laufen:

1. [Docker Desktop](https://www.docker.com/products/docker-desktop/) installieren und starten.
2. Im Terminal: `brew install supabase/tap/supabase`
3. Im Repo-Ordner `supabase start`. Die Einstellungen liegen schon in `supabase/config.jsonc`
   (`supabase init` ist nicht nötig): Beim ersten Start legt Supabase erst `schema.sql` an und danach die Wörter aus `seed.sql`.
   Der erste Start lädt einige Gigabyte und dauert ein paar Minuten.
   Ist ein Start schiefgegangen: `supabase stop --no-backup`, dann noch einmal `supabase start`.
4. `supabase status` zeigt die **API URL** (`http://127.0.0.1:54321`) und den **Publishable key** (bzw. „anon key“).
   Beides in `config.js` unter `test` eintragen.
5. Supabase Studio öffnen: http://127.0.0.1:54323. Unter **Authentication → Users** Betreiber und Testkind anlegen
   (wie oben, Schritt 4 und 5, inklusive Rolle und Betreiber-Merkmal per **SQL Editor**).
6. Zum Aufhören `supabase stop`. Die Daten bleiben erhalten und sind beim nächsten `supabase start` wieder da.
   Alles auf Anfang (Schema und Wörter neu, Konten weg): `supabase db reset`.

Die Foto-Funktion läuft lokal mit `supabase functions serve` und einer Datei `supabase/functions/.env`
mit `ANTHROPIC_API_KEY=...` (diese Datei nie committen).

So erkennst du, womit du gerade arbeitest (Hinweis unten links):

| Hinweis | Bedeutung |
|---|---|
| **Testumgebung** (orange) | Test-Projekt. Hier darf alles kaputtgehen. |
| **Echte Daten** (rot) | Du bist auf deinem Rechner, aber mit der echten Datenbank verbunden. |
| **Echte Daten (Testumgebung nicht eingerichtet)** | Wie oben, `test` in `config.js` ist noch leer. |
| kein Hinweis | Im Internet mit der echten Datenbank, so wie die Kinder die App sehen. |

Umschalten geht mit der Adresse: `http://localhost:8000/index.html?env=live` bzw. `?env=test`.
Die Wahl merkt sich der Browser, bis du wieder umschaltest. Anmeldung und Zwischenspeicher sind für
beide Umgebungen getrennt, du musst dich nach dem Umschalten also neu anmelden.

**Neue Migrationen** (SQL-Dateien) immer zuerst im Test-Projekt ausführen, dort ausprobieren,
dann im echten Projekt. Und damit das Test-Projekt nicht hinterherhinkt: jede Migration, die live läuft,
auch dort ausführen.

## 2. Auf GitHub Pages veröffentlichen

1. Neues Repository anlegen, z. B. `vokabelheft`, und alle Dateien dieses Ordners hochladen.
2. **Settings → Pages → Build and deployment → Deploy from a branch → `main` / `(root)`**.
3. Nach ein bis zwei Minuten ist die App erreichbar unter `https://<dein-github-name>.github.io/vokabelheft/`.
   Hast du für deine Website eine eigene Domain eingerichtet, liegt die App unter `https://<deine-domain>/vokabelheft/`.

Der Schlüssel in `config.js` ist öffentlich lesbar. Das ist so vorgesehen: Ohne Login sieht man damit nichts,
und die Zugriffsregeln in der Datenbank legen fest, wer was darf.

## 3. Aufs iPad

1. Die Adresse in **Safari** öffnen, dann **Teilen → Zum Home-Bildschirm**.
2. Die App über das neue Symbol öffnen und mit Benutzername und PIN anmelden.
3. Der Login bleibt gespeichert. Teilen sich mehrere Kinder ein iPad: oben auf **„gespeichert“** tippen und **Abmelden** wählen, dann meldet sich das nächste an. Beim Abmelden werden alle Daten dieser Person von dem Gerät gelöscht (Lernstand bleibt in der Datenbank); der nächste Login braucht deshalb Internet.
4. Gibt es auf dem iPad noch Lernstand aus der alten Version ohne Datenbank, fragt die App nach dem ersten Login einmal, ob er übernommen werden soll.

## 4. Neue Vokabeln

**Mit Foto (nach Einrichtung, siehe unten):**

1. Öffne `…/vokabelheft/vokabeln.html`, wähle im Reiter **Import** das Set und tippe auf **Foto auslesen**.
   Auf dem iPad kannst du direkt fotografieren oder Bilder aus der Mediathek wählen, auch mehrere.
2. Die erkannten Wörter erscheinen in der Vorschau, abgeglichen mit den vorhandenen:
   **neu**, **ändern** (gleiches Wort in derselben Unit, andere Übersetzung), **gleich** (gibt es schon genau so)
   und **schon da** (das Wort steht bereits in einer anderen Unit, deshalb nicht angehakt).
3. Häkchen prüfen, bei Bedarf den Text im Feld korrigieren und erneut **Vorschau**, dann **Importieren**.

**Ohne Foto-Funktion:** Schick Claude im Chat Fotos der Heftseiten, füge die JSON-Liste ins Feld ein, dann **Vorschau** und **Importieren**.

Die Kinder bekommen neue Wörter beim nächsten Öffnen der App.

Einzelne Wörter kannst du in der Tabelle direkt korrigieren oder löschen.
Mehrere richtige Antworten trennst du mit ` / `, z. B. `grandad / grandfather`.
Ist das Deutsche mehrdeutig, trag einen **Hinweis** ein (z. B. „zum Sitzen“ bei „Bank“). Er erscheint nur beim Schreiben unter dem deutschen Wort.
Im Import-JSON heißt das Feld `hint`: `{"en": "bench", "de": "Bank", "hint": "zum Sitzen"}`.

**Beispielsätze (F57):** Jedes Wort kann einen kurzen Beispielsatz in der Fremdsprache haben (höchstens 200 Zeichen). Er erscheint bei neuen Wörtern gleich auf der Karte und bei allen Wörtern nach der Antwort, nie vor dem Schreiben (sonst wäre die Lösung verraten). Im Import-JSON heißt das Feld `example`: `{"en": "bench", "de": "Bank", "example": "We sat on a bench in the park."}`.
Fehlt `example` im Import, bleibt ein vorhandener Satz stehen; `""` löscht ihn. Die Foto-Funktion liefert einen Satz mit (den gedruckten, sonst einen einfachen neuen).
Für schon vorhandene Wörter gibt es in der Verwaltung bei **Alle Vokabeln** den Knopf **Sätze erzeugen** (Claude schreibt fehlende Sätze samt deutscher Übersetzung, du prüfst sie in einer Vorschau direkt unter dem Knopf; vorher steht da, was erzeugt wird).

**Einmalig einrichten für F57:** (1) `supabase/migration-beispielsatz.sql` im SQL Editor ausführen (zuerst im Test-Projekt, dann im echten). Die App läuft auch ohne, zeigt dann aber keine Sätze. (2) Die Funktion `vokabeln-foto` neu deployen und die neue Funktion `vokabeln-saetze` (`supabase/functions/vokabeln-saetze/index.ts`) wie `vokabeln-foto` anlegen (gleiches Secret, gleiche Einstellung für „Verify JWT“): `supabase functions deploy vokabeln-foto vokabeln-saetze`.

**Einmalig einrichten für F11 (Units mit Namen):** `supabase/migration-unit-namen.sql` ausführen (läuft auch über „Live deployen“). Keine Function nötig. Danach auf der Seite Vokabeln unter „Units benennen, sortieren und umbenennen“ Namen vergeben, Reihenfolge ändern oder Tippfehler in der Unit-Nummer beheben (gleiche Nummer = Units werden zusammengelegt). Ohne die Migration funktioniert alles wie vorher.

**Einmalig einrichten für F87a (Lernpfad):** `supabase/migration-lernpfad.sql` ausführen (läuft auch über „Live deployen“). Keine Function nötig. Danach auf betreiber-pfade.html („Lernpfade“ im Betreiber-Menü) Pfade im Editor anlegen oder eine Pfad-Datei einlesen (Beispiel: `docs/lernpfad-beispiel.json`), die Sets des Pfads sollten Starter-Sets sein. Eltern starten den Pfad auf „Lernende“. Im Gratis-Tarif schaltet der Pfad die ersten 2 Units frei (`plan_limits.path_units`, im SQL Editor änderbar). Ohne die Migration sieht niemand etwas vom Pfad. Test: `supabase/tests/lernpfad.sql`. Für „Lücken im Pfad per KI füllen“ (nur Betreiber): `supabase functions deploy vokabeln-set` (keine Migration; die Aufrufe der Set-Werkstatt stehen jetzt in der Karte „KI-Kosten“, Test `supabase/tests/pfad-luecken.sql`). Für Themen und Niveau der Units (Pfad-Vorschlag) `supabase/migration-unit-themen.sql` (Test `supabase/tests/unit-themen.sql`); danach je Unit auf vokabeln.html Niveau und Themen eintragen. Für die Gewichtung von Lesen, Hören und Schreiben `supabase/migration-pfad-gewichtung.sql` (Test `supabase/tests/pfad-gewichtung.sql`). Für Unit-Check und Etappen-Check als feste Pfad-Schritte `supabase/migration-pfad-checks.sql` (nach der Gewichtung; ohne sie bleiben die Häkchen nur auf dem Gerät). Für die Betreiber-Seite zusätzlich `supabase/migration-zentrale-pfade.sql` (Zahl der Personen und Familien, bei denen ein Pfad läuft; Test `supabase/tests/zentrale-pfade.sql`). Für aufbauende Pfade („Danach weiter mit“, A1 → A2 → B1 …) `supabase/migration-pfad-ketten.sql` (läuft auch über „Live deployen“; Test `supabase/tests/pfad-ketten.sql`); danach im Pfad-Editor das Feld „Danach weiter mit“ setzen. Ohne eingetragenen Folgepfad ändert sich nichts. Für „Zu leicht / zu schwer“ im Lernpfad `supabase/migration-pfad-rueckmeldung.sql` (Test `supabase/tests/pfad-rueckmeldung.sql`); ohne sie fehlt nur der Knopf. Für die Erkennung „zu leicht / zu schwer“ aus den ersten Antworten, den Sprungtest und das Überspringen von Units `supabase/migration-pfad-anpassung.sql` (nach der Rückmeldungs-Migration; Test `supabase/tests/pfad-anpassung.sql`). Es werden nur Antworten ab dieser Version gezählt. Für den Einstufungstest (Einstieg in eine Pfadkette, z. B. A1 bis B2) `supabase/migration-einstufung.sql` (läuft auch über „Live deployen“; Test `supabase/tests/einstufung.sql`); ohne sie bietet die App den Test nicht an. Er wird nur bei einem frischen Pfad mit „Danach weiter mit“-Kette angeboten, einmal je Pfadstart, nur ohne Tarifgrenze. Für Titel, Situation und Kann-Sätze je Pfad-Unit (F186, „Darum geht es“ auf der Pfad-Karte) `supabase/migration-pfad-situation.sql` (läuft auch über „Live deployen“; Test `supabase/tests/pfad-situation.sql`); ohne sie speichert die Datenbank die Angaben ungeprüft. Für das Zeitbudget fürs tägliche Lernen (F187, „Zeit pro Tag“ 5/10/15 Minuten bei den Lernenden) `supabase/migration-zeitbudget.sql` (läuft auch über „Live deployen“; Test `supabase/tests/zeitbudget.sql`); ohne sie fehlt nur die Einstellung.

**Einmalig einrichten für F87c (Diktat und Puzzle im Lernpfad):** `supabase/migration-pfad-schritte.sql` ausführen (nach `migration-lernpfad.sql`, läuft auch über „Live deployen“). Keine Function. Ohne sie gibt es im Pfad nur den Wörter-Teil. Test: `supabase/tests/pfad-schritte.sql`.
**Einmalig einrichten für eigene Lernpfade (Version 0.81.0):** `supabase/migration-eigene-pfade.sql` ausführen (nach `migration-lernpfad.sql` und `migration-pfad-schritte.sql`, läuft auch über „Live deployen“, wiederholbar). Keine Function. Eltern legen auf `pfade.html` eigene Pfade aus Sets an, die sie sehen dürfen (Sets und Units wählen, Reihenfolge, Name; bis zu 20 je Familie); nur die eigene Familie sieht sie. Zentrale Pfade des Betreibers sehen alle und können als Vorlage kopiert werden. Beim Start eines Pfads bei einer Person werden dessen Sets automatisch zugewiesen. Ein Pfad, der bei jemandem läuft, lässt sich ändern (gilt sofort, der Lernstand der Wörter bleibt), aber erst löschen, wenn er überall beendet ist. Verschwindet ein Set aus der Sicht der Person, wartet der Pfad an dieser Unit. Der Tarif begrenzt auch eigene Pfade (Gratis: die ersten 2 Units). Test: `supabase/tests/eigene-pfade.sql`.

**Einmalig einrichten für F91a (Übersetzung der Sätze):** `supabase/migration-satz-uebersetzung.sql` ausführen (läuft auch über „Live deployen“) und die Funktionen neu deployen: `supabase functions deploy vokabeln-foto vokabeln-saetze vokabeln-set`. Danach auf der Seite Vokabeln mit „Sätze übersetzen“ die vorhandenen Sätze eines Sets übersetzen lassen und in der Vorschau prüfen.

**Einmalig einrichten für F70 (Set-Werkstatt, nur Betreiber):** (1) `supabase/migration-set-werkstatt.sql` im SQL Editor ausführen (zuerst im Test, dann live; nach `migration-sets-eigentuemer.sql`). (2) Die neue Funktion deployen: `supabase functions deploy vokabeln-set` (gleiches Secret `ANTHROPIC_API_KEY`, gleiche „Verify JWT“-Einstellung wie `vokabeln-saetze`). (3) Auf `betreiber.html` den Abschnitt „Set-Werkstatt“ nutzen: Thema, Sprache (Englisch, Spanisch, Französisch, Italienisch), Niveau und Zielgruppe angeben, Entwurf erstellen, im Chat verfeinern, „Prüfen“, „Als Entwurf speichern“ (privat). Unter „Eigene Sets und Starter-Sets“ gibst du das Set für alle frei, optional als Starter-Set. Starter-Sets werden niemandem automatisch zugewiesen. Der Anbietername („Vokabelheft“) steht dort ebenfalls und lässt sich ändern.

### Foto-Funktion einrichten (einmalig)

Die Fotos werden über eine kleine Funktion in Supabase an die Claude-API von Anthropic geschickt.
Der Browser spricht dabei weiter nur mit Supabase. Kosten: etwa 1–3 Cent pro Foto.

1. Auf https://console.anthropic.com ein Konto anlegen, etwas Guthaben aufladen und unter **API Keys** einen Schlüssel erstellen.
2. Supabase-Dashboard → **Edge Functions → Secrets**: neues Secret `ANTHROPIC_API_KEY` mit dem Schlüssel anlegen.
3. **Edge Functions → Deploy a new function → Via Editor**: Name `vokabeln-foto`,
   den Inhalt von `supabase/functions/vokabeln-foto/index.ts` einfügen und **Deploy** klicken.
   (Mit der Supabase-CLI geht es auch: `supabase functions deploy vokabeln-foto`.)
4. Meldet die Verwaltung „Invalid JWT“, schalte bei der Funktion unter **Details** „Verify JWT with legacy secret“ aus.
   Die Funktion prüft selbst, ob ein Admin angemeldet ist.

**Schlüssel abgelaufen?** Hat dein API-Schlüssel ein Ablaufdatum, meldet die Verwaltung danach „Schlüssel … abgelaufen“.
Dann in der Anthropic Console einen neuen Schlüssel erstellen und in Supabase unter **Edge Functions → Secrets** den Wert von `ANTHROPIC_API_KEY` ersetzen.
Die Funktion musst du dafür nicht neu deployen. Den Schlüssel nie in `config.js` oder eine andere Datei im Repository schreiben.

**Claude-Modell einstellen (ohne Codeänderung):** Das Modell der Funktionen steht in Supabase-Secrets (**Edge Functions → Secrets**), der API-Schlüssel `ANTHROPIC_API_KEY` bleibt für alle Modelle derselbe. Gemeinsam für alle drei Funktionen: `CLAUDE_MODEL`, z. B. `claude-sonnet-5-6` (Standard, wenn nichts gesetzt ist), `claude-haiku-5-5` (günstig) oder `claude-opus-5-6` (stärker, teurer). Pro Funktion überschreibt das: `CLAUDE_MODEL_FOTO` (vokabeln-foto), `CLAUDE_MODEL_SAETZE` (vokabeln-saetze), `CLAUDE_MODEL_SET` (vokabeln-set). Per CLI: `supabase secrets set CLAUDE_MODEL_SET=claude-opus-5-6`. Ein Secret wirkt nach kurzer Zeit, ein neues Deploy ist nur einmal nötig (Code mit der Einstellung). Ein falscher Modellname führt zu einer Fehlermeldung in der Verwaltung.

**Modell im Betreiber-Bereich einstellen:** Einmalig `supabase/migration-modell-einstellung.sql` im SQL Editor ausführen und die drei Funktionen neu deployen. Danach steht auf `betreiber.html` der Abschnitt „Claude-Modell der KI-Funktionen“: pro Funktion Standard, Sonnet 5.6, Haiku 5.5, Opus 5.6 oder ein eigener Modellname. Die Einstellung gilt vor den Secrets; „Standard“ nimmt wieder das Secret bzw. Sonnet 5.6.

Das Foto wird nirgends gespeichert, auch nicht in Supabase. Anthropic verarbeitet es nur für die Antwort.
Nur der Betreiber kann die Funktion nutzen, außer er schaltet sie für ein Konto frei (siehe „Betreiber-Ansicht“ unten).

## Karteikasten (Wiederholen nach Plan)

Jedes Wort wird in **zwei Richtungen** gelernt, jede mit eigener Stufe:

- **Erkennen** (Fremdsprache → Deutsch): Das Kind sieht und hört das Wort und wählt aus vier deutschen Antworten.
- **Schreiben** (Deutsch → Fremdsprache): Das Kind tippt das Wort. Das ist das eigentliche Lernziel.

Stufen: **0 = neu**, **1–5 = im Kasten**, **6 = gelernt**.

| Stufe | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| wieder fällig nach | 1 Tag | 3 Tagen | 7 Tagen | 14 Tagen | 30 Tagen |

- Neue Wörter beginnen mit **Erkennen**. Sobald Erkennen Stufe 2 erreicht, kommt **Schreiben** dazu (erstmals am nächsten Tag).
- **Richtig:** eine Stufe hoch. **Fast richtig** (Tippfehler, nur beim Schreiben): Stufe bleibt. **Falsch:** zurück auf Stufe 1.
- Falsche und fast richtige Wörter kommen **am Ende der Runde noch einmal** (höchstens zweimal). Das ist nur Übung und ändert weder Stufe noch Punkte.
- Ein Wort ist fällig, wenn seit der letzten Übung der Abstand seiner Stufe vergangen ist (gezählt in Kalendertagen).
  Das rechnet die App selbst aus, deshalb klappt es auch ohne Internet. „Gelernt“ heißt: Schreiben auf Stufe 6.
- In der App gibt es drei Wege: **Heute fällig** (drei Knöpfe: Schreiben, Erkennen oder Gemischt. Bei Gemischt kommt jedes Wort einmal, und sind beide Richtungen fällig, wird geschrieben. Wer ein Wort richtig schreibt, hat es damit auch beim Erkennen geschafft),
  **Neue Wörter lernen** (10 pro Runde; pro Tag standardmäßig ohne Limit, in `admin.html` pro Kind und Set unter „Neue pro Tag“ begrenzbar). Oben unter „Welche Units übst du?“ wählt das Kind, aus welchen Units geübt wird; das gilt für alle drei Wege. Die Set-Karte zeigt trotzdem alles, was fällig ist.
  Die Übungsrunden (schwierige Wörter, Hör-Diktat, Satz-Puzzle) verändern die Stufen nicht, damit man nicht durch Wiederholen am selben Tag hochklettert. „Frei üben“ gibt es seit 0.79.0 nicht mehr.
- In `admin.html` zeigen zwei Balken pro Kind, wie sich die Wörter auf die Stufen verteilen (Erkennen und Schreiben).
- Die Abstände stehen als `INTERVAL_DAYS` in `js/shared/rules.js`.

**Umstellung einer bestehenden Datenbank:** `supabase/migration-karteikasten.sql` einmal im SQL Editor ausführen,
*bevor* die neue App-Version auf GitHub Pages geht. Der bisherige Lernstand bleibt erhalten: Stufe 1–5 behalten ihre Nummer.
Zugriffsregeln werden dabei nicht geändert.

**Umstellung auf zwei Richtungen (Dezember 2026):** `supabase/migration-richtungen.sql` einmal im SQL Editor ausführen,
*bevor* die neuen App-Dateien hochgeladen werden (nach den beiden anderen Migrationen).
Der bisherige Lernstand gilt danach für beide Richtungen: Schreiben behält Stufe und Zähler, Erkennen bekommt dieselbe Stufe mit Zählern 0.
Ergebnisse, die auf einem iPad noch auf Internet warten, werden beim ersten Start der neuen Version ebenso umgerechnet.
Zugriffsregeln werden nicht geändert.

## Belohnungen

Belohnungen gibt es auf drei Ebenen:

| Ebene | Was |
|---|---|
| **Unit** | Sterne 0–3 |
| **Set** | Punkte, Fortschrittsbalken „x von y Wörtern sicher“, Set-Abzeichen |
| **Gesamt** | Tagesserie, Level, übergreifende Abzeichen, Rangliste |

- **Punkte** (nur bei „Heute fällig“ und „Neue Wörter“, nur beim ersten Versuch, nicht bei den Übungsrunden):
  Erkennen richtig +10; Schreiben richtig +15, fast richtig +7. Punkte werden pro Set gesammelt.
  Dazu +50 Bonus für die Tagesaufgabe. Gesamtpunkte = alle Sets + Boni.
- **Tagesaufgabe** (Flamme mit Zahl), einer von drei Wegen:
  **(a)** mindestens 10 Antworten bei „Heute fällig“ oder „Neue Wörter“, davon 5 beim Schreiben (die 5 entfallen, wenn nichts zum Schreiben fällig ist);
  **(b)** nach einer solchen Runde ist nichts mehr fällig und es gibt heute keine neuen Wörter mehr (Tageslimit erreicht oder keine übrig);
  **(c)** gibt es gar nichts zu tun, zählen 10 Antworten in den Übungsrunden (schwierige Wörter, Hör-Diktat, Satz-Puzzle, notfalls „Wörter vorziehen“).
  Die Startseite zeigt immer den Weg, der gerade am nächsten liegt. Ist heute noch offen, zählt die Serie bis gestern.
- **Serien-Joker** (🛡️ neben der Flamme): Für jedes neue Level gibt es einen Joker, höchstens 3; am Einführungstag bekommt jedes Kind einen.
  Verpasst ein Kind Tage, überbrücken Joker die Lücke automatisch, wenn sie für alle verpassten Tage reichen. Die Serie läuft dann weiter, wird durch die Joker-Tage aber nicht länger.
- **Level:** aus den Gesamtpunkten. Level 2 ab 250, Level 3 ab 750, Level 4 ab 1.500, Level 5 ab 2.500 (jedes Level 250 Punkte mehr als das vorige).
- **Sterne pro Unit:** ★ wenn alle Wörter beim Erkennen mindestens Stufe 2 haben, ★★ wenn alle beim Schreiben mindestens Stufe 3 haben,
  ★★★ wenn alle beim Schreiben gelernt sind (Stufe 6). Sterne können sinken, wenn neue Wörter in eine Unit kommen.
- **Abzeichen:** pro Set (erste Unit mit 3 Sternen, alle Units mit mindestens 1 Stern, 50 / 100 / 250 Wörter sicher, Set komplett)
  und für alles zusammen (7 / 30 / 100 Tage Serie, in zwei Sprachen je eine Unit mit 3 Sternen, 500 Wörter sicher).
  Einmal verdient, bleibt ein Abzeichen. Die Kinder sehen sie unter **Ich**.
- Bei neuen Sternen, Abzeichen, einem neuen Level und bei 7, 30 und 100 Tagen Serie gibt es eine kleine Animation.
- **Ranglisten (F30):** Eine Rangliste gibt es nur in **Gruppen**. Auf der Seite `ranglisten.html` legst du eine Gruppe an
  (Name, optional ein Set: dann zählen nur dessen Wortpunkte) und hakst die Personen an, die mitmachen (Kinder und Eltern).
  Mit dem **Gruppen-Code** der Gruppe können Eltern anderer Familien beitreten: Sie geben den Code ein, wählen ihre Personen und bestätigen.
  Fremde Familien sehen dann nur Anzeigename, Avatar, Titel und Punkte der letzten 7 Tage. Eine Person kann in mehreren Gruppen sein;
  unter **Ich** wählt sie die Gruppe per Reiter. Solange es keine Gruppe gibt, fehlt der Block. Pro Gruppe höchstens 30 Mitglieder, pro Konto höchstens 5 eigene Gruppen.
  Wird ein Kind in eine andere Familie verschoben (F72), verlässt es alle Gruppen.
- Die Werte stehen als Konstanten in `js/shared/rules.js` (`POINTS`, `DAY_BONUS`, `DAY_MIN_WORDS`, `MILESTONES`, `LEVEL_STEP`, `BADGES`, `SET_BADGES`).

**Einrichten:** `supabase/migration-belohnungen.sql` einmal im SQL Editor ausführen (nach `migration-karteikasten.sql`).
Bis dahin funktioniert die App weiter, Serie und Punkte werden dann nur auf dem Gerät gespeichert und später hochgeladen.

**Neue Tagesaufgabe und Serien-Joker (Dezember 2026):** `supabase/migration-tagesaufgabe.sql` einmal im SQL Editor ausführen,
*bevor* die neuen App-Dateien hochgeladen werden (nach allen anderen Migrationen). Es kommen nur zwei Spalten mit Standardwert dazu,
bestehende Tage bleiben unverändert. Vorher in `js/shared/rules.js` `JOKER_START_DATE` auf den Tag des Hochladens setzen.

**Umstellung auf drei Ebenen (Dezember 2026):** `supabase/migration-ebenen.sql` einmal im SQL Editor ausführen,
*bevor* die neuen App-Dateien hochgeladen werden (nach allen anderen Migrationen). Dabei passiert:
- Die bisherigen Punkte werden aufgeteilt: Der Tagesbonus bleibt bei den Übungstagen, die übrigen Punkte werden dem Set „Englisch“ gutgeschrieben. Die Summe bleibt gleich.
- „Neue pro Tag“ gilt danach pro Kind **und Set**; der bisherige Wert des Kindes wird für alle seine Sets übernommen.
- Bereits erreichte Serien von 7, 30 und 100 Tagen werden als Abzeichen nachgetragen.
- Ein iPad mit der alten App-Version kann danach keine Tagespunkte mehr hochladen (absichtlich, sonst würden Punkte doppelt gezählt).
  Die Ergebnisse warten auf dem Gerät und werden von der neuen Version umgerechnet und hochgeladen.

**Aufräumen (F14, Dezember 2026):** `supabase/migration-aufraeumen.sql` einmal im SQL Editor ausführen (nach allen anderen Migrationen).
Gelöscht werden nur Dinge, die die App nicht mehr benutzt: die Spalte `profiles.new_per_day` (ersetzt durch „Neue pro Tag“ pro Set)
und die View `progress_overview`. Lernstand, Punkte und Einstellungen bleiben unverändert. Die Reihenfolge zum Hochladen der App ist egal,
alte und neue App-Version laufen mit und ohne diese Migration. Führst du danach eine ältere Migration noch einmal aus
(`migration-karteikasten.sql`, `migration-richtungen.sql`), kommen Spalte bzw. View zurück; dann diese Datei einfach erneut ausführen.

**Kein Standard-Limit für neue Wörter (Dezember 2026):** `supabase/migration-neue-pro-tag.sql` einmal im SQL Editor ausführen, **bevor** die neue App-Version hochgeladen wird.
„Neue pro Tag“ ist danach standardmäßig leer (= ohne Limit), die Obergrenze 50 entfällt. Wer beim ersten Lauf noch den alten Standard 10 hatte,
bekommt „ohne Limit“; andere Werte bleiben. Die alte App-Version nimmt bei leerem Feld weiter 10, läuft also auch mit dieser Migration.

**Freischaltungen pro Level (F31, Dezember 2026):** `supabase/migration-freischaltungen.sql` einmal im SQL Editor ausführen, **bevor** die neue App-Version hochgeladen wird.
Sie legt in `profiles` drei leere Spalten an (Avatar, Farbe, Titel), die Funktion `set_look()`, mit der jedes Kind nur seine eigene Auswahl speichert,
und erweitert die Rangliste um Avatar und Titel. Ohne die Migration läuft die App weiter, die Auswahl bleibt dann nur auf dem Gerät.

**Langzeit-Check gelernter Wörter (F05, Dezember 2026):** `supabase/migration-langzeit-check.sql` einmal im SQL Editor ausführen, **bevor** die neue App-Version hochgeladen wird.
Sie legt in `progress` die Spalte `checks` an (Default 0), die zählt, wie oft ein gelerntes Wort den Langzeit-Check bestanden hat. Lernstand bleibt, wie er ist.
Ohne die Migration läuft die App weiter, dann kommt jedes gelernte Wort einfach alle 90 statt später alle 180 Tage zum Check.

## 5. Vokabelsets (mehrere Sprachen oder Lernende)

Es kann mehrere Vokabelsets geben, z. B. „Englisch“ für die Kinder und „Französisch“ für dich.

- **Set anlegen:** Auf der Seite `vokabeln.html` (Menü **Vokabeln**, Knopf **+ Neues Set**) Name, Sprache (z. B. `Französisch`) und Sprachcode (z. B. `fr-FR`) eintragen.
  Der Sprachcode bestimmt die Vorlesestimme, die Sprache die Beschriftung in der App („Was heißt das auf Französisch?“).
- **Wer sieht was:** Unter **Lernende** hakst du pro Kind die Sets an. Darunter stehen unter **Erwachsene** die Admin-Konten, auch deins:
  Ohne Häkchen siehst du in der Lern-App alle Sets, mit Häkchen nur die angehakten (z. B. nur „Französisch Papa“). „Neue pro Tag“ stellst du dort genauso ein wie bei den Kindern.
  In der Verwaltung selbst siehst du immer alle Sets.
  Ein neu angelegtes Kind sieht erst etwas, wenn du ihm ein Set zuweist.
- **Üben:** Wer mehr als ein Set sieht, wählt es in der App unter **Üben** oben aus.
- Im Import-JSON heißt das Feld für die Fremdsprache immer `en`, auch bei Französisch usw.

**Bestehende Datenbank aktualisieren:** `supabase/schema.sql` einmal erneut im SQL Editor ausführen,
*bevor* die neuen App-Dateien hochgeladen werden. Alle vorhandenen Wörter landen im Set „Englisch“,
und alle vorhandenen Kinder bekommen Zugriff darauf. Lernstand bleibt erhalten.

## Wer darf was

| | Vokabeln und Sets | Profile | Lernstand |
|---|---|---|---|
| Kind | nur zugewiesene Sets lesen | nur eigenes lesen | nur eigenen lesen und schreiben |
| Elternteil | alle Sets lesen, Sets zuweisen (nur im eigenen Konto) | Personen des eigenen Kontos lesen, Namen ändern | Personen des eigenen Kontos lesen |
| Betreiber (Merkmal `is_operator`) | zusätzlich Sets und Wörter schreiben | zusätzlich alle Konten und Profile lesen | nur im eigenen Konto |
| Nicht angemeldet | nichts | nichts | nichts |

Übungstage (Serie und Punkte) sind geregelt wie der Lernstand: jedes Kind nur die eigenen, Eltern lesen die ihres Kontos.
Rangliste: nur für Mitglieder einer (eingeschalteten) Gruppe, und nur in dieser Gruppe. Die Eltern der Person haben sie selbst hineingesetzt (eigene Gruppe oder Beitritt per Gruppen-Code).
Mitglieder sehen von anderen nur Anzeigename, Wochenpunkte, Avatar und Titel, sonst nichts. Kinder lesen die Gruppen-Tabellen nicht.
Avatar, Farbe und Titel ändert jedes Kind nur bei sich selbst.

Gespeichert werden pro Kind nur Benutzername, Anzeigename, gewählter Avatar/Farbe/Titel, Lernstand pro Wort (Stufe, richtig/falsch, zuletzt geübt)
und pro Übungstag die Zahl der Wörter, die Punkte und ob die Tagesaufgabe geschafft wurde.
Von Eltern (nicht von Kindern) zusätzlich die echte E-Mail-Adresse (Anmeldung, Passwort zurücksetzen; nie in der Rangliste) und den Zeitpunkt der Einwilligung. Keine Fotos, keine Geräte-Daten.
Fotos von Vokabelseiten, die du in der Verwaltung ausliest, gehen einmalig an Anthropic (Claude) und werden nicht gespeichert.

## Wenn Supabase pausiert

Kostenlose Supabase-Projekte werden nach einer Woche ohne Nutzung pausiert. Die App läuft dann trotzdem weiter:
Die Vokabeln sind auf dem Gerät zwischengespeichert, und neue Ergebnisse warten, bis die Datenbank wieder erreichbar ist
(oben rechts steht dann „… wartet auf Internet“). Zum Fortsetzen im Supabase-Dashboard auf **Restore project** klicken.

## Sicherung

Ab und zu unter **Table Editor → vocab / progress → Export → CSV** eine Kopie ziehen.

## Konten und Rollen (F41)

Jede Person gehört zu genau einem Konto (Familie oder Einzelperson). Rollen: `kid` und `parent`. Wer die App betreibt,
hat zusätzlich `profiles.is_operator = true`; nur der Betreiber legt Sets und Wörter an, schaltet die Rangliste und ruft die Foto-Funktionen auf.

**Einrichten (einmalig):** `supabase/migration-konten.sql` im SQL Editor ausführen, **zuerst im Test, dann live, bevor** die neue App online geht.
Alle bisherigen Personen kommen in das Konto „Familie Berge“, bisherige Admins werden `parent` mit Betreiber-Merkmal. Danach das Merkmal bei allen außer dir entfernen:

```sql
select username, role, is_operator, account_id from public.profiles order by username;
update public.profiles set is_operator = false where username <> 'stefan';
```

Neue Personen entstehen seit F43 nicht mehr im Dashboard, sondern über die Registrierung (Eltern) und die Verwaltung (Kinder), siehe nächster Abschnitt.
Wer `migration-ebenen.sql` oder `migration-freischaltungen.sql` noch einmal ausführt, muss danach `migration-konten.sql` erneut ausführen.

## Registrierung mit Einladungscode (F43)

Eltern und Einzelpersonen registrieren sich selbst mit einem **Einladungscode** (`registrieren.html`), Kinder legen die Eltern in der Verwaltung an.

**Ablauf:** Du erzeugst auf `betreiber-einladungen.html` (Betreiber, Reiter „Einladungen“) einen Code (Familie oder Einzelperson, Nutzungen, Gültigkeit, Notiz) und schickst den Link
(`…/registrieren.html?code=VOKA-XXXX-XXXX`). Wer ihn einlöst, gibt Name, E-Mail, Passwort und den Haken zu den Datenschutzhinweisen an, bestätigt die E-Mail und meldet sich in `admin.html` an
(E-Mail oder Benutzername und Passwort, „Passwort vergessen?“ schickt einen Link). Dort legt das Elternteil Kinder an (Name, Benutzername, PIN mit 6 bis 8 Ziffern (zu leichte wie 123456 oder 111111 lehnt `pinWeak` ab), höchstens 6 Kinder, Konstante `MAX_KINDER`),
ändert PINs, entfernt Kinder und lädt über „Elternteil einladen“ ein zweites Elternteil ein (Code für eine Person, 14 Tage). Kinder melden sich wie bisher in der App an.
Einzelpersonen können sich in der App mit E-Mail und Passwort anmelden.
**Vor F44 (Rechtstexte) nur Familie und Freunde einladen.** Der Haken hat bis dahin einen Platzhaltertext.

**Einrichten (einmalig), Reihenfolge einhalten, zuerst im Test, dann live:**
1. `supabase/migration-registrierung.sql` im SQL Editor ausführen (setzt `migration-konten.sql` voraus, ist idempotent). Sie ersetzt den Trigger `handle_new_user()`:
   Wer ohne gültigen Code und ohne Server-Metadaten einen Benutzer anlegt, scheitert. **Personen im Dashboard anlegen geht danach nicht mehr** (für den Notfall: `app_metadata` mit `account_id` und `role` setzen).
   Wer `migration-konten.sql` noch einmal ausführt, muss danach `migration-registrierung.sql` erneut ausführen.
2. Edge Function veröffentlichen: `supabase functions deploy personen` (kein zusätzliches Secret nötig; der Service-Schlüssel ist in Supabase vorhanden). Optional `KIDS_EMAIL_DOMAIN`, falls sich die Kinder-Domain ändert.
3. Lokal ist das schon in `supabase/config.jsonc` gesetzt (nach `supabase stop` und `supabase start` aktiv). Live im Dashboard unter **Authentication → Sign In / Providers → Email**: **Allow new users to sign up** an, **Confirm email** an, **Minimum password length** bei **6** lassen (nicht auf 8 erhöhen: Supabase lehnt sonst auch über die Admin-API die 6-stelligen Kinder-PINs ab; die 8 Zeichen für Eltern prüfen `registrieren.html` und das Formular „Neues Passwort“ selbst).
   Unter **Authentication → URL Configuration** die Adresse von `admin.html` (live und, zum Testen, `http://localhost:8001/admin.html`) bei **Redirect URLs** eintragen.
   Eigener E-Mail-Versand (Custom SMTP, `noreply@stefanberge.com`) ist eingerichtet. Lokal landen Mails im Inbucket (http://127.0.0.1:54324), siehe „Mails lokal testen (F74)“.
4. Erst danach die neue App-Version mergen.

### Passwort zurücksetzen und Anmelde-Link (F78)

`konto.html` (Link „Passwort vergessen?“ in `admin.html` und `index.html`, Knopf „Passwort ändern“ im Reiter „Ich“ für Eltern): Passwort-vergessen-Mail, Anmelde-Link per Mail ohne Passwort (legt nie ein Konto an), neues Passwort setzen und im angemeldeten Zustand Passwort ändern. Auf Anfrage gibt es immer dieselbe Antwort, egal ob es die Adresse gibt. Kinder haben keine echte Adresse: Die Seite verweist sie an die Eltern, die PIN setzen weiterhin die Eltern.
**Keine Migration.** Einrichten live (einmalig, vor dem Mergen):
1. Dashboard **Authentication → URL Configuration → Redirect URLs**: die Adresse von `konto.html` eintragen (live und zum Testen `http://localhost:8001/konto.html`).
2. Dashboard **Authentication → Emails → Templates**: bei **Reset password** den Betreff „Vokabelheft: neues Passwort wählen“ und den Inhalt aus `supabase/templates/recovery.html` einfügen, bei **Magic link** „Vokabelheft: dein Anmelde-Link“ und `supabase/templates/magic_link.html`. Lokal ist das in `supabase/config.jsonc` gesetzt (nach `supabase stop` und `supabase start` aktiv).
Lokal testen: Mail anfordern, die Mail im Inbucket (http://127.0.0.1:54324) öffnen, auf den Link klicken. Mail-Limit lokal 100 pro Stunde (F74).

Tests: `psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/registrierung.sql` (ändert nichts) und
`deno test --allow-env --allow-read --import-map=supabase/tests/personen-importmap.json supabase/tests/personen.test.ts` (Edge Function mit Ersatz-Client).

## Mails lokal testen (F74)

Die lokale Supabase (`supabase start`) verschickt **keine echten Mails**. Alles, was die App sonst per Mail schickt
(Bestätigung bei der Registrierung, „Passwort vergessen?“), landet in einem Test-Postfach (Inbucket):

- **Adresse:** http://127.0.0.1:54324 (die Seiten `registrieren.html` und „Passwort vergessen?“ in `admin.html` zeigen den Link lokal selbst an).
- **Ablauf:** auf `registrieren.html` mit Einladungscode registrieren, dann im Postfach die Mail öffnen und auf den Bestätigungslink klicken. Der Link führt zu `admin.html`.
- Als Adresse geht jede erfundene, z. B. `eltern1@example.com`. Im Postfach siehst du alle Mails aller Adressen.
- **Einstellungen** stehen in `supabase/config.jsonc` (`enable_confirmations`, `site_url`, `additional_redirect_urls` für Port 8000 und 8001, `rate_limit.email_sent`).
  Nach jeder Änderung dort: `supabase stop`, dann `supabase start`, sonst gelten die alten Werte.
- Der Link gehört zur Adresse, mit der du die Seite geöffnet hast (`localhost` oder `127.0.0.1`, Port 8000 oder 8001). Bleib in einem Tab bei einer Adresse.
- Funktioniert der Link nicht oder fehlt die Mail: Postfach neu laden, Docker prüfen (`supabase status`), Registrierung mit anderer Adresse wiederholen.

## Sets mit Eigentümer und Freigabe (F42)

**Einrichten (einmalig):** `supabase/migration-sets-eigentuemer.sql` im SQL Editor ausführen, **zuerst im Test, dann live, bevor** die neue App online geht (setzt F41 voraus, ist idempotent).
Bestehende Sets gehören danach dem ältesten Konto (Familie Berge) und bleiben privat. Jedes Konto bekommt einen 8-stelligen **Konto-Code** (unter „Konto“ in der Verwaltung).
Jedes Elternteil kann eigene Sets anlegen und pflegen. **Teilen** mit einer anderen Familie geht über deren Konto-Code und wirkt sofort (nur lesen, die andere Familie kann es ausblenden, 10 Fehlversuche pro Stunde). **Für alle freigeben** kann zunächst nur der Betreiber; den Antrag für alle Eltern schaltest du auf `betreiber.html` ein (`app_settings.share_all_parents`), dann prüfst du die Anträge dort.
Anträge, Premium-Sets und Freischaltungen pro Konto pflegt der Betreiber auf den Betreiber-Seiten `betreiber.html` (Konten, Freischaltungen) und `betreiber-sets.html` (Anträge, Premium) (Link „Betreiber“ oben in der Verwaltung). Wer die Migration noch nicht eingespielt hat, sieht die Verwaltung wie vorher.
Wer `migration-konten.sql` noch einmal ausführt, muss danach `migration-sets-eigentuemer.sql` erneut ausführen.
Test: `psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/sets.sql`

**Ranglisten-Gruppen (F30):** `supabase/migration-ranglisten-gruppen.sql` einmal im SQL Editor ausführen (zuerst Test, dann live; setzt F41, F42 und F72 voraus, idempotent), BEVOR die neue App-Version online geht. War die Rangliste bisher eingeschaltet (`app_settings.ranking_enabled`), entsteht beim ersten Lauf pro Konto mit Kindern eine Gruppe „Familie …“ mit den Kindern (Eltern nicht). Der globale Schalter entfällt. Ersetzt außerdem `move_person()` (Kind verlässt beim Verschieben alle Gruppen). Solange die Migration fehlt, zeigt die App die alte Rangliste. Wer `migration-person-verschieben.sql` danach noch einmal ausführt, verliert nichts (die Datei enthält den Gruppen-Teil mit Prüfung).
Test: `psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/ranglisten.sql`

**Kind in andere Familie verschieben (F72):** `supabase/migration-person-verschieben.sql` einmal im SQL Editor ausführen (zuerst Test, dann live; setzt F41/F42 voraus, idempotent). Danach auf `betreiber.html` Kind und Zielfamilie wählen und zweimal „Verschieben“ drücken. Lernstand, Punkte und Abzeichen bleiben beim Kind; Rangliste und Verwaltung wechseln mit. Zuweisungen zu Sets, die die neue Familie nicht sehen darf (z. B. private Sets der alten Familie), entfallen, die übrigen bleiben. Ziel nur Familienkonten, verschoben werden nur Kinder.
Test: `psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/verschieben.sql`

**Test der Zugriffsregeln** (lokale Datenbank, ändert nichts):
`psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/konten.sql`


## Datenschutz, Impressum und Datenexport (F44)

- `impressum.html` und `datenschutz.html` sind Entwürfe mit **gelb markierten Platzhaltern** (Anschrift, E-Mail, Bundesland). Vor der offenen Beta ausfüllen und prüfen lassen, siehe `docs/RECHTLICHES.md` (inkl. Verträge mit Supabase, GitHub, United Domains, Anthropic). Die Links stehen im Footer jeder Seite.
- Migration: `supabase/migration-datenschutz.sql` im SQL Editor ausführen (neue Spalte `profiles.consent_version`, `handle_new_user()` ersetzt), danach `supabase functions deploy personen` (neue Aktion `daten_export`), dann die neue App-Version veröffentlichen. Ohne Migration schlägt die Registrierung fehl (die App sendet die Version mit).
- Konto-Seite (`konto.html`): „Meine Daten“ lädt alle Daten des eigenen Kontos als JSON (nicht für Betreiber-Konten).
- Tests: `node --test "tests/*.test.js"`, Function: `deno test --allow-env --allow-read --import-map=supabase/tests/personen-importmap.json supabase/tests/personen.test.ts`, SQL: `supabase/tests/registrierung.sql`.


## Offene Registrierung (F46b)

Anmeldung ohne Einladungscode, mit Schutz. Der Schalter ist **aus**, bis du ihn auf `betreiber-system.html` einschaltest.

**Einrichten (zuerst lokal, dann live):**
1. `supabase/migration-offene-registrierung.sql` im SQL Editor ausführen (nach `migration-tarife.sql` und `migration-inaktive-konten.sql`, wiederholbar).
2. **Danach** `supabase functions deploy vokabeln-foto vokabeln-saetze` (eigene Meldung bei vollem Tagesbudget) und `supabase functions deploy konten-aufraeumen --no-verify-jwt`.

**Vor dem Einschalten:** Impressum mit Anschrift (F88), Datenschutzerklärung prüfen (offene Anmeldung, Löschung nie bestätigter Konten nach 7 Tagen), F45. Außerdem im Supabase-Dashboard:
- **Authentication → Sign In / Providers → Email:** **Confirm email** muss an bleiben.
- **Authentication → Rate Limits:** die Grenzen für E-Mails pro Stunde und für Anmeldungen je IP (5 Minuten) niedrig halten, z. B. 30 Mails pro Stunde. Das ist der eigentliche Schutz gegen Massenversand, denn der Anmelde-Endpunkt ist auch ohne die Seite erreichbar.

**Schutz:**
- Ohne Code gibt es immer nur ein Elternkonto im Tarif Gratis, nie ein Betreiberkonto.
- Höchstens 30 neue offene Konten pro Tag (Zahl auf `betreiber-system.html`). Einladungscodes gehen auch, wenn die Grenze erreicht ist.
- Wegwerf-Adressen stehen in `blocked_domains`. Ergänzen im SQL Editor: `insert into blocked_domains values ('beispiel.de');`
- Alle Gratis-Konten zusammen haben höchstens 50 KI-Versuche pro Tag (auch fehlgeschlagene zählen), Zahl auf `betreiber-system.html`.
- Nie bestätigte offene Konten löscht die Function `konten-aufraeumen` nach 7 Tagen (nur mit `KONTEN_LIVE=true`, siehe „Inaktive Konten“; Antwortfeld `unbestaetigt`).
- Kein Captcha; ein unsichtbares Feld im Formular fängt einfache Programme ab.

Wird `migration-konten.sql`, `migration-registrierung.sql` oder `migration-datenschutz.sql` erneut ausgeführt, danach `migration-offene-registrierung.sql` nochmal (sonst geht nur noch die Anmeldung mit Code).
Test: `supabase/tests/offene-registrierung.sql`.

## Inaktive Konten (F44b)

Konten, die 24 Monate lang niemand benutzt hat (keine Anmeldung, keine Übung), bekommen eine Erinnerungs-E-Mail an alle Eltern und werden 30 Tage später samt Kindern, Lernstand und eigenen Sets gelöscht (geteilte Sets gehen wie bei „Konto löschen“ an den Betreiber). Wer sich in der Zwischenzeit anmeldet oder übt, bleibt. Betreiber-Konten werden nie angefasst. Je Lauf höchstens 50 Mails und 20 Löschungen.

Einrichtung (einmalig, in dieser Reihenfolge):
1. `supabase/migration-inaktive-konten.sql` im SQL Editor ausführen (zuerst lokal, dann live).
2. Secrets der Function setzen (Dashboard → Edge Functions → Secrets oder `supabase secrets set`): `CRON_SECRET` (langer Zufallswert), `SMTP_HOST` (`smtps.udag.de`), `SMTP_PORT` (`465`), `SMTP_USER`, `SMTP_PASS` (Zugang von noreply@stefanberge.com bei United Domains), `SMTP_FROM` (z. B. `Vokabelheft <noreply@stefanberge.com>`), optional `SITE_URL` (Standard `https://vokabeltrainer.stefanberge.com`).
3. `supabase functions deploy konten-aufraeumen --no-verify-jwt` und danach `supabase functions deploy personen` (nutzt jetzt gemeinsamen Code aus `_shared/`).
4. GitHub → Settings → Secrets and variables → Actions: `KONTEN_AUFRAEUMEN_URL` (`https://<projekt>.supabase.co/functions/v1/konten-aufraeumen`) und `CRON_SECRET` (derselbe Wert wie in Supabase).
5. Nach dem Merge: Actions → „Inaktive Konten aufräumen“ → Run workflow mit „Nur zählen“ (Trockenlauf). Die Antwort zeigt, wie viele Konten gemahnt, gelöscht oder zurückgesetzt würden. (GitHub zeigt den Knopf erst, wenn die Datei auf main liegt.) Der tägliche Zeitplan (03:17 UTC) läuft bis dahin ebenfalls nur als Trockenlauf.
6. **SMTP prüfen:** Run workflow mit Adresse im Feld „Probe-Mail an diese Adresse“ (z. B. deine eigene). Es geht eine Mail mit dem Betreff „Probe: Erinnerungs-Mail des Vokabelhefts“ raus, sonst passiert nichts. Kommt der Lauf rot zurück, stimmen die SMTP-Secrets nicht. Ein Lauf mit `fehler` > 0 wird ebenfalls rot, dann schickt GitHub dir eine Mail.
7. Erst wenn der Trockenlauf passt: Settings → Secrets and variables → Actions → Variables → `KONTEN_LIVE` = `true`. Ab dann verschickt und löscht der Zeitplan wirklich. (GitHub pausiert Zeitpläne, wenn das Repository 60 Tage lang keine Aktivität hat.)

Tests: `deno test --allow-env --allow-read --import-map=supabase/tests/personen-importmap.json supabase/tests/konten-aufraeumen.test.ts`, SQL: `supabase/tests/inaktive-konten.sql`.

## Betreiber-Ansicht (F47)

Einmalig `supabase/migration-betreiber.sql` im SQL Editor ausführen (zuerst lokal, dann live), danach `supabase functions deploy vokabeln-foto vokabeln-saetze` (die Functions prüfen jetzt die Freigabe des Kontos und schreiben das Nutzungsprotokoll). Bis zum Deploy laufen die alten Functions unverändert weiter (nur Betreiber). Wichtig: Die Migration vor dem Deploy ausführen, sonst fehlt die Datenbankfunktion `has_feature` und auch der Betreiber bekommt eine Fehlermeldung.

- **Konten** (`betreiber.html`): alle Konten mit Tarif, Personen, Sets/Wörtern, zuletzt aktiv und KI-Aufrufen der letzten 30 Tage. Der Betreiber sieht nur Zählwerte, keine Lerndaten. Der Tarif ist bis F46 nur eine Anzeige.
- **Funktionsfreigaben:** Haken „Foto auslesen“ und „Sätze erzeugen“ (Beispielsätze) je Konto. Eltern des Kontos sehen die Knöpfe dann auf der Seite Vokabeln (Reiter Import) und die Functions lassen sie durch. Achtung Datenschutz: Das Foto einer Buchseite geht dann auch im Auftrag von Eltern an die Claude-API (Anthropic); die Datenschutzerklärung nennt Anthropic ggf. noch nicht für Eltern-Aufrufe.
- **System** (`betreiber-system.html`): Schalter „Foto-Funktion“ (Notbremse bei Kosten, gilt für alle, auch für dich) und Ranglisten-Moderation (alle Ranglisten ausschalten oder löschen, ohne Beitrittscode).
- Test: `psql … -f supabase/tests/betreiber.sql` (Transaktion mit Rollback).

## Starter-Sets schützen (F90)

Einmal `supabase/migration-starter-schutz.sql` im SQL Editor ausführen (zuerst lokal, dann live), wiederholbar. Danach können nur noch Betreiber Starter-Sets löschen, ändern, zurückziehen oder teilen, auch Eltern aus deiner eigenen Familie nicht mehr. Löschen: Betreiber → Sets, in der Liste „Eigene Sets“, nur wenn das Set leer ist (erst die Wörter auf der Seite Vokabeln löschen). Wurde `migration-sets-eigentuemer.sql` oder `migration-set-werkstatt.sql` danach nochmal ausgeführt, die Starter-Schutz-Migration erneut ausführen. Test: `supabase/tests/starter-schutz.sql`.

## Tarife (F46a)

Einmal `supabase/migration-tarife.sql` im SQL Editor ausführen (zuerst lokal, dann live; nach `migration-betreiber.sql`), **danach** `supabase functions deploy personen vokabeln-foto vokabeln-saetze`. Ohne die Migration lehnen die neuen Foto- und Beispielsatz-Funktionen jeden Aufruf ab. Bestehende Konten (Tarif Beta) verhalten sich wie vorher.

- **Grenzen** stehen in der Tabelle `plan_limits` (leer = unbegrenzt, 0 = nicht enthalten), Änderung im SQL Editor ohne Deploy, z. B. `update plan_limits set value = 40 where plan = 'family' and key = 'photo_import';`.
- **Tarif und Ablaufdatum** setzt du auf `betreiber.html` je Konto. Nach dem Datum gilt Gratis. Gelöscht wird nichts, nur Neues über der Grenze wird abgelehnt.
- **Teilen** ist nie begrenzt. Begrenzt ist, wie viele geteilte Sets ein Gratis-Konto nutzt (3), weitere „warten auf Platz“.
- **Funktionsfreigaben** (Haken auf `betreiber.html`) gehen weiter am Tarif vorbei.
- Wird `migration-betreiber.sql`, `migration-sets-eigentuemer.sql` oder `migration-ranglisten-gruppen.sql` erneut ausgeführt, danach `migration-tarife.sql` nochmal.
- Test: `supabase/tests/tarife.sql` und `deno test --allow-env --allow-read --import-map=supabase/tests/vokabeln-set-importmap.json supabase/tests/tarife.test.ts`.

### KI-Kosten und Jahreskontingente (F49a)

Einmal `supabase/migration-ki-kosten.sql` ausführen (lokal, dann live; per „Live deployen“ automatisch, sie steht im Manifest), **danach** `supabase functions deploy vokabeln-foto vokabeln-saetze`. Ohne den Deploy bleibt die Messung leer, sonst ändert sich nichts.

- **Kosten ansehen:** `betreiber-system.html`, Karte „KI-Kosten“ (je Funktion und Modell, 30 Tage / 90 Tage / 12 Monate), in `betreiber.html` je Konto in der Spalte der KI-Aufrufe. Gespeichert werden nur Tokenzahlen, keine Inhalte. Aufrufe vor dem Deploy stehen als „nicht gemessen“ da.
- **Preise je Modell:** Tabelle `ai_model_prices` (Cent je Million Tokens, Annahme 1 US-$ = 0,90 €). Ändern im SQL Editor, z. B. `update ai_model_prices set input_cents_per_mtok = 200, output_cents_per_mtok = 1000 where model = 'claude-sonnet-5-6';`, neues Modell mit `insert`. Ein Modell ohne Preis erscheint als „kein Preis hinterlegt“.
- **Jahreskontingent:** `plan_limits.period = 'year'` zählt die letzten 365 Tage (gleitend). Startwerte Familie 120 Scans und 24 Beispielsatz-Läufe pro Jahr, Einzel 60 und 12; Monatstarife `family_month` (10 und 2 je Monat) und `single_month` (5 und 1) wählst du auf `betreiber.html` je Konto. Ändern wie oben per `update plan_limits`.
- Wird `migration-tarife.sql` erneut ausgeführt, danach `migration-ki-kosten.sql` nochmal.
- Test: `supabase/tests/ki-kosten.sql` (psql) und der Deno-Test `tarife.test.ts` (siehe oben).

## Bezahlen mit Stripe (F49b, Testmodus)

Das Bezahlen ist gebaut, aber **ausgeschaltet**: Solange `app_settings.payments_enabled` aus ist (Standard), sehen nur Betreiber die Abo-Karte auf `konto.html`, und die Function `bezahlen` lehnt Käufe anderer Konten mit 403 ab. Kinder sehen nie etwas davon (nur Eltern). Rechtstexte, Kündigungsseite, Erinnerungs-Mails und Preise auf der Startseite fehlen noch (F49c bis F49e); vor dem Einschalten für alle müssen sie da sein.

**Was passiert:** „Weiter zur Bezahlung“ ruft die Function `bezahlen` auf, die bei Stripe eine Checkout-Sitzung anlegt (Preis, Intervall und Name kommen aus der Tabelle `price_list`, im Stripe-Dashboard brauchst du **keine** Produkte oder Preise). Der Browser wird auf die Stripe-Seite weitergeleitet (kein Stripe-Skript in unseren Seiten). Danach ruft Stripe die Function `stripe-webhook` auf; sie prüft die Signatur und setzt per `grant_paid_plan` den Tarif des Kontos bis Periodenende + 3 Tage. Jede Zahlung steht in `payments`, das Abo in `subscriptions`. Endet das Abo, gilt wieder `free`, gelöscht wird nichts. Wer in der Probezeit (Beta) kauft, zahlt erst, wenn die Gratiszeit endet (`trial_end`).

**Einmal einrichten (nur Testmodus, keine Firmen- oder Bankdaten nötig):**

1. Auf https://dashboard.stripe.com ein Konto anlegen, oben den **Testmodus** eingeschaltet lassen (Stripe nennt die Testumgebung jetzt auch „Sandbox“; wähle die Sandbox bzw. Testumgebung, nie die Live-Umgebung). Keine Firmendaten, keine Bankverbindung eintragen und nicht „Konto aktivieren“ klicken.
2. **Entwickler → API-Schlüssel**: den *geheimen Schlüssel* (`sk_test_…`) kopieren. Den Schlüssel nirgends in den Chat oder ins Repo schreiben.
3. **Einstellungen → Billing → Kundenportal**: Portal aktivieren und einmal speichern (Zahlungsmethode ändern, Rechnungen, Abo kündigen erlauben). Ohne gespeichertes Portal schlägt „Abo verwalten“ fehl.
4. Die Function braucht zwei Secrets: `STRIPE_SECRET_KEY` (der `sk_test_…`) und `STRIPE_WEBHOOK_SECRET` (`whsec_…`, siehe unten). Ein Live-Schlüssel (`sk_live_…`) wird abgelehnt, solange nicht zusätzlich `STRIPE_ALLOW_LIVE=1` gesetzt ist.

**Lokal testen (iMac):**

1. Migration einspielen: `supabase/migration-zahlung.sql` (psql oder Studio), danach Functions mit einer Datei `supabase/functions/.env` starten (steht in `.gitignore`, wird nie committet). Du trägst sie selbst ein:
   ```
   STRIPE_SECRET_KEY=sk_test_…
   STRIPE_WEBHOOK_SECRET=whsec_…
   ```
2. Stripe-CLI: `brew install stripe/stripe-cli/stripe`, dann `stripe login`, dann `stripe listen --events checkout.session.completed,customer.subscription.created,customer.subscription.updated,customer.subscription.deleted,invoice.paid,invoice.payment_failed --forward-to http://127.0.0.1:54321/functions/v1/stripe-webhook` (die aktuelle CLI verlangt die Ereignisse mit `--events`). Die Zeile „Your webhook signing secret is whsec_…“ ist das `STRIPE_WEBHOOK_SECRET` für die `.env`.
3. `supabase functions serve --env-file supabase/functions/.env --no-verify-jwt` (lokal ohne JWT-Prüfung, damit der Webhook durchkommt). Webserver wie gewohnt auf Port 8001.
4. Als Betreiber (`stefan`) `http://localhost:8001/konto.html` öffnen: Karte „Abo“ mit Hinweis „Testmodus“. Jahresplan ist vorausgewählt. „Weiter zur Bezahlung“, auf der Stripe-Seite Testkarte `4242 4242 4242 4242`, beliebiges Datum in der Zukunft, beliebige CVC. Zurück auf `konto.html` erscheint nach ein paar Sekunden „Dein Abo ist aktiv“, „Mein Tarif“ zeigt den neuen Tarif.
5. Weitere Fälle: Karte `4000 0000 0000 0341` (Zahlung scheitert beim Verlängern), „Abo verwalten“ (Kundenportal, Abo kündigen), `stripe trigger invoice.payment_failed`. Ein normales Konto (`eltern2`) sieht die Karte **nicht**; erst wenn du auf `betreiber-system.html` „Bezahlen für alle Eltern freischalten“ anhakst.

**Live (später, nicht jetzt):** Webhook im Stripe-Dashboard unter *Entwickler → Webhooks → Endpunkt hinzufügen* mit der Adresse `https://<project-ref>.supabase.co/functions/v1/stripe-webhook` und den Ereignissen `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`. Secrets in Supabase unter *Edge Functions → Secrets*. „Live deployen“ deployt `stripe-webhook` automatisch mit `--no-verify-jwt`. Echtes Geld erst nach Klärung von Gewerbe und Steuer.

Tests: `supabase/tests/zahlung.sql` (psql) und `deno test --allow-env --allow-read supabase/tests/zahlung.test.ts` (Signatur, Ereignisse, Formularkodierung).

## Plausibilitätsgrenzen für Punkte (F28)

Einmal `supabase/migration-ranglisten-grenzen.sql` ausführen (lokal, dann live; per „Live deployen“ geht es automatisch, sie steht im Manifest). Sie legt zwei Trigger an: `deck_days` wird auf höchstens 2000 gewertete Antworten je Tag und Set und 15 Punkte je Antwort gekappt, Tage älter als 60 Tage oder mehr als 1 Tag in der Zukunft werden übersprungen (auch bei `practice_days`). Es wird nie abgelehnt, damit der Upload eines ehrlichen Kindes nie hängen bleibt, und schon gespeicherte Werte werden nie verkleinert. Das ist Schadensbegrenzung, kein Beweis: Wer schummelt, kommt weiter auf höchstens 30 000 Punkte je Tag und Set. Zahlen: `POINTS_MAX_PER_ANSWER`, `DAY_ANSWERS_MAX`, `DAY_WINDOW_PAST` in `rules.js` (ein Test prüft, dass sie zur Migration passen). Vorher (nur lesend) prüfen, ob es schon auffällige Zeilen gibt: `select profile_id, datum, deck_id, words, points from deck_days where words > 2000 or points > words * 15 order by points desc;`. Test: `supabase/tests/ranglisten-grenzen.sql`.

## Functions nur von der eigenen Adresse (F13)

Die vier Functions, die der Browser aufruft (`personen`, `vokabeln-foto`, `vokabeln-saetze`, `vokabeln-set`), erlauben CORS nur von `https://vokabeltrainer.stefanberge.com` sowie `http://localhost:8001` und `http://127.0.0.1:8001` (Datei `supabase/functions/_shared/cors.ts`). Zieht die App auf eine andere Adresse um, diese zusätzlich als Secret setzen: `supabase secrets set ALLOWED_ORIGINS=https://neue-adresse.de` (mehrere mit Komma), sonst scheitern Kind anlegen, Foto-Import, Beispielsätze und Set-Werkstatt mit einem CORS-Fehler im Browser. Nach dem Deploy sofort auf der echten Adresse ein Kind anlegen und prüfen. Test: `deno test --allow-env supabase/tests/cors.test.ts`.

## Live-Deploy per Knopf

Statt Migrationen von Hand im SQL Editor auszuführen und Functions im Terminal zu deployen, startest du in GitHub einen Ablauf: **Actions → „Live deployen“ → Run workflow**, links bei „Use workflow from“ den **Branch** wählen (auch einen PR-Branch, so kannst du vor dem Merge live gehen). Vor dem Start musst du den Lauf in GitHub noch einmal freigeben (Environment `live`, du bist Reviewer). Danach läuft alles automatisch: erst die Migrationen, die live noch fehlen (in der Reihenfolge aus `supabase/deploy/manifest.txt`), dann die Functions. Bei einem Fehler stoppt der Ablauf; die gerade laufende Migration wird zurückgerollt, schon erledigte bleiben stehen. **Gemergt wird weiterhin von dir.** Der Knopf funktioniert, sobald die Datei `live-deploy.yml` auf `main` liegt (GitHub zeigt Workflows erst dann an).

Die Datenbank führt Buch: Tabelle `deploy.migrations` (nicht über die App erreichbar). Eine Migration läuft live nur, wenn sie dort noch nicht steht.

### Einmal einrichten (ca. 10 Minuten)

1. **Zugangstoken:** supabase.com → Konto-Menü → *Access Tokens* → *Generate new token*, Namen z. B. `github-deploy`, Token kopieren.
2. **Datenbank-Verbindung (wichtig: Session Pooler, nicht „Direct“):** Supabase-Projekt → oben *Connect* → Reiter *Session pooler* (Port 5432) → die Zeile *URI* kopieren, `[YOUR-PASSWORD]` durch das Datenbank-Passwort ersetzen (Passwort vergessen: *Project Settings → Database → Reset database password*; der Server nutzt die Verbindung nur im Lauf). Die „Direct connection“ geht nur über IPv6, das haben GitHub-Runner nicht. Sie sieht so aus: `postgresql://postgres.<ref>:<Passwort>@aws-0-eu-west-1.pooler.supabase.com:5432/postgres`.
3. **Project-Ref:** der Teil `<ref>` aus der Projekt-URL (`https://<ref>.supabase.co`).
4. **GitHub:** Repo → *Settings → Environments → New environment*, Name `live`. Dort *Required reviewers* anhaken und dich eintragen, *Prevent self-review* **nicht** anhaken (du bist allein). Unter *Environment secrets* drei Secrets anlegen: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_URL`, `SUPABASE_PROJECT_REF`. Die Secrets gehören ins **Environment**, nicht ins Repository, denn nur dort greift deine Freigabe. Die Secrets nie in einen Chat oder Issue schreiben.
5. **Startstand eintragen (einmal):** Actions → Live deployen → Modus „nur prüfen“. Das Log zeigt unter „Stichproben“, welche Migrationen in der Live-Datenbank schon wirken (OK/FEHLT). Fehlt eine, die älter ist als die letzte erledigte (z. B. `migration-leere-konten.sql`), dann erst von Hand nachholen oder mit „deployen“ laufen lassen. Dann Modus „Startstand eintragen“ und in `startstand` die **letzte** schon live eingespielte Migration eintragen (z. B. `migration-tarife.sql`). Alles bis dahin gilt ab jetzt als erledigt und läuft nie wieder (wichtig, weil ältere Migrationen neuere Stände überschreiben würden).

### Alltag

- Neue Migration: Dateiname **ans Ende** von `supabase/deploy/manifest.txt` schreiben (der Test `tests/deploy.test.js` meldet es, wenn das fehlt). Muss eine ältere Migration danach nochmal laufen (siehe Hinweise oben), Eintrag mit `#2` wiederholen, z. B. `migration-tarife.sql#2`.
- Live gehen: Branch wählen, Modus „deployen“, bei „functions“ `alle` lassen oder nur die geänderten nennen (`personen vokabeln-foto`, oder `keine`). „nur prüfen“ zeigt vorher, was offen ist, und ändert nichts.
- Lokal testen geht mit demselben Skript: `DB_URL=postgresql://… supabase/deploy/migrate.sh status|anwenden` (die lokale Datenbank hat dann ihr eigenes Buch).
- Sicherheit: Nur Personen mit Schreibrecht im Repo können den Knopf drücken; ohne deine Freigabe sieht der Lauf die Secrets nicht. Die Logs enthalten nur Dateinamen und Fehlermeldungen. Gib einen Lauf nur frei, wenn du den Branch kennst, denn der Lauf führt den Code des gewählten Branches mit den Secrets aus.

## Startseite für Besucher (F48)

`start.html` (erreichbar unter `<Adresse>/start.html`) erklärt Eltern die App. Die Hauptadresse bleibt die App, damit installierte iPad-Apps nichts merken.

- Name, Kernaussage und Kontaktadresse stehen in `js/shared/brand.js` **und** als Text in `start.html` (für Linkvorschauen ohne JavaScript). Ändern: beides anpassen, `node --test "tests/*.test.js"` meldet, wenn sie auseinanderlaufen.
- Die Seite fragt `signup_mode()`: Registrierung nur mit Einladung (Standard, auch bei Fehler) oder offen („Kostenlos starten“). Der Schalter bleibt in betreiber-system.html.
- Preise: kein Abschnitt, solange `PRICES` in `brand.js` `null` ist. Mit der Bezahlung (F49) dort füllen.
- Suchmaschinen: `start.html` hat `noindex`. Zum Freigeben die Zeile entfernen und `robots.txt` und `sitemap.xml` mit der Domain aus `BRAND.domain` anlegen (erst nach F88, Datenschutz-Prüfung, Rate Limits, endgültigem Namen).
- Domain- oder Namenswechsel (F94, F95): `brand.js`, `start.html`, `manifest.webmanifest`, Icons; der Rest der Seite ist relativ.

## Inhalte sicher ändern (F133, Stufe 1 und 2)

Einmalig `supabase/migration-inhalte-schutz.sql` ausführen (läuft auch über „Live deployen“, steht in `supabase/deploy/manifest.txt`; keine Function nötig). Ohne die Migration läuft alles wie vorher, es fehlen nur die neuen Knöpfe. Konzept: `docs/` bzw. Projektordner `inhalte-freigabe/F133-spezifikation.md`.

- **Archivieren statt Löschen** (vokabeln.html): „Archivieren“ nimmt ein Wort aus App, Pfaden und Zählung, der Lernstand bleibt. Reiter **Archiv**: zurückholen, oder endgültig löschen (zwei Klicks, mit Zahl der Betroffenen; löscht auch den Lernstand). Ein Wort mit Lernstand lässt sich nicht mehr direkt löschen (Datenbank-Trigger), Wörter ohne Lernstand schon. Ein Import holt ein archiviertes Wort mit gleicher Id zurück.
- **Verlauf und Rückgängig** (Reiter **Verlauf** auf vokabeln.html, „Verlauf der zentralen Pfade“ auf betreiber-pfade.html): `content_log` hält jede Änderung an Wörtern, Units, Sets und Pfaden mit altem und neuem Wert fest. „Rückgängig“ geht, solange die Zeilen seitdem nicht erneut geändert wurden. Eine umbenannte Unit benennt man zurück. Der Lernstand eines endgültig gelöschten Worts kommt nicht zurück. Einträge werden nach 12 Monaten aufgeräumt.
- **Betroffene**: nach dem Ändern von Fremdwort oder Deutsch und vor dem endgültigen Löschen zeigt die Seite, wie viele Personen und Familien Lernstand auf dem Wort haben (nur Zahlen).
- **Wörter verschieben** (F131, vokabeln.html): Wörter ankreuzen, Set und Unit wählen, „Verschieben“. Wort-Ids und Lernstand bleiben. Die Meldung nennt Kinder ohne Zugriff auf das Ziel-Set und Pfade, die die alte Unit nutzen.
- **Unit umbenennen** zieht jetzt Pfad-Schritte, den Diktat-/Puzzle-Stand (`path_done`) und übersprungene Units mit.
- **Sperre**: Starter-Sets, Premium-Sets, vom Betreiber für alle freigegebene Sets und alle zentralen Lernpfade sind gesperrt. Änderungen lehnt die Datenbank ab (auch Import und Werkstatt), bis der Betreiber über „Zum Ändern entsperren“ für 30 Minuten öffnet (vokabeln.html bzw. betreiber-pfade.html). Neue zentrale Pfade und neu angelegte gesperrte Sets sind 30 Minuten offen, die Reihenfolge der Pfade lässt sich immer ändern. Private Sets (auch die der Familie des Betreibers) und Sets von Eltern bleiben frei. Im SQL Editor (ohne angemeldete Person) gilt die Sperre nicht.
- Test: `psql … -f supabase/tests/inhalte-schutz.sql` (ändert nichts) und `node --test tests/inhalte.test.js`.

**Einmalig einrichten für F146a (Antwortverlauf):** `supabase/migration-antwortverlauf.sql` ausführen (läuft auch über „Live deployen“), danach `supabase functions deploy personen konten-aufraeumen` (Export und tägliches Löschen nach 12 Monaten). Gespeichert wird erst, wenn ein Elternteil auf „Lernende“ die Datenschutz-Version bestätigt hat (neue Konten stimmen ihr bei der Registrierung zu); je Person gibt es einen Schalter und einen Knopf zum Löschen. Ohne die Migration läuft alles wie bisher. Test: `supabase/tests/antwortverlauf.sql`.
