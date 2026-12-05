# Vokabelheft – Konzept: Lernrichtungen und Belohnungen auf drei Ebenen

Stand: 5. Dezember 2026. Baut auf `STAND.md` auf (Nummern in Klammern verweisen auf Abschnitt 9 dort).

## Ziel

Am Ende zählt, ob ein Kind ein Wort **von Deutsch in die Fremdsprache** schreiben kann. Lernstand und Belohnungen müssen das abbilden.
Gleichzeitig sollen Belohnungen pro Set (Sprache) und übergreifend funktionieren, wenn ein Kind mehrere Sprachen lernt.

## Entscheidungen

| Thema | Entscheidung |
|---|---|
| Lernstand | getrennt pro Richtung: **Erkennen** (Fremdsprache → Deutsch) und **Abrufen** (Deutsch → Fremdsprache) |
| Erkennen | Multiple Choice statt Selbsteinschätzung |
| Abrufen | Tippen wie im bisherigen Schreib-Modus |
| Bisheriger Lernstand | wurde überwiegend im Schreib-Modus erarbeitet → gilt für beide Richtungen |
| Rangliste | bleibt wie sie ist (Wochenpunkte gesamt, standardmäßig aus) |

---

## Teil A – Lernrichtungen

### Datenmodell

- `progress` bekommt die Spalte `direction` (`recognize` | `recall`), neuer Primärschlüssel `(user_id, word_id, direction)`.
- `progress.box` Default auf 0 (21).
- `vocab` bekommt optional `hint` (text): Hinweis für die Abrufen-Richtung bei mehrdeutigem Deutsch, z. B. „Bank (zum Sitzen)“. Wird nur beim Abrufen unter dem deutschen Wort angezeigt.

### Ablauf

- **Neue Wörter** starten immer mit Erkennen.
- **Abrufen wird freigeschaltet**, sobald Erkennen Stufe 2 erreicht. Vorher gibt es keine Abrufen-Zeile bzw. sie ist nicht fällig.
- **Heute fällig** mischt beide Richtungen (weiterhin max. 20 Karten). Dasselbe Wort kommt in einer Runde nicht in beiden Richtungen.
- Der Modus-Umschalter Schreiben/Karteikarten entfällt: Die Richtung der Karte bestimmt die Antwortform.
- **Frei üben**: Abrufen (Tippen), ohne Wirkung auf Stufen und Punkte (wie bisher).

### Ergänzung nach Phase 1: Richtung bei „Heute fällig“ wählbar

Beobachtung: Nach der Migration haben beide Richtungen dieselbe Stufe und dasselbe `last_seen`, sind also am selben Tag fällig. Bei Gleichstand wählt die App Erkennen, deshalb bestand „Heute fällig“ nur noch aus Multiple Choice.

- Auf der Startseite drei Knöpfe statt einem: **„Schreiben: N fällig“**, **„Erkennen: N fällig“**, **„Gemischt: N fällig“**. Leere Richtungen sind ausgegraut. Die zuletzt gewählte Variante wird pro Kind gemerkt. Standard ist „Gemischt“.
- **Gemischt:** Ist ein Wort in beiden Richtungen fällig, kommt **Abrufen** (Schreiben) dran, nicht Erkennen.
- **Schreiben deckt Erkennen mit ab:** Wird ein Wort beim Abrufen beim ersten Versuch richtig beantwortet und ist Erkennen an diesem Tag ebenfalls fällig, steigt Erkennen auch um 1 (mit `last_seen` = jetzt, aber ohne zusätzliche Punkte). Wer ein Wort schreiben kann, erkennt es auch. So entsteht keine doppelte Arbeit.
- Falsch beim Abrufen ändert Erkennen nicht.
- Tagesaufgabe (b) bleibt: alle fälligen Karten in allen Sets, egal welche Richtung.
- Einzelrichtungen ändern nichts an der Rundengröße (max. 20) und an der Wiederholung am Rundenende.

### Erkennen: Multiple Choice

