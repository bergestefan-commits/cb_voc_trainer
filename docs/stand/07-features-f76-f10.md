# Stand: Features F76 bis F10 (Konten, Verwaltung, Tarife, Bezahlung, Sätze, 0.54 bis 0.75)

(Teil von `docs/STAND.md`, Übersicht dort.)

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

