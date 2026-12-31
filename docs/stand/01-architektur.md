# Stand: Architektur, Bausteine, Dateien, Datenflüsse

(Teil von `docs/STAND.md`, Übersicht dort.)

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

