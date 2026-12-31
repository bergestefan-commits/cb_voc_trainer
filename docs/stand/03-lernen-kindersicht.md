# Stand: Funktionen aus Kindersicht, Rundenarten, Antwortprüfung, Karteikasten

(Teil von `docs/STAND.md`, Übersicht dort.)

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

