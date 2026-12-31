# Stand: Bekannte Schwächen, Kennzahlen, „Neu seit …“-Nachträge F42 bis F30

(Teil von `docs/STAND.md`, Übersicht dort.)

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

