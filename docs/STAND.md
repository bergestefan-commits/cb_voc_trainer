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

## Wo steht was?

Dieses Dokument ist nur noch die Übersicht. Den Inhalt tragen die Dateien unter `docs/stand/`. **Nicht alles lesen:** erst hier den passenden Teil wählen, dann nur diese Datei öffnen (oder gezielt mit `grep -n` nach F-Nummer oder Begriff suchen). Neue Features kommen als eigener Abschnitt ans Ende der jeweils letzten Feature-Datei (oder in eine neue Datei) und mit einer Zeile in dieser Tabelle.

| Datei | Inhalt |
|---|---|
| [stand/01-architektur.md](stand/01-architektur.md) | Architektur, Bausteine, Dateien, Datenflüsse |
| [stand/02-datenmodell.md](stand/02-datenmodell.md) | Datenmodell: Tabellen, Beziehungen, RLS, Funktionen und Trigger |
| [stand/03-lernen-kindersicht.md](stand/03-lernen-kindersicht.md) | Funktionen aus Kindersicht, Rundenarten, Antwortprüfung, Karteikasten |
| [stand/04-belohnungen.md](stand/04-belohnungen.md) | Punkte, Abzeichen, Tagesaufgabe, Joker, Freischaltungen |
| [stand/05-verwaltung-offline.md](stand/05-verwaltung-offline.md) | Admin-Seite, Importformate, Offline und Synchronisation, Mehrsprachigkeit |
| [stand/06-schwaechen-kennzahlen.md](stand/06-schwaechen-kennzahlen.md) | Bekannte Schwächen, Kennzahlen, „Neu seit …“-Nachträge F42 bis F30 |
| [stand/07-features-f76-f10.md](stand/07-features-f76-f10.md) | Features F76 bis F10 (Konten, Verwaltung, Tarife, Bezahlung, Sätze, 0.54 bis 0.75) |
| [stand/08-features-f108-f140.md](stand/08-features-f108-f140.md) | Features F108 bis F140 und Design (Üben, Inhalte, Lernpfade, Menüs, 0.88 bis 0.103) |
| [stand/09-features-f149-f165.md](stand/09-features-f149-f165.md) | Features F149 bis F165 und F182 bis F189 (JSON-Weg, Challenges, Verben, Konjugieren, Antippen, Lernpaket, Unit-Situation, Zeitbudget, 0.129 bis 0.161) |

Dateien und Migrationen je Feature: `docs/DATEIEN.md`. Konzept der Phasen: `KONZEPT.md`.
