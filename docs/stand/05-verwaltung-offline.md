# Stand: Admin-Seite, Importformate, Offline und Synchronisation, Mehrsprachigkeit

(Teil von `docs/STAND.md`, Übersicht dort.)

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