- Fremdwort wird gezeigt (mit „▶ Anhören“), 4 deutsche Antworten.
- Ablenker: aus demselben Set, bevorzugt dieselbe Unit, nie mit gleicher oder überlappender deutscher Bedeutung, nicht das Wort selbst.
- Hat ein Set weniger als 4 Wörter: entsprechend weniger Optionen.
- Zusätzlicher Knopf „Weiß ich nicht“ (= falsch), damit nicht geraten werden muss.
- Kein „fast richtig“.

### Abrufen: Tippen

- Deutsch wird gezeigt, ggf. mit Hinweis.
- Bewertung wie bisher (`norm`, `judge`). Korrektur (6): Die Längen-Schwelle für „fast richtig“ bezieht sich auf die getroffene Alternative, nicht auf den ganzen Text.

### Stufenübergänge (gewertete Runden: Heute fällig, Neue Wörter)

| Ergebnis | Erkennen | Abrufen |
|---|---|---|
| richtig | +1 | +1 |
| fast richtig | – | Stufe bleibt, Wort kommt am Rundenende noch einmal |
| falsch | → 1 | → 1, Wort kommt am Rundenende noch einmal |

- **Wiederholung in der Runde (3):** Die Wiederholung am Rundenende ist Übung, sie verändert Stufe und Punkte nicht mehr. Erst bei richtiger Antwort verlässt das Wort die Runde (max. 2 Wiederholungen pro Wort).
- Neue Wörter: richtig → 1, falsch → 1 (wie bisher). Da Erkennen kein „fast richtig“ kennt, entfällt Schwäche (1).
- **Gelernt** heißt: Abrufen hat Stufe 6. Erkennen kann ebenfalls Stufe 6 erreichen, das ist aber nur Voraussetzung, kein Ziel.

### Migration bisheriger Lernstand

- Jede bestehende `progress`-Zeile wird zu zwei Zeilen: `recall` mit bisheriger Stufe und Zählern, `recognize` mit derselben Stufe (wer schreiben kann, erkennt auch), Zähler 0.
- `last_seen` wird in beide übernommen.

---

## Teil B – Belohnungen auf drei Ebenen

### Übersicht

| Ebene | Belohnungen |
|---|---|
| **Unit** | Sterne 0–3 |
| **Set** | Punkte pro Set, Fortschrittsbalken, Set-Abzeichen |
| **Gesamt** | eine Tagesserie, Level, übergreifende Abzeichen, Rangliste (unverändert) |

### Punkte

| | richtig | fast richtig | falsch |
|---|---|---|---|
| Erkennen | 10 | – | 0 |
| Abrufen | 15 | 7 | 0 |

- Nur in gewerteten Runden, nicht bei Wiederholungen am Rundenende, nicht beim freien Üben.
- Punkte werden **pro Set** gesammelt. Gesamtpunkte = Summe aller Sets + Tagesboni.

### Unit: Sterne

Nach der jeweils niedrigsten Stufe aller Wörter der Unit:

| Sterne | Bedingung |
|---|---|
| ⭐ | Erkennen bei allen Wörtern ≥ 2 |
| ⭐⭐ | Abrufen bei allen Wörtern ≥ 3 |
| ⭐⭐⭐ | Abrufen bei allen Wörtern = 6 (gelernt) |

Weiterhin live berechnet. Sterne dürfen sinken, wenn neue Wörter in eine Unit importiert werden.

### Set

- **Fortschrittsbalken:** Anteil der Wörter mit Abrufen = 6, Anzeige „x von y Wörtern sicher“.
- **Punkte** des Sets (gesamt und diese Woche).
- **Neue pro Tag** wird pro Kind **und Set** eingestellt (Spalte `new_per_day` in `deck_access`, Default 10). Ersetzt `profiles.new_per_day`.
- **Set-Abzeichen** (Beispiele): erste Unit mit 3 Sternen; alle Units mit mindestens 1 Stern; 50 / 100 / 250 Wörter sicher; Set komplett (alle Units 3 Sterne).

