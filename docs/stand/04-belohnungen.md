# Stand: Punkte, Abzeichen, Tagesaufgabe, Joker, Freischaltungen

(Teil von `docs/STAND.md`, Übersicht dort.)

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