### Gesamt

- **Tagesaufgabe (neu, behebt 11 und 12):** geschafft, wenn
  (a) mindestens 10 **gewertete** Antworten an dem Tag (freies Üben zählt nicht mehr), oder
  (b) eine „Heute fällig“-Runde endet und danach in keinem Set mehr etwas fällig ist.
  Tagesbonus +50 wie bisher.
- **Serie:** eine einzige, über alle Sets. Rechenregel wie bisher.
- **Level:** aus den Gesamtpunkten, steigende Schwellen (Level 2 ab 250, jedes weitere Level 250 Punkte mehr als das vorige: 250, 750, 1500, 2500 …).
- **Übergreifende Abzeichen** (Beispiele): Serie 7 / 30 / 100 Tage; in zwei Sprachen je eine Unit mit 3 Sternen; 500 Wörter sicher über alle Sets.
- **Rangliste:** unverändert (Wochenpunkte gesamt). Zeitzone korrigieren (15): Der Client übergibt sein lokales Datum an `ranking()`.

### Datenmodell

- `practice_days` bleibt für Tagesaufgabe, Serie und Tagesbonus (gesamt).
- Neue Tabelle `deck_days`: `(profile_id, datum, deck_id, words, points)`, PK `(profile_id, datum, deck_id)`. Punkte pro Set und Tag.
- Neue Tabelle `badges`: `(profile_id, badge_key, deck_id null, earned_at)`, PK `(profile_id, badge_key)`. `badge_key` enthält bei Set-Abzeichen die Set-id (z. B. `set_first_unit_3stars:englisch`). Abzeichen bleiben erhalten, auch wenn die Bedingung später nicht mehr erfüllt ist.
- RLS für beide wie bei `practice_days`: Kind liest/schreibt nur eigene Zeilen, Admin liest alle.
- **Migration:** Bisherige Punkte in `practice_days` werden als `deck_days` dem Set `englisch` zugeordnet (Tagesbonus abgezogen und in `practice_days` belassen, falls trennbar; sonst komplett dem Set). Bereits erreichte Serien-Meilensteine werden als Abzeichen nachgetragen.

### Oberfläche

- Startseite oben: Serie, Level (mit Balken bis zum nächsten Level), Tagesaufgabe.
- Darunter eine Karte pro Set: Name, fällige Wörter, Fortschrittsbalken, Punkte, Sterne x / y. Tippen wählt das Set.
- Neuer Bereich „Abzeichen“ im Reiter „Ich“.
- Verwaltung: pro Kind und Set Fortschritt, Sterne, Punkte, „Neue pro Tag“.

---

## Teil C – Fehlerbehebungen, die mitgenommen werden

| Nr. | Behebung |
|---|---|
| 8 | Unit-Auswahl speichert abgewählte statt ausgewählte Units, neue Units sind damit automatisch ausgewählt |
| 16 | Abmelde-Warnung und Statusanzeige berücksichtigen auch die Tages-Warteschlange (und `deck_days`, `badges`) |
| 21 | `progress.box` Default 0 |
| 15 | `ranking()` mit Datum vom Client |

## Später (wenn eine zweite Sprache dazukommt)

- Pro Set einstellbar, ob der Artikel zum Wort gehört und beim Abrufen Pflicht ist (Französisch le/la, Italienisch il/la).
- Akzent-Toleranz pro Sprache als „fast richtig“ (7).
- Foto-Funktion füllt `hint` bei mehrdeutigen deutschen Wörtern.

## Umsetzungsreihenfolge

1. **Phase 1:** Teil A komplett inkl. Migration, dazu Fixes 8 und 21.
2. **Phase 2:** Teil B komplett inkl. Migration, dazu Fixes 15 und 16.
3. **Phase 3:** „Später“-Punkte, sobald Französisch oder Italienisch genutzt wird.

Nach jeder Phase `STAND.md` aktualisieren.
